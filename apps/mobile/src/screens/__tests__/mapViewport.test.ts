import { mapViewport } from '../mapViewport';

it('rounds outward and reuses bounds after tiny pans', () => {
  const view = mapViewport([[11, 12], [-13, -14]], 5.5)!;
  expect(view.zoom).toBe(5);
  expect(view.bounds.west).toBeLessThanOrEqual(-13);
  expect(view.bounds.east).toBeGreaterThanOrEqual(11);
  expect(view.bounds.north).toBeGreaterThanOrEqual(12);
  expect(view.bounds.south).toBeLessThanOrEqual(-14);
  expect(mapViewport([[11.001, 12], [-12.999, -14]], 5.5)).toEqual(view);
});

it('handles world copies and viewports crossing the date line', () => {
  expect(mapViewport([[210, 90], [-210, -90]], 0)?.bounds).toEqual({
    west: -180, east: 180, south: -90, north: 90,
  });
  const wrapped = mapViewport([[-170, 10], [170, -10]], 4)!;
  expect(wrapped.bounds.east).toBeLessThan(wrapped.bounds.west);
  expect(mapViewport([[190, 10], [170, -10]], 4)).toEqual(wrapped);
  expect(mapViewport([[0, 0], [0, 0]], 1)).toBeNull();
});
