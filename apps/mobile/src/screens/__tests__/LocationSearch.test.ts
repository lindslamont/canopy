import React from 'react';
import { Pressable, Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { LocationSearch, type Place } from '../LocationSearch';

const mockClient = { query: jest.fn() };
jest.mock('@apollo/client', () => ({ useApolloClient: () => mockClient }));
jest.mock('@react-native-async-storage/async-storage', () => ({
  getItem: jest.fn(),
  setItem: jest.fn(),
}));

const proximity = { latitude: -26.2041, longitude: 28.0473 };
const onSelect = jest.fn();
const place = (id: string): Place => ({
  id,
  label: 'City ' + id,
  source: 'fixture',
  coordinate: proximity,
  bounds: null,
});
const result = (...places: Place[]) => ({ data: { searchLocations: places } });
let tree: ReactTestRenderer;
const input = () => tree.root.findByType(TextInput);
const labels = () => tree.root.findAllByType(Text).map((t) => t.props.children);
const change = (text: string) =>
  act(() => {
    input().props.onChangeText(text);
  });
const tick = async (ms: number) =>
  act(async () => {
    jest.advanceTimersByTime(ms);
  });

beforeEach(async () => {
  jest.useFakeTimers();
  jest.resetAllMocks();
  jest
    .mocked(AsyncStorage.getItem)
    .mockResolvedValue(JSON.stringify(['a', 'b', 'c', 'd', 'e'].map(place)));
  jest.mocked(AsyncStorage.setItem).mockResolvedValue(undefined);
  await act(async () => {
    tree = create(
      React.createElement(LocationSearch, {
        userId: 'viewer',
        proximity: { ...proximity, accuracy: 5 } as typeof proximity,
        onSelect,
      })
    );
  });
  act(() => {
    input().props.onFocus();
  });
});

afterEach(() => {
  act(() => tree.unmount());
  jest.useRealTimers();
});

it('debounces normalized input, provides proximity and ignores late responses', async () => {
  let resolveFirst!: (value: ReturnType<typeof result>) => void;
  mockClient.query
    .mockReturnValueOnce(
      new Promise((resolve) => {
        resolveFirst = resolve;
      })
    )
    .mockResolvedValueOnce(result(place('latest')));
  change(' a ');
  await tick(350);
  change('ca');
  await tick(200);
  change('  cape   town ');
  await tick(299);
  expect(mockClient.query).not.toHaveBeenCalled();
  await tick(1);
  expect(mockClient.query).toHaveBeenCalledWith(
    expect.objectContaining({
      variables: { input: { query: 'cape town', limit: 5, proximity } },
    })
  );
  change('jozi');
  await tick(300);
  await act(async () => {
    resolveFirst(result(place('stale')));
  });
  expect(labels()).toContain('City latest');
  expect(labels()).not.toContain('City stale');
});

it('recalls places instantly, deduplicates and persists only the last five selections', async () => {
  expect(labels()).toContain('Recent searches');
  act(() => {
    tree.root.findAllByType(Pressable)[1].props.onPress();
  });
  expect(onSelect).toHaveBeenCalledWith(place('b'));
  expect(mockClient.query).not.toHaveBeenCalled();
  expect(AsyncStorage.setItem).toHaveBeenCalledWith(
    'canopy:location-search:viewer',
    JSON.stringify(['b', 'a', 'c', 'd', 'e'].map(place))
  );
  act(() => {
    input().props.onFocus();
  });
  change('new');
  mockClient.query.mockResolvedValueOnce(result(place('new')));
  await tick(300);
  act(() => {
    input().props.onSubmitEditing();
  });
  expect(onSelect).toHaveBeenLastCalledWith(place('new'));
  expect(AsyncStorage.setItem).toHaveBeenLastCalledWith(
    'canopy:location-search:viewer',
    JSON.stringify(['new', 'b', 'a', 'c', 'd'].map(place))
  );
  act(() => {
    tree.root
      .findByProps({ accessibilityLabel: 'Clear location search' })
      .props.onPress();
  });
  expect(input().props.value).toBe('');
  expect(onSelect).toHaveBeenLastCalledWith(null);
});

it('allows retry on errors and distinguishes an empty result', async () => {
  mockClient.query
    .mockRejectedValueOnce(new Error('offline'))
    .mockResolvedValueOnce(result());
  change('missing');
  await tick(300);
  expect(labels()).toContain('Search unavailable. Tap to retry.');
  act(() => {
    tree.root.findAllByType(Pressable)[1].props.onPress();
  });
  await tick(300);
  expect(labels()).toContain('No places found');
});
