import { getConfig } from '../../config/env';
import { createGeocodingAdapter, PhotonAdapter } from '../adapter';

const road = {
  geometry: { type: 'Point', coordinates: [28.05, -26.2] },
  properties: {
    osm_type: 'W', osm_id: 42, name: 'Commissioner Street', street: 'Commissioner Street',
    city: 'Johannesburg', country: 'South Africa', extent: [28, -26.1, 28.1, -26.3],
  },
};

describe('Photon street search', () => {
  const originalFetch = global.fetch;
  const request = jest.fn();

  beforeEach(() => {
    global.fetch = request.mockReset();
  });
  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('selects the configured server and rounds the proximity hint', async () => {
    const adapter = createGeocodingAdapter({
      ...getConfig().geocoding, adapter: 'photon', photonBaseUrl: 'https://example.org/geo/',
    });
    request.mockResolvedValue({ ok: true, json: async () => ({ features: [road] }) });
    const results = await adapter.searchLocations(' Commissioner   Street ', {
      latitude: -26.2041, longitude: 28.0473,
    }, 5);
    const url = request.mock.calls[0][0] as URL;
    expect(url.origin + url.pathname).toBe('https://example.org/geo/api/');
    expect(Object.fromEntries(url.searchParams)).toEqual({
      q: 'Commissioner Street', limit: '5', lat: '-26.20', lon: '28.05',
    });
    expect(results).toEqual([{
      id: 'photon:W:42', source: 'photon',
      label: 'Commissioner Street, Johannesburg, South Africa',
      coordinate: { latitude: -26.2, longitude: 28.05 },
      bounds: { west: 28, north: -26.1, east: 28.1, south: -26.3 },
    }]);
  });

  it('handles unnamed houses, invalid points, duplicates and a server ignoring the limit', async () => {
    const house = { ...road, properties: {
      osm_type: 'N', osm_id: 1, street: 'Main Road', housenumber: '12', district: 'Melville',
    } };
    const features = [null, {}, { ...road, geometry: { type: 'Point', coordinates: [0, 99] } },
      house, house, road, { ...house, properties: { ...house.properties, osm_id: 3 } }];
    request.mockResolvedValue({ ok: true, json: async () => ({ features }) });
    const results = await new PhotonAdapter().searchLocations('Main Road', null, 2);
    expect(request.mock.calls[0][0].searchParams.has('lat')).toBe(false);
    expect(results).toHaveLength(2);
    expect(results[0]).toMatchObject({ label: '12 Main Road, Melville', bounds: null });
    expect(results[1].id).toBe('photon:W:42');
  });

  it('distinguishes provider errors from an empty result and validates before fetching', async () => {
    const adapter = new PhotonAdapter();
    await expect(adapter.searchLocations('x')).rejects.toThrow('2 characters');
    await expect(adapter.searchLocations('road', null, 11)).rejects.toThrow('limit');
    expect(request).not.toHaveBeenCalled();
    request.mockResolvedValueOnce({ ok: false, status: 429 })
      .mockResolvedValueOnce({ ok: true, json: async () => ({}) })
      .mockResolvedValueOnce({ ok: true, json: async () => ({ features: [] }) });
    await expect(adapter.searchLocations('road')).rejects.toThrow('429');
    await expect(adapter.searchLocations('road')).rejects.toThrow('Invalid Photon');
    await expect(adapter.searchLocations('road')).resolves.toEqual([]);
  });
});
