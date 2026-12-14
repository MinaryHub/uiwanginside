import { ensureSchema, getSql, hasDb } from "./db";
import {
  createInFlight,
  isProviderCoolingDown,
  isRateLimitError,
  markProviderRateLimited,
} from "./fetcher";

/**
 * 다중 접속 API 호출 제한(Rate Limit) 방어용 다계층 공용 캐시.
 *
 * 1) L1 (인스턴스 메모리): 신선하면 0ms 즉시 반환, 만료돼도 stale 백업 유지
 * 2) Single-Flight: 같은 키로 동시에 몰린 요청을 상류 1회 호출로 합침
 * 3) L2 (Neon Postgres `api_cache`): 서버리스 인스턴스가 여러 개 떠도
 *    신선한 응답을 공유해 공공 API 중복 호출을 차단
 * 4) Provider Circuit Breaker + Stale-While-Error + Failure Cooldown:
 *    상류가 429/22/99/타임아웃을 내면 마지막 정상 응답을 돌려주고 일정 시간
 *    재시도를 억제해 할당량 소진을 방지
 */

export interface CachedResult<T> {
  value: T;
  notice?: string;
  stale: boolean;
  /** stale 응답일 때 마지막 정상 저장 시각으로부터 지난 분 */
  staleMinutes?: number;
}

interface MemEntry {
  value: unknown;
  notice?: string;
  at: number;
  expiresAt: number;
}

const MAX_MEM_ENTRIES = 240;
const memStore = new Map<string, MemEntry>();
const failCooldown = new Map<string, number>();
const bgRevalidating = new Set<string>();
const inFlight = createInFlight<CachedResult<unknown>>();

function putMem(key: string, entry: MemEntry) {
  if (memStore.has(key)) {
    memStore.delete(key);
  } else if (memStore.size >= MAX_MEM_ENTRIES) {
    const oldest = memStore.keys().next().value;
    if (oldest !== undefined) memStore.delete(oldest);
  }
  memStore.set(key, entry);
}

function isMissingTableOrColError(e: unknown): boolean {
  const code = (e as { code?: string } | null)?.code;
  if (code === "42P01" || code === "42703") return true;
  const msg = e instanceof Error ? e.message : String(e ?? "");
  return /does not exist|relation "api_cache"/i.test(msg);
}

async function readDb(key: string): Promise<MemEntry | null> {
  if (!hasDb()) return null;
  try {
    // 읽기 경로에서는 7개 DDL(ensureSchema)을 선행 실행하지 않고 즉시 SELECT 해 콜드 SSR 지연을 700ms→50ms로 단축
    const sql = getSql();
    const rows = (await sql`
      SELECT payload, notice, at, expires_at
      FROM api_cache
      WHERE key = ${key}
      LIMIT 1
    `) as Array<{
      payload: unknown;
      notice: string | null;
      at: string | Date;
      expires_at: string | Date;
    }>;
    const row = rows[0];
    if (!row) return null;
    return {
      value: row.payload,
      notice: row.notice ?? undefined,
      at: new Date(row.at).getTime(),
      expiresAt: new Date(row.expires_at).getTime(),
    };
  } catch (e) {
    if (isMissingTableOrColError(e)) {
      await ensureSchema().catch(() => undefined);
      return null;
    }
    console.warn("[sharedCache:read]", key, e instanceof Error ? e.message : e);
    return null;
  }
}

async function writeDb(key: string, entry: MemEntry): Promise<void> {
  if (!hasDb()) return;
  try {
    await ensureSchema();
    const sql = getSql();
    const payloadJson = JSON.stringify(entry.value);
    const atIso = new Date(entry.at).toISOString();
    const expIso = new Date(entry.expiresAt).toISOString();
    await sql`
      INSERT INTO api_cache (key, payload, notice, at, expires_at, refreshing_until)
      VALUES (${key}, ${payloadJson}::jsonb, ${entry.notice ?? null}, ${atIso}::timestamptz, ${expIso}::timestamptz, NULL)
      ON CONFLICT (key) DO UPDATE SET
        payload = EXCLUDED.payload,
        notice = EXCLUDED.notice,
        at = EXCLUDED.at,
        expires_at = EXCLUDED.expires_at,
        refreshing_until = NULL
    `;
  } catch (e) {
    console.warn("[sharedCache:write]", key, e instanceof Error ? e.message : e);
  }
}

/**
 * 멀티 서버리스 인스턴스 동시 갱신 방지용 원자적 Neon 리스 락.
 * 같은 캐시 키가 만료된 순간 여러 인스턴스가 동시에 깨어나도 단 1개 인스턴스만
 * 리스를 획득해 상류 공공 API 를 호출한다.
 */
async function tryAcquireDbRefreshLease(key: string, leaseMs: number): Promise<boolean> {
  if (!hasDb()) return true;
  try {
    const sql = getSql();
    const leaseUntilIso = new Date(Date.now() + leaseMs).toISOString();
    const rows = (await sql`
      UPDATE api_cache
      SET refreshing_until = ${leaseUntilIso}::timestamptz
      WHERE key = ${key}
        AND (refreshing_until IS NULL OR refreshing_until < now())
      RETURNING key
    `) as Array<{ key: string }>;
    return rows.length > 0;
  } catch (e) {
    if (isMissingTableOrColError(e)) {
      await ensureSchema().catch(() => undefined);
    }
    return true;
  }
}

/**
 * 상류 API 를 호출하지 않고 L1/L2 캐시에 저장된 최근 스냅샷만 빠르게 조회한다.
 * 첫 페이지 SSR 초기 데이터 주입처럼 응답 지연을 주면 안 되는 경로에 사용한다.
 */
export async function peekSharedCache<T>(
  key: string,
  maxAgeMs: number,
  useDb = true,
): Promise<{ value: T; at: number; fresh: boolean } | null> {
  const now = Date.now();
  const mem = memStore.get(key);
  if (mem && now - mem.at <= maxAgeMs) {
    return { value: mem.value as T, at: mem.at, fresh: now < mem.expiresAt };
  }
  if (!useDb) return null;
  const dbHit = await readDb(key);
  if (dbHit && now - dbHit.at <= maxAgeMs) {
    putMem(key, dbHit);
    return { value: dbHit.value as T, at: dbHit.at, fresh: now < dbHit.expiresAt };
  }
  return null;
}

/**
 * 여러 공용 캐시 키(예: 버스 통합 스냅샷 + 1호선 지하철)를 단일 SQL 쿼리 1회로 일괄 조회한다.
 * 첫 화면 SSR 에서 DDL 대기나 다중 DB 왕복 없이 ~50ms 내에 초기 대중교통 데이터를 주입한다.
 */
export async function peekSharedCacheMany(
  requests: ReadonlyArray<{ key: string; maxAgeMs: number }>,
): Promise<Map<string, { value: unknown; at: number; fresh: boolean }>> {
  const now = Date.now();
  const out = new Map<string, { value: unknown; at: number; fresh: boolean }>();
  const missing: Array<{ key: string; maxAgeMs: number }> = [];

  for (const req of requests) {
    const mem = memStore.get(req.key);
    if (mem && now - mem.at <= req.maxAgeMs) {
      out.set(req.key, { value: mem.value, at: mem.at, fresh: now < mem.expiresAt });
    } else {
      missing.push(req);
    }
  }
  if (missing.length === 0 || !hasDb()) return out;

  try {
    const sql = getSql();
    const keys = missing.map((m) => m.key);
    const maxAgeByKey = new Map(missing.map((m) => [m.key, m.maxAgeMs]));
    const rows = (await sql`
      SELECT key, payload, notice, at, expires_at
      FROM api_cache
      WHERE key = ANY(${keys})
    `) as Array<{
      key: string;
      payload: unknown;
      notice: string | null;
      at: string | Date;
      expires_at: string | Date;
    }>;
    for (const row of rows) {
      const entry: MemEntry = {
        value: row.payload,
        notice: row.notice ?? undefined,
        at: new Date(row.at).getTime(),
        expiresAt: new Date(row.expires_at).getTime(),
      };
      const maxAge = maxAgeByKey.get(row.key) ?? 0;
      if (now - entry.at <= maxAge) {
        putMem(row.key, entry);
        out.set(row.key, { value: entry.value, at: entry.at, fresh: now < entry.expiresAt });
      }
    }
  } catch (e) {
    if (isMissingTableOrColError(e)) {
      await ensureSchema().catch(() => undefined);
    } else {
      console.warn("[sharedCache:peekMany]", e instanceof Error ? e.message : e);
    }
  }
  return out;
}

/**
 * 백그라운드 2단계 워밍업(예: 전체 107개 버스 노선 수집) 결과를 L1/L2 공용 캐시에 직접 기록한다.
 */
export async function writeSharedCache<T>(
  key: string,
  value: T,
  ttlMs: number,
  useDb = true,
  notice?: string,
): Promise<void> {
  const savedAt = Date.now();
  const entry: MemEntry = {
    value,
    notice,
    at: savedAt,
    expiresAt: savedAt + ttlMs,
  };
  putMem(key, entry);
  failCooldown.delete(key);
  if (useDb) {
    await writeDb(key, entry);
  }
}

export interface SharedCacheOptions<T> {
  /** 전역 고유 캐시 키 (예: "weather", "air", "ev-chargers") */
  key: string;
  /** 정상 응답 신선 유지 시간 (ms) */
  ttlMs: number;
  /**
   * 만료 후에도 이 시간(ms) 이내 스냅샷이 있으면 대기 없이 즉시 반환하고
   * 백그라운드에서 조용히 갱신한다 (true Stale-While-Revalidate).
   */
  staleWhileRevalidateMs?: number;
  /** 서버리스 환경에서 백그라운드 갱신이 응답 종료 뒤에도 완료되도록 연결 (예: Next.js `after`) */
  scheduleBackground?: (task: Promise<unknown>) => void;
  /** 상류 오류 시 마지막 정상 데이터를 대신 돌려줄 수 있는 최대 경과 시간 (ms) */
  staleMaxMs?: number;
  /** 상류 실패 후 stale 이 있을 때 재호출을 잠시 멈추는 쿨다운 (ms) */
  failCooldownMs?: number;
  /** 공급자 전역 rate-limit 쿨다운 (ms). 미지정 시 최소 45초 */
  providerCooldownMs?: number;
  /** 공급자 식별자(gbis/gg/data.go.kr/seoul/kakao/naver 등) — 429/99 시 연쇄 호출 차단 */
  provider?: string;
  /** Neon DB 공용 L2 캐시 사용 여부 (기본 true) */
  useDb?: boolean;
  /** 실제 상류 API 호출. customTtlMs 를 주면 부분 실패 등 짧은 TTL 을 지정 가능 */
  fetcher: () => Promise<{ value: T; notice?: string; customTtlMs?: number }>;
}

export async function fetchWithSharedCache<T>(
  opts: SharedCacheOptions<T>,
): Promise<CachedResult<T>> {
  const {
    key,
    ttlMs,
    staleWhileRevalidateMs = 0,
    scheduleBackground,
    staleMaxMs = Math.max(ttlMs * 6, 30 * 60_000),
    failCooldownMs = 45_000,
    providerCooldownMs,
    provider,
    useDb = true,
    fetcher,
  } = opts;

  const triggerBackgroundRefresh = () => {
    if (bgRevalidating.has(key)) return;
    const nowBg = Date.now();
    const bgFail = failCooldown.get(key);
    if (bgFail && nowBg - bgFail < failCooldownMs) return;
    if (provider && isProviderCoolingDown(provider)) return;

    bgRevalidating.add(key);
    const task = (async () => {
      try {
        if (useDb) {
          const leaseMs = Math.max(15_000, Math.min(45_000, ttlMs));
          const leased = await tryAcquireDbRefreshLease(key, leaseMs);
          if (!leased) {
            // 다른 서버리스 인스턴스가 이미 상류를 갱신 중 — 최신 DB 스냅샷만 L1 에 동기화하고 종료
            const latest = await readDb(key);
            if (latest) putMem(key, latest);
            return;
          }
        }
        const fresh = await fetcher();
        const savedAt = Date.now();
        const effectiveTtl = fresh.customTtlMs ?? ttlMs;
        const entry: MemEntry = {
          value: fresh.value,
          notice: fresh.notice,
          at: savedAt,
          expiresAt: savedAt + effectiveTtl,
        };
        putMem(key, entry);
        failCooldown.delete(key);
        if (useDb) {
          await writeDb(key, entry);
        }
      } catch (err) {
        failCooldown.set(key, Date.now());
        if (provider && isRateLimitError(err)) {
          markProviderRateLimited(provider, providerCooldownMs ?? Math.max(failCooldownMs, 45_000));
        }
        console.warn(
          `[sharedCache:bg] ${key} 백그라운드 갱신 실패:`,
          err instanceof Error ? err.message : err,
        );
      } finally {
        bgRevalidating.delete(key);
      }
    })();

    if (scheduleBackground) {
      try {
        scheduleBackground(task);
      } catch {
        void task;
      }
    } else {
      void task;
    }
  };

  const now = Date.now();
  const mem = memStore.get(key);

  // 1) L1 신선 히트 → 즉시 반환
  if (mem && now < mem.expiresAt) {
    return { value: mem.value as T, notice: mem.notice, stale: false };
  }

  // 1-B) L1 SWR 히트 → 기다리지 않고 즉시 반환 후 백그라운드 갱신
  if (mem && staleWhileRevalidateMs > 0 && now - mem.at <= staleWhileRevalidateMs) {
    triggerBackgroundRefresh();
    return { value: mem.value as T, notice: mem.notice, stale: false };
  }

  // 2) 직전에 실패했거나 공급자 쿨다운 중이고 L1 stale 이 있으면 상류를 건드리지 않음
  const failedAt = failCooldown.get(key);
  const keyCooling = !!(failedAt && now - failedAt < failCooldownMs);
  const provCooling = !!(provider && isProviderCoolingDown(provider));
  if ((keyCooling || provCooling) && mem && now - mem.at <= staleMaxMs) {
    const staleMinutes = Math.max(1, Math.round((now - mem.at) / 60_000));
    return {
      value: mem.value as T,
      notice: `공공 API 호출 여유 확보를 위해 ${staleMinutes}분 전 데이터를 표시합니다.`,
      stale: true,
      staleMinutes,
    };
  }

  // 3) 같은 키로 동시 진입한 요청은 단일 작업으로 합침 (single-flight)
  const res = await inFlight(key, async (): Promise<CachedResult<unknown>> => {
    const tNow = Date.now();
    // 대기 중에 다른 요청이 방금 채워뒀을 수 있음
    const memAgain = memStore.get(key);
    if (memAgain && tNow < memAgain.expiresAt) {
      return { value: memAgain.value, notice: memAgain.notice, stale: false };
    }

    // L2 Neon Postgres 공용 캐시 확인
    let staleBackup: MemEntry | undefined =
      memAgain && tNow - memAgain.at <= staleMaxMs ? memAgain : undefined;

    if (useDb) {
      const dbHit = await readDb(key);
      if (dbHit) {
        if (tNow < dbHit.expiresAt) {
          putMem(key, dbHit);
          failCooldown.delete(key);
          return { value: dbHit.value, notice: dbHit.notice, stale: false };
        }
        if (tNow - dbHit.at <= staleMaxMs && (!staleBackup || dbHit.at > staleBackup.at)) {
          staleBackup = dbHit;
          putMem(key, dbHit);
        }
      }
    }

    // L2 SWR 히트 → 6~10초 걸리는 상류 일괄 수집을 기다리지 않고 즉시 반환 + 백그라운드 갱신
    if (staleBackup && staleWhileRevalidateMs > 0 && tNow - staleBackup.at <= staleWhileRevalidateMs) {
      triggerBackgroundRefresh();
      return { value: staleBackup.value, notice: staleBackup.notice, stale: false };
    }

    // 공급자 rate-limit 쿨다운 중이고 DB/L1 stale 이 있으면 즉시 반환
    if (provider && isProviderCoolingDown(provider) && staleBackup) {
      const staleMinutes = Math.max(1, Math.round((Date.now() - staleBackup.at) / 60_000));
      return {
        value: staleBackup.value,
        notice: `공공 API 호출 여유 확보를 위해 ${staleMinutes}분 전 데이터를 표시합니다.`,
        stale: true,
        staleMinutes,
      };
    }

    // 4) 상류 API 실제 호출
    try {
      const fresh = await fetcher();
      const savedAt = Date.now();
      const effectiveTtl = fresh.customTtlMs ?? ttlMs;
      const entry: MemEntry = {
        value: fresh.value,
        notice: fresh.notice,
        at: savedAt,
        expiresAt: savedAt + effectiveTtl,
      };
      putMem(key, entry);
      failCooldown.delete(key);

      // L2 저장은 서버리스 종료 전에 안전하게 완료되도록 대기
      if (useDb) {
        await writeDb(key, entry);
      }
      return { value: fresh.value, notice: fresh.notice, stale: false };
    } catch (err) {
      failCooldown.set(key, Date.now());
      if (provider && isRateLimitError(err)) {
        markProviderRateLimited(provider, providerCooldownMs ?? Math.max(failCooldownMs, 45_000));
      }
      if (staleBackup) {
        const staleMinutes = Math.max(1, Math.round((Date.now() - staleBackup.at) / 60_000));
        console.warn(
          `[sharedCache:stale] ${key} 상류 실패로 ${staleMinutes}분 전 캐시 반환:`,
          err instanceof Error ? err.message : err,
        );
        return {
          value: staleBackup.value,
          notice: `공공 API 일시 지연으로 ${staleMinutes}분 전 데이터를 표시합니다.`,
          stale: true,
          staleMinutes,
        };
      }
      throw err;
    }
  });

  return res as CachedResult<T>;
}
