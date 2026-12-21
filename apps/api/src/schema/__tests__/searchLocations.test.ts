import { graphql } from 'graphql';
import { buildSchema } from '../index';

jest.mock('../../config/env', () => ({
  getConfig: () => ({
    geocoding: {
      adapter: 'fixture',
      fixturePath: './src/geocoding/fixtures/locations.json',
      maxResults: 10,
    },
  }),
}));

const schema = buildSchema();
const source = `
  query SearchLocations($input: LocationSearchInput!) {
    searchLocations(input: $input) {
      id label source coordinate { latitude longitude } bounds { west east }
    }
  }
`;

function search(
  input: Record<string, unknown>,
  user: object | null = { id: 'user' }
) {
  return graphql({
    schema,
    source,
    contextValue: { user },
    variableValues: { input },
  });
}

it('requires a user before running a search', async () => {
  const result = await search({ query: 'jozi' }, null);
  expect(result.errors?.[0].extensions.code).toBe('UNAUTHENTICATED');
});

it('trims and collapses spaces, and returns coordinates and bounds', async () => {
  const result = await search({ query: '  Cape   Town  ' });
  expect(result.errors).toBeUndefined();
  expect(result.data?.searchLocations).toEqual([
    {
      id: 'fixture:cape-town',
      label: 'Cape Town, South Africa',
      source: 'fixture',
      coordinate: { latitude: -33.9249, longitude: 18.4241 },
      bounds: { west: 18.307, east: 18.826 },
    },
  ]);
});

it('allows two characters and a limit of 20', async () => {
  const result = await search({ query: ' jo ', limit: 20 });
  expect(result.errors).toBeUndefined();
  expect(result.data?.searchLocations).toContainEqual(
    expect.objectContaining({ id: 'fixture:johannesburg' })
  );
});

it('ranks by proximity before limiting results', async () => {
  const result = await search({
    query: 'south',
    limit: 1,
    proximity: { latitude: 37.5665, longitude: 126.978 },
  });
  expect(result.data?.searchLocations).toEqual([
    expect.objectContaining({ id: 'fixture:seoul' }),
  ]);
});

it.each([
  { query: '   ' },
  { query: ' a ' },
  { query: 'south', limit: 0 },
  { query: 'south', limit: 21 },
  { query: 'south', proximity: { latitude: 91, longitude: 0 } },
])('returns BAD_USER_INPUT for %j', async (input) => {
  const result = await search(input);
  expect(result.errors?.[0].extensions.code).toBe('BAD_USER_INPUT');
});
