#!/usr/bin/env python3
"""
의왕시 전역 3D 건축물 통합 데이터셋 추출기 (Overture Maps 2026-11-18.0).

OpenStreetMap + East Asia ML Building Footprints(Zenodo)가 통합·중복제거된
Overture Maps S3 Parquet 에서 의왕시 경계(+280m 버퍼) 내 모든 건물을 추출하고,
실측 높이·층수·용도·건물명을 보존하면서 누락된 높이는 주변 단지·면적·형태 기반으로
현실적인 층고로 보정해 초경량 델타 인코딩 JSON(`public/geo/uiwang-buildings.json`)으로 저장한다.

실행:
  python3 scripts/fetch-overture-buildings.py
"""

from __future__ import annotations

import hashlib
import json
import math
import os
import re
import statistics
import time
from collections import defaultdict
from pathlib import Path

import duckdb

ROOT = Path(__file__).resolve().parent.parent
BOUNDARY_TS = ROOT / "src" / "lib" / "uiwang-boundary.ts"
OUT_PATH = ROOT / "public" / "geo" / "uiwang-buildings.json"

OVERTURE_RELEASE = "2026-11-18.0"
OVERTURE_URL = (
    f"s3://overturemaps-us-west-2/release/{OVERTURE_RELEASE}/theme=buildings/type=building/*"
)

ORIGIN_LNG = 126.92
ORIGIN_LAT = 37.29
SCALE = 100_000  # 1e-5 deg (~1.0m)

# 한국어 건물명 기반 용도 분류 보강 정규식
RE_APT = re.compile(
    r"(아파트|단지|그랑블|자이|푸르지오|래미안|캐슬|위브|편한세상|더샵|포레|힐스|"
    r"아이파크|베스파트|무궁화|동백|신안|성원|원효|충무|한신|우미린|삼호|호반|"
    r"풍경채|센트라인|데시앙|퍼스비엘|해링턴|주공|효성|대우|현대|롯데|쌍용|"
    r"빌리지|타운|맨션|\d{2,4}동$)"
)
RE_SCHOOL_CIVIC = re.compile(
    r"(학교|유치원|어린이집|도서관|시청|주민센터|행정복지|보건소|경찰|소방|우체국|"
    r"성당|교회|사찰|복지관|체육관|문화|청소년|평생학습|어울림|의왕역|역사|관공서)"
)
RE_COMMERCIAL = re.compile(
    r"(상가|프라자|타워|빌딩|오피스|지식산업|마트|병원|메디컬|센터|호텔|모텔|카페|"
    r"클리닉|아울렛|백화점|은행|농협|새마을금고|식당|주차타워)"
)
RE_INDUSTRIAL = re.compile(
    r"(공장|물류|창고|테크노|케미칼|산업|기지|차고지|철도|컨테이너|터미널|정비)"
)


def load_uiwang_ring_lnglat() -> list[tuple[float, float]]:
    text = BOUNDARY_TS.read_text(encoding="utf-8")
    pts = re.findall(r"\[\s*([\d.]+)\s*,\s*([\d.]+)\s*\]", text)
    ring = [(float(lng), float(lat)) for lat, lng in pts]
    if ring[0] != ring[-1]:
        ring.append(ring[0])
    return ring


def classify(subtype: str | None, cls: str | None, name: str | None) -> str:
    sub = (subtype or "").lower()
    c = (cls or "").lower()
    nm = name or ""

    if c == "apartments":
        return "a"
    if sub in ("education", "civic", "religious", "medical", "entertainment") or c in (
        "school",
        "university",
        "college",
        "kindergarten",
        "public",
        "civic",
        "library",
        "hospital",
        "church",
        "cathedral",
        "temple",
        "community_centre",
        "government",
        "fire_station",
        "train_station",
    ):
        return "s"
    if sub in ("industrial", "agricultural") or c in (
        "industrial",
        "warehouse",
        "factory",
        "greenhouse",
        "hangar",
        "shed",
        "barn",
        "farm_auxiliary",
        "service",
    ):
        return "i"
    if sub == "commercial" or c in (
        "commercial",
        "retail",
        "office",
        "supermarket",
        "hotel",
        "kiosk",
        "parking",
    ):
        return "c"
    if sub == "residential" or c in (
        "residential",
        "house",
        "detached",
        "terrace",
        "semidetached_house",
        "dormitory",
        "bungalow",
    ):
        if nm and RE_APT.search(nm):
            return "a"
        return "r"

    # 이름 휴리스틱
    if nm:
        if RE_SCHOOL_CIVIC.search(nm):
            return "s"
        if RE_APT.search(nm):
            return "a"
        if RE_INDUSTRIAL.search(nm):
            return "i"
        if RE_COMMERCIAL.search(nm):
            return "c"

    return "o"


def det_jitter(bid: str, amp: float) -> float:
    h = int(hashlib.md5(bid.encode("utf-8")).hexdigest()[:8], 16)
    return ((h / 0xFFFFFFFF) * 2.0 - 1.0) * amp


def ring_metrics(coords: list[list[float]]) -> tuple[float, float, float]:
    """(bbox_area_m2, elongation, cx, cy) 계산용 지표 반환."""
    xs = [(p[0] - ORIGIN_LNG) * 88_650 for p in coords]
    ys = [(p[1] - ORIGIN_LAT) * 111_132 for p in coords]
    w = max(xs) - min(xs)
    h = max(ys) - min(ys)
    if w <= 0.1 or h <= 0.1:
        return 1.0, 1.0, 0.0
    elong = max(w, h) / max(0.5, min(w, h))
    return w * h, elong, min(w, h)


def encode_ring(coords: list[list[float]]) -> list[int] | None:
    """외곽 링을 1e-5도 델타 인코딩 정수 배열([x0, y0, dx1, dy1, ...])로 변환."""
    pts: list[tuple[int, int]] = []
    for lng, lat in coords:
        x = int(round((lng - ORIGIN_LNG) * SCALE))
        y = int(round((lat - ORIGIN_LAT) * SCALE))
        if not pts or pts[-1] != (x, y):
            pts.append((x, y))
    if len(pts) >= 2 and pts[0] == pts[-1]:
        pts.pop()
    if len(pts) < 3:
        return None
    out = [pts[0][0], pts[0][1]]
    px, py = pts[0]
    for x, y in pts[1:]:
        out.append(x - px)
        out.append(y - py)
        px, py = x, y
    return out


def main() -> None:
    t0 = time.time()
    ring = load_uiwang_ring_lnglat()
    raw_wkt = "POLYGON((" + ", ".join(f"{x} {y}" for x, y in ring) + "))"

    con = duckdb.connect()
    con.execute("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial;")
    con.execute("SET s3_region='us-west-2'; SET geometry_always_xy=true;")

    # 의왕시 경계에서 약 280m 확장한 단순 클립 폴리곤 생성 (MapLibre within 필터와 100% 동일 좌표 공유)
    clip_row = con.execute(
        f"""
        WITH buf AS (
          SELECT ST_SimplifyPreserveTopology(
            ST_Buffer(ST_GeomFromText('{raw_wkt}'), 0.0028, 6),
            0.0008
          ) AS g
        )
        SELECT ST_AsGeoJSON(g), ST_AsText(g) FROM buf
        """
    ).fetchone()
    assert clip_row is not None
    clip_geojson = json.loads(clip_row[0])
    clip_wkt = clip_row[1]
    clip_ring = [[round(p[0], 5), round(p[1], 5)] for p in clip_geojson["coordinates"][0]]
    # 반올림된 클립 링으로 WKT 를 다시 만들어 클라이언트 필터와 완벽히 일치시킨다
    clip_wkt_exact = "POLYGON((" + ", ".join(f"{p[0]} {p[1]}" for p in clip_ring) + "))"
    print(f"Clip polygon vertices: {len(clip_ring)}")

    xmin = min(p[0] for p in clip_ring)
    xmax = max(p[0] for p in clip_ring)
    ymin = min(p[1] for p in clip_ring)
    ymax = max(p[1] for p in clip_ring)

    print(f"Querying Overture Maps {OVERTURE_RELEASE} inside clip bbox...")
    rows = con.execute(
        f"""
        WITH clip AS (SELECT ST_GeomFromText('{clip_wkt_exact}') AS g)
        SELECT
          id,
          sources[1].dataset AS src,
          height,
          min_height,
          num_floors,
          subtype,
          class,
          names.primary AS name,
          ST_Area_Spheroid(geometry) AS area_m2,
          ST_X(ST_Centroid(geometry)) AS cx,
          ST_Y(ST_Centroid(geometry)) AS cy,
          ST_AsGeoJSON(ST_SimplifyPreserveTopology(geometry, 0.000006)) AS geom_json
        FROM read_parquet('{OVERTURE_URL}', filename=true, hive_partitioning=1), clip
        WHERE bbox.xmin <= {xmax} AND bbox.xmax >= {xmin}
          AND bbox.ymin <= {ymax} AND bbox.ymax >= {ymin}
          AND ST_Within(geometry, clip.g)
        """
    ).fetchall()
    print(f"Fetched {len(rows)} buildings in {time.time() - t0:.1f}s")

    # 1차 패스: 레코드 파싱 및 실측 높이 보유 건물 공간 격자(~220m) 인덱싱
    CELL = 0.0022
    apt_heights_grid: dict[tuple[int, int], list[float]] = defaultdict(list)
    any_heights_grid: dict[tuple[int, int], list[float]] = defaultdict(list)

    parsed = []
    for (
        bid,
        src,
        raw_h,
        raw_mh,
        raw_f,
        subtype,
        cls,
        name,
        area_m2,
        cx,
        cy,
        geom_json,
    ) in rows:
        if not area_m2 or area_m2 < 14:
            continue
        geom = json.loads(geom_json)
        gtype = geom.get("type")
        if gtype == "Polygon":
            outer = geom["coordinates"][0]
        elif gtype == "MultiPolygon":
            # 가장 넓은 외곽 링 선택
            outer = max((poly[0] for poly in geom["coordinates"]), key=len)
        else:
            continue

        encoded = encode_ring(outer)
        if not encoded:
            continue

        cat = classify(subtype, cls, name)
        known_h: float | None = None
        floors: int | None = None

        if raw_h is not None and 2.5 <= float(raw_h) <= 210:
            known_h = float(raw_h)
        if raw_f is not None and 1 <= int(raw_f) <= 68:
            floors = int(raw_f)
            if known_h is None:
                known_h = floors * 3.1 + 1.2
        if known_h is not None and floors is None:
            floors = max(1, int(round(known_h / 3.1)))

        min_h = float(raw_mh) if (raw_mh is not None and 0 < float(raw_mh) < 120) else 0.0
        _, elong, min_side = ring_metrics(outer)

        gx, gy = int(cx / CELL), int(cy / CELL)
        if known_h is not None:
            any_heights_grid[(gx, gy)].append(known_h)
            if cat == "a" or known_h >= 24:
                apt_heights_grid[(gx, gy)].append(known_h)

        parsed.append(
            {
                "id": bid,
                "src": src or "",
                "cat": cat,
                "known_h": known_h,
                "min_h": min_h,
                "floors": floors,
                "recorded": raw_f is not None and floors == int(raw_f),
                "name": (name or "").strip(),
                "area": float(area_m2),
                "elong": elong,
                "min_side": min_side,
                "gx": gx,
                "gy": gy,
                "ring": encoded,
            }
        )

    def neighbor_median(
        grid: dict[tuple[int, int], list[float]], gx: int, gy: int
    ) -> float | None:
        vals: list[float] = []
        for dx in (-1, 0, 1):
            for dy in (-1, 0, 1):
                vals.extend(grid.get((gx + dx, gy + dy), ()))
        if len(vals) < 2:
            return None
        return statistics.median(vals)

    # 2차 패스: 높이 미표기 건물의 현실적 층고·카테고리 추론
    records = []
    # 층수가 원본에 기록된 건물 순번 — 건축물대장 짝짓기에서 오연결을 가려낸다
    recorded: list[int] = []
    cat_counts: dict[str, int] = defaultdict(int)
    src_counts: dict[str, int] = defaultdict(int)

    for b in parsed:
        cat = b["cat"]
        h = b["known_h"]
        area = b["area"]
        elong = b["elong"]
        jit = det_jitter(b["id"], 0.7)

        if h is None:
            apt_med = neighbor_median(apt_heights_grid, b["gx"], b["gy"])
            if cat == "a":
                if apt_med is not None:
                    h = max(18.0, min(82.0, apt_med + jit * 1.4))
                elif area >= 460:
                    h = 44.0 + jit * 3.0
                elif area >= 260:
                    h = 32.0 + jit * 2.5
                else:
                    h = 18.0 + jit * 1.5
            elif cat == "s":
                h = (18.5 if area >= 900 else 14.5 if area >= 300 else 10.5) + jit
            elif cat == "i":
                if area < 100:
                    h = 5.5 + jit * 0.6
                elif area >= 1000:
                    h = 14.5 + jit * 1.2
                else:
                    h = 10.5 + jit
            elif cat == "c":
                if area >= 700:
                    h = 22.0 + jit * 2.0
                elif area >= 250:
                    h = 15.5 + jit * 1.5
                else:
                    h = 10.5 + jit
            else:
                # 주거(r) 또는 미분류(o) ML 건물 풋프린트
                if area < 48:
                    h = 5.0 + jit * 0.5
                    if cat == "o":
                        cat = "r"
                elif area < 135:
                    h = 8.4 + (area - 48) / 87 * 2.6 + jit
                    if cat == "o":
                        cat = "r"
                elif area < 300:
                    h = 11.8 + (area - 135) / 165 * 4.2 + jit * 1.2
                    if cat == "o":
                        cat = "r"
                elif area < 850:
                    # 인접 아파트 단지 내에 있고 판상형/타워형 비율이면 아파트로 보정
                    if apt_med is not None and apt_med >= 26 and (elong >= 1.55 or b["min_side"] >= 14):
                        h = max(22.0, min(68.0, apt_med * 0.92 + jit * 2.0))
                        cat = "a"
                    else:
                        h = 14.8 + (area - 300) / 550 * 4.5 + jit * 1.4
                else:
                    if apt_med is not None and apt_med >= 28 and elong >= 1.7:
                        h = max(28.0, min(72.0, apt_med * 0.95 + jit * 2.0))
                        cat = "a"
                    else:
                        h = 16.0 + jit * 1.6

        h_round = round(max(4.0, min(200.0, h)), 1)
        mh_round = round(b["min_h"], 1) if b["min_h"] > 0.2 else 0
        floors = b["floors"] if b["floors"] is not None else max(1, int(round(h_round / 3.1)))

        # 레코드 튜플: [ring, h, c, floors] 또는 선택 필드 포함 [ring, h, c, floors, mh, name]
        rec: list[object] = [b["ring"], h_round, cat, floors]
        if mh_round > 0 or b["name"]:
            rec.append(mh_round)
            if b["name"]:
                rec.append(b["name"])
        if b["recorded"]:
            recorded.append(len(records))
        records.append(rec)
        cat_counts[cat] += 1
        src_counts[b["src"]] += 1

    payload = {
        "v": 1,
        "release": OVERTURE_RELEASE,
        "origin": [ORIGIN_LNG, ORIGIN_LAT],
        "scale": SCALE,
        "clip": clip_ring,
        "count": len(records),
        "recorded": recorded,
        "buildings": records,
    }

    OUT_PATH.parent.mkdir(parents=True, exist_ok=True)
    raw_text = json.dumps(payload, ensure_ascii=False, separators=(",", ":"))
    OUT_PATH.write_text(raw_text, encoding="utf-8")

    import gzip

    gz_size = len(gzip.compress(raw_text.encode("utf-8"), compresslevel=9))
    print(f"Wrote {OUT_PATH} ({len(records)} buildings)")
    print(f"  Raw size:  {len(raw_text) / 1024:.1f} KB")
    print(f"  Gzip size: {gz_size / 1024:.1f} KB")
    print(f"  By source: {dict(src_counts)}")
    print(f"  By cat:    {dict(cat_counts)}")
    print(f"  Total time: {time.time() - t0:.1f}s")


if __name__ == "__main__":
    main()
