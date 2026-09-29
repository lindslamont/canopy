import { join } from 'path';
import {
  createGeocodingAdapter,
  LocalFixtureAdapter,
  NominatimAdapter,
  normalizeSearchLimit,
  normalizeSearchQuery,
} from '../adapter';
import type { GeocodingConfig } from '../../config/env';

const fixturePath = join(__dirname, '../fixtures/locations.json');

describe('LocalFixtureAdapter', () => {
  it('returns expected fixture results for a trimmed query', async () => {
    const adapter = new LocalFixtureAdapter(fixturePath, 10);

    const results = await adapter.searchLocations('  cape   town  ', null, 5);

    expect(results).toHaveLength(1);
    expect(results[0]).toMatchObject({
      id: 'fixture:cape-town',
      label: 'Cape Town, South Africa',
      coordinate: { latitude: -33.9249, longitude: 18.4241 },
      source: 'fixture',
    });
  });

  it('limits results and can match aliases', async () => {
    const adapter = new LocalFixtureAdapter(fixturePath, 10);

    const results = await adapter.searchLocations('city', null, 2);

    expect(results).toHaveLength(2);
    expect(results.map((result) => result.id)).toContain('fixture:mexico-city');
  });

  it('sorts matching fixtures by proximity when supplied', async () => {
    const adapter = new LocalFixtureAdapter(fixturePath, 10);

    const results = await adapter.searchLocations(
      'south',
      { latitude: 37.5665, longitude: 126.978 },
      5,
    );

    expect(results[0].id).toBe('fixture:seoul');
  });
});

describe('NominatimAdapter', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('maps Nominatim JSON responses to location search results', async () => {
    const mockFetch = jest.fn().mockResolvedValue({
      ok: true,
      json: jest.fn().mockResolvedValue([
        {
          place_id: 123,
          display_name: 'Paris, France',
          lat: '48.8566',
          lon: '2.3522',
          boundingbox: ['48.8156', '48.9021', '2.2241', '2.4699'],
        },
      ]),
    });
    global.fetch = mockFetch as unknown as typeof fetch;
    const adapter = new NominatimAdapter(
      'https://nominatim.openstreetmap.org/',
      'geo-content-platform-test/1.0',
      10,
    );

    const results = await adapter.searchLocations(' Paris ', null, 1);

    expect(mockFetch).toHaveBeenCalledTimes(1);
    const [url, options] = mockFetch.mock.calls[0];
    expect(String(url)).toContain('q=Paris');
    expect(options.headers['User-Agent']).toBe('geo-content-platform-test/1.0');
    expect(results).toEqual([
      {
        id: 'nominatim:123',
        label: 'Paris, France',
        coordinate: { latitude: 48.8566, longitude: 2.3522 },
        bounds: { south: 48.8156, north: 48.9021, west: 2.2241, east: 2.4699 },
        source: 'nominatim',
      },
    ]);
  });
});

describe('geocoding validation', () => {
  it('trims and normalizes query whitespace', () => {
    expect(normalizeSearchQuery('  New    York  ')).toBe('New York');
  });

  it('rejects queries shorter than two characters after trimming', () => {
    expect(() => normalizeSearchQuery(' a ')).toThrow(
      'Location search query must be at least 2 characters.',
    );
  });

  it('enforces integer limit bounds', () => {
    expect(normalizeSearchLimit(10, 20)).toBe(10);
    expect(() => normalizeSearchLimit(0, 20)).toThrow(
      'Location search limit must be between 1 and 20.',
    );
    expect(() => normalizeSearchLimit(21, 20)).toThrow(
      'Location search limit must be between 1 and 20.',
    );
    expect(() => normalizeSearchLimit(1.5, 20)).toThrow(
      'Location search limit must be an integer.',
    );
  });
});

describe('createGeocodingAdapter', () => {
  it('selects the local fixture adapter from config', () => {
    const config: GeocodingConfig = {
      adapter: 'fixture',
      fixturePath,
      nominatimBaseUrl: 'https://nominatim.openstreetmap.org',
      nominatimUserAgent: 'geo-content-platform-test/1.0',
      maxResults: 10,
    };

    expect(createGeocodingAdapter(config)).toBeInstanceOf(LocalFixtureAdapter);
  });

  it('selects the Nominatim adapter from config', () => {
    const config: GeocodingConfig = {
      adapter: 'nominatim',
      fixturePath,
      nominatimBaseUrl: 'https://nominatim.openstreetmap.org',
      nominatimUserAgent: 'geo-content-platform-test/1.0',
      maxResults: 10,
    };

    expect(createGeocodingAdapter(config)).toBeInstanceOf(NominatimAdapter);
  });
});
