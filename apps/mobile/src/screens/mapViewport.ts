import type { PinsInBoundsInput } from '../graphql/generated/graphql';

export function mapViewport(
  [[east, north], [west, south]]: [number[], number[]],
  zoomLevel: number
): PinsInBoundsInput | null {
  if (
    ![west, south, east, north, zoomLevel].every(Number.isFinite) ||
    north <= south ||
    east === west
  )
    return null;

  const zoom = Math.max(0, Math.min(22, Math.floor(zoomLevel)));
  // Round outwards by roughly eight map pixels to retain pins along every edge.
  const step = 360 / (64 * 2 ** zoom);
  const down = (value: number) => Math.floor(value / step) * step;
  const up = (value: number) => Math.ceil(value / step) * step;
  const wrap = (n: number) => ((((n + 180) % 360) + 360) % 360) - 180;
  const left = down(west);
  const right = up(east < west ? east + 360 : east);
  const world = right - left >= 360;

  return {
    bounds: {
      west: world ? -180 : wrap(left),
      east: world || wrap(right) === -180 ? 180 : wrap(right),
      south: Math.max(-90, down(south)),
      north: Math.min(90, up(north)),
    },
    zoom,
    limit: 250,
    includeClusters: true,
    sort: 'NEWEST',
    categoryIds: null,
    contentKinds: null,
    creatorId: null,
    after: null,
  };
}
