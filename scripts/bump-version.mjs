#!/usr/bin/env node
/**
 * 빌드 시 package.json (및 package-lock.json)의 패치 버전을 자동으로 +1 올린다.
 *
 * - 로컬 `npm run build` 실행 시: X.Y.Z → X.Y.(Z+1) 자동 증가
 * - Vercel 배포 환경(`VERCEL=1`) 또는 `SKIP_VERSION_BUMP=1` 지정 시:
 *   커밋된 버전을 그대로 유지해 Git 버전과 배포 배지 버전이 어긋나지 않도록 보호한다.
 */

import fs from "node:fs";
import path from "node:path";

const rootDir = process.cwd();
const pkgPath = path.join(rootDir, "package.json");
const lockPath = path.join(rootDir, "package-lock.json");

const pkgRaw = fs.readFileSync(pkgPath, "utf8");
const pkg = JSON.parse(pkgRaw);
const current = String(pkg.version ?? "1.0.0").trim();

const skipReason =
  process.env.SKIP_VERSION_BUMP === "1"
    ? "SKIP_VERSION_BUMP=1"
    : process.env.VERCEL === "1"
      ? "VERCEL 배포 환경"
      : null;

if (skipReason) {
  console.log(`📦 버전 유지: v${current} (${skipReason})`);
  process.exit(0);
}

const match = /^(\d+)\.(\d+)\.(\d+)(.*)$/.exec(current);
if (!match) {
  console.error(`❌ 지원하지 않는 버전 형식입니다: "${current}" (예: 1.0.0)`);
  process.exit(1);
}

const major = Number(match[1]);
const minor = Number(match[2]);
const patch = Number(match[3]) + 1;
const suffix = match[4] ?? "";
const nextVersion = `${major}.${minor}.${patch}${suffix}`;

pkg.version = nextVersion;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, "utf8");

if (fs.existsSync(lockPath)) {
  try {
    const lock = JSON.parse(fs.readFileSync(lockPath, "utf8"));
    let lockChanged = false;
    if (lock.version !== nextVersion) {
      lock.version = nextVersion;
      lockChanged = true;
    }
    if (lock.packages?.[""] && lock.packages[""].version !== nextVersion) {
      lock.packages[""].version = nextVersion;
      lockChanged = true;
    }
    if (lockChanged) {
      fs.writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`, "utf8");
    }
  } catch (err) {
    console.warn("⚠️ package-lock.json 버전 동기화 건너뜀:", err instanceof Error ? err.message : err);
  }
}

console.log(`📦 빌드 버전 자동 증가: v${current} → v${nextVersion}`);
