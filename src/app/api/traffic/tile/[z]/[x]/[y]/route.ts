import {
  MAX_TRAFFIC_ZOOM,
  MIN_TRAFFIC_ZOOM,
  TRANSPARENT_1X1_PNG,
  fetchGitsTrafficTile,
  intersectsUiwangTraffic,
  tileToWgs84Bbox,
} from "@/lib/gitsTraffic";

export const dynamic = "force-dynamic";
export const maxDuration = 15;

function pngResponse(bytes: Uint8Array, cacheControl: string) {
  return new Response(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": "image/png",
      "Cache-Control": cacheControl,
      "X-Content-Type-Options": "nosniff",
    },
  });
}

export async function GET(
  _req: Request,
  ctx: { params: Promise<{ z: string; x: string; y: string }> },
) {
  const { z: zRaw, x: xRaw, y: yRaw } = await ctx.params;
  const z = Number(zRaw);
  const x = Number(xRaw);
  const y = Number(yRaw);

  if (
    !Number.isInteger(z) ||
    !Number.isInteger(x) ||
    !Number.isInteger(y) ||
    z < MIN_TRAFFIC_ZOOM ||
    z > MAX_TRAFFIC_ZOOM
  ) {
    return pngResponse(TRANSPARENT_1X1_PNG, "public, max-age=86400, s-maxage=86400");
  }

  const maxCoord = Math.pow(2, z);
  if (x < 0 || x >= maxCoord || y < 0 || y >= maxCoord) {
    return pngResponse(TRANSPARENT_1X1_PNG, "public, max-age=86400, s-maxage=86400");
  }

  const bbox = tileToWgs84Bbox(z, x, y);
  if (!intersectsUiwangTraffic(bbox)) {
    return pngResponse(TRANSPARENT_1X1_PNG, "public, max-age=86400, s-maxage=86400");
  }

  const png = await fetchGitsTrafficTile(z, x, y);
  return pngResponse(
    png,
    "public, max-age=60, s-maxage=90, stale-while-revalidate=120, stale-if-error=600",
  );
}
