import { GraphQLError } from 'graphql';
import { getConfig } from '../config/env';
import {
  createGeocodingAdapter,
  normalizeSearchLimit,
  normalizeSearchQuery,
  type GeocodingAdapter,
  type GeoPoint,
} from '../geocoding/adapter';

export interface LocationSearchInput {
  query: string;
  limit?: number | null;
  proximity?: GeoPoint | null;
}

let adapter: GeocodingAdapter | undefined;

export function searchLocations(input: LocationSearchInput) {
  let query: string;
  let limit: number;
  try {
    query = normalizeSearchQuery(input.query);
    limit = normalizeSearchLimit(input.limit ?? 10, 20);
  } catch (error) {
    throw new GraphQLError((error as Error).message, {
      extensions: { code: 'BAD_USER_INPUT' },
    });
  }

  const proximity = input.proximity ?? null;
  if (
    proximity &&
    (Math.abs(proximity.latitude) > 90 || Math.abs(proximity.longitude) > 180)
  ) {
    throw new GraphQLError('Invalid location search proximity.', {
      extensions: { code: 'BAD_USER_INPUT' },
    });
  }

  const config = getConfig().geocoding;
  adapter ??= createGeocodingAdapter(config);
  return adapter.searchLocations(
    query,
    proximity,
    Math.min(limit, config.maxResults)
  );
}
