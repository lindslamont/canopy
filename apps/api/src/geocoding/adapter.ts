import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import type { GeocodingConfig } from '../config/env';

export interface GeoPoint {
  latitude: number;
  longitude: number;
}

export interface GeoBounds {
  north: number;
  east: number;
  south: number;
  west: number;
}

export interface LocationSearchResult {
  id: string;
  label: string;
  coordinate: GeoPoint;
  bounds: GeoBounds | null;
  source: string;
}

export interface GeocodingAdapter {
  searchLocations(
    query: string,
    proximity?: GeoPoint | null,
    limit?: number,
  ): Promise<LocationSearchResult[]>;
}

interface FixtureLocation extends LocationSearchResult {
  country?: string;
  aliases?: string[];
}

interface NominatimResult {
  place_id: number | string;
  display_name: string;
  lat: string;
  lon: string;
  boundingbox?: [string, string, string, string];
}

const MIN_QUERY_LENGTH = 2;
const DEFAULT_LIMIT = 10;
const ABSOLUTE_MAX_LIMIT = 50;

export function normalizeSearchQuery(query: string): string {
  const trimmed = query.trim().replace(/\s+/g, ' ');
  if (trimmed.length < MIN_QUERY_LENGTH) {
    throw new Error('Location search query must be at least 2 characters.');
  }

  return trimmed;
}

export function normalizeSearchLimit(limit = DEFAULT_LIMIT, maxResults = DEFAULT_LIMIT): number {
  if (!Number.isFinite(limit) || !Number.isInteger(limit)) {
    throw new Error('Location search limit must be an integer.');
  }

  const boundedMax = Math.min(Math.max(maxResults, 1), ABSOLUTE_MAX_LIMIT);
  if (limit < 1 || limit > boundedMax) {
    throw new Error(`Location search limit must be between 1 and ${boundedMax}.`);
  }

  return limit;
}

function searchableText(location: FixtureLocation): string {
  return [
    location.label,
    location.country,
    ...(location.aliases ?? []),
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function distanceSquared(a: GeoPoint, b: GeoPoint): number {
  const latDelta = a.latitude - b.latitude;
  const lonDelta = a.longitude - b.longitude;
  return latDelta * latDelta + lonDelta * lonDelta;
}

function toLocationSearchResult(location: FixtureLocation): LocationSearchResult {
  return {
    id: location.id,
    label: location.label,
    coordinate: location.coordinate,
    bounds: location.bounds,
    source: location.source,
  };
}

export class LocalFixtureAdapter implements GeocodingAdapter {
  private readonly locations: FixtureLocation[];
  private readonly maxResults: number;

  constructor(fixturePath: string, maxResults = DEFAULT_LIMIT) {
    // Compose starts in the workspace root; npm scripts start in apps/api.
    const absolutePath = [
      resolve(fixturePath),
      resolve(__dirname, '../..', fixturePath),
      resolve(__dirname, '../../../..', fixturePath),
    ].find(path => existsSync(path)) ?? resolve(fixturePath);
    this.locations = JSON.parse(readFileSync(absolutePath, 'utf-8')) as FixtureLocation[];
    this.maxResults = maxResults;
  }

  async searchLocations(
    query: string,
    proximity: GeoPoint | null = null,
    limit = DEFAULT_LIMIT,
  ): Promise<LocationSearchResult[]> {
    const normalizedQuery = normalizeSearchQuery(query).toLowerCase();
    const normalizedLimit = normalizeSearchLimit(limit, this.maxResults);
    const terms = normalizedQuery.split(' ');

    const matches = this.locations
      .map((location) => {
        const haystack = searchableText(location);
        const allTermsMatch = terms.every((term) => haystack.includes(term));
        if (!allTermsMatch) return null;

        const startsWithQuery = haystack.startsWith(normalizedQuery) ? 0 : 1;
        const distance = proximity
          ? distanceSquared(location.coordinate, proximity)
          : 0;

        return { location, startsWithQuery, distance };
      })
      .filter((match): match is NonNullable<typeof match> => match !== null)
      .sort((a, b) => {
        if (a.startsWithQuery !== b.startsWithQuery) {
          return a.startsWithQuery - b.startsWithQuery;
        }

        if (a.distance !== b.distance) {
          return a.distance - b.distance;
        }

        return a.location.label.localeCompare(b.location.label);
      })
      .slice(0, normalizedLimit);

    return matches.map((match) => toLocationSearchResult(match.location));
  }
}

export class NominatimAdapter implements GeocodingAdapter {
  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly maxResults: number;

  constructor(baseUrl: string, userAgent: string, maxResults = DEFAULT_LIMIT) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.userAgent = userAgent;
    this.maxResults = maxResults;
  }

  async searchLocations(
    query: string,
    proximity: GeoPoint | null = null,
    limit = DEFAULT_LIMIT,
  ): Promise<LocationSearchResult[]> {
    const normalizedQuery = normalizeSearchQuery(query);
    const normalizedLimit = normalizeSearchLimit(limit, this.maxResults);
    const url = new URL(`${this.baseUrl}/search`);
    url.searchParams.set('q', normalizedQuery);
    url.searchParams.set('format', 'jsonv2');
    url.searchParams.set('addressdetails', '0');
    url.searchParams.set('limit', String(normalizedLimit));

    if (proximity) {
      url.searchParams.set('lat', String(proximity.latitude));
      url.searchParams.set('lon', String(proximity.longitude));
    }

    const response = await fetch(url, {
      headers: {
        'User-Agent': this.userAgent,
        Accept: 'application/json',
      },
    });

    if (!response.ok) {
      throw new Error(`Nominatim request failed with status ${response.status}.`);
    }

    const results = (await response.json()) as NominatimResult[];
    return results.map((result) => ({
      id: `nominatim:${result.place_id}`,
      label: result.display_name,
      coordinate: {
        latitude: parseFloat(result.lat),
        longitude: parseFloat(result.lon),
      },
      bounds: result.boundingbox
        ? {
            south: parseFloat(result.boundingbox[0]),
            north: parseFloat(result.boundingbox[1]),
            west: parseFloat(result.boundingbox[2]),
            east: parseFloat(result.boundingbox[3]),
          }
        : null,
      source: 'nominatim',
    }));
  }
}

interface PhotonFeature {
  geometry?: { type?: string; coordinates?: number[] };
  properties?: Record<string, unknown>;
}

function validPoint(lon: number, lat: number): boolean {
  return Number.isFinite(lon) && Math.abs(lon) <= 180 &&
    Number.isFinite(lat) && Math.abs(lat) <= 90;
}

function photonResult(feature: PhotonFeature): LocationSearchResult | null {
  const p = feature?.properties;
  const geometry = feature?.geometry;
  if (!p || geometry?.type !== 'Point' || !Array.isArray(geometry.coordinates)) return null;
  const [longitude, latitude] = geometry.coordinates;
  if (!validPoint(longitude, latitude) || !Number.isSafeInteger(p.osm_id) ||
      typeof p.osm_type !== 'string' || !p.osm_type) return null;

  const field = (key: string) => typeof p[key] === 'string' ? p[key].trim() : '';
  const street = [field('housenumber'), field('street')].filter(Boolean).join(' ');
  const parts = [field('name'), street, field('locality'), field('district'),
    field('city'), field('state'), field('country')].filter(Boolean);
  if (!parts.length) return null;

  let bounds: GeoBounds | null = null;
  if (Array.isArray(p.extent)) {
    const [west, north, east, south] = p.extent;
    if (validPoint(west, north) && validPoint(east, south) && west < east && south < north) {
      bounds = { west, north, east, south };
    }
  }

  return {
    id: `photon:${p.osm_type}:${p.osm_id}`,
    label: [...new Set(parts)].join(', '),
    coordinate: { latitude, longitude },
    bounds,
    source: 'photon',
  };
}

export class PhotonAdapter implements GeocodingAdapter {
  constructor(
    private readonly baseUrl = 'https://photon.komoot.io',
    private readonly maxResults = DEFAULT_LIMIT,
  ) {}

  async searchLocations(
    query: string,
    proximity: GeoPoint | null = null,
    limit = DEFAULT_LIMIT,
  ): Promise<LocationSearchResult[]> {
    const url = new URL(`${this.baseUrl.replace(/\/+$/, '')}/api/`);
    url.searchParams.set('q', normalizeSearchQuery(query));
    url.searchParams.set('limit', String(normalizeSearchLimit(limit, this.maxResults)));
    if (proximity) {
      // Bias results towards the area without forwarding an exact GPS fix.
      url.searchParams.set('lat', proximity.latitude.toFixed(2));
      url.searchParams.set('lon', proximity.longitude.toFixed(2));
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8000);
    let data: { features?: PhotonFeature[] };
    try {
      const response = await fetch(url, {
        headers: { 'User-Agent': 'Canopy/1.0', Accept: 'application/json' },
        signal: controller.signal,
      });
      if (!response.ok) throw new Error(`Photon request failed with status ${response.status}.`);
      data = await response.json() as typeof data;
    } finally {
      clearTimeout(timer);
    }
    if (!Array.isArray(data?.features)) throw new Error('Invalid Photon response.');

    const results = new Map<string, LocationSearchResult>();
    for (const feature of data.features) {
      const result = photonResult(feature);
      if (result && !results.has(result.id)) results.set(result.id, result);
      if (results.size === limit) break;
    }
    return [...results.values()];
  }
}

export function createGeocodingAdapter(config: GeocodingConfig): GeocodingAdapter {
  if (config.adapter === 'photon') {
    return new PhotonAdapter(config.photonBaseUrl, config.maxResults);
  }

  if (config.adapter === 'nominatim') {
    return new NominatimAdapter(
      config.nominatimBaseUrl,
      config.nominatimUserAgent,
      config.maxResults,
    );
  }

  return new LocalFixtureAdapter(config.fixturePath, config.maxResults);
}
