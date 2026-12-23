jest.mock('react-native-image-picker', () => ({}));
jest.mock('react-native-document-picker', () => ({}));
import React from 'react';
import { Modal, Pressable, Switch, Text } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { MapScreen } from '../MapScreen';
import { MapPinsDocument } from '../../graphql/generated/graphql';

const mockClient = { query: jest.fn(), mutate: jest.fn() };
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useIsFocused: () => true,
}));
jest.mock('@apollo/client', () => ({ useApolloClient: () => mockClient }));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
jest.mock('@maplibre/maplibre-react-native', () => ({
  Camera: 'Camera',
  MapView: 'MapView',
  UserLocation: 'UserLocation',
  ShapeSource: 'ShapeSource',
  CircleLayer: 'CircleLayer',
  MarkerView: 'MarkerView',
}));
jest.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    bootstrap: {
      me: { id: 'viewer' },
      categories: [
        { id: 'recipes', name: 'Recipes', isActive: true, color: '#e67e22' },
        { id: 'text', name: 'Text', color: '#27ae60' },
      ],
    },
  }),
}));
jest.mock('../LocationSearch', () => ({ LocationSearch: 'LocationSearch' }));
jest.mock('../../location/mapLocation', () => ({
  DEFAULT_MAP_CENTER: { latitude: 0, longitude: 0 },
  DEFAULT_WORLD_ZOOM: 1,
  getCachedUserLocation: async () => null,
  getInitialMapLocation: async () => ({
    center: { latitude: 0, longitude: 0 },
    zoomLevel: 14,
    permission: 'granted',
    source: 'gps',
  }),
}));

const navigate = jest.fn();
let tree: ReactTestRenderer;
async function pan(zoomLevel: number) {
  await act(async () => {
    tree.root.findByProps({ testID: 'map-view' }).props.onRegionDidChange({
      properties: {
        visibleBounds: [
          [29, -25],
          [27, -27],
        ],
        zoomLevel,
      },
    });
  });
}

async function press(label: string) {
  const button = tree.root
    .findAllByType(Pressable)
    .find(
      (node) =>
        node.props.accessibilityLabel === label ||
        node.findAllByType(Text).some((text) => text.props.children === label)
    );
  if (!button) throw new Error('Missing button ' + label);
  await act(async () => {
    button.props.onPress();
  });
}

beforeEach(async () => {
  mockClient.mutate.mockReset();
  mockClient.query.mockReset().mockResolvedValue({
    data: {
      pinsInBounds: {
        pins: [],
        clusters: [],
        pageInfo: { hasNextPage: false, endCursor: null },
      },
    },
  });
  await act(async () => {
    tree = create(
      React.createElement(MapScreen, {
        navigation: { navigate },
      })
    );
  });
  await pan(14);
});

afterEach(() => {
  act(() => tree.unmount());
});

it('batches edits, keeps applied filters across map movement and resets in one request', async () => {
  await press('Filter pins');
  await press('Text category');
  await press('Recipes category');
  await press('Text content');
  await press('Audio content');
  act(() => {
    tree.root.findByType(Switch).props.onValueChange(true);
  });
  expect(mockClient.query).toHaveBeenCalledTimes(1);
  await press('Apply filters');
  expect(mockClient.query).toHaveBeenCalledTimes(2);
  const expected = {
    categoryIds: ['recipes', 'text'],
    contentKinds: ['AUDIO', 'TEXT'],
    creatorId: 'viewer',
  };
  expect(mockClient.query.mock.calls[1][0]).toMatchObject({
    query: MapPinsDocument,
    variables: { input: { ...expected, after: null, zoom: 14 } },
  });
  await pan(9);
  expect(mockClient.query.mock.calls[2][0].variables.input).toMatchObject({
    ...expected,
    zoom: 9,
  });
  await press('Filter pins, 5 active');
  expect(tree.root.findByType(Switch).props.value).toBe(true);
  await press('Reset filters');
  expect(mockClient.query).toHaveBeenCalledTimes(4);
  expect(mockClient.query.mock.calls[3][0].variables.input).toMatchObject({
    categoryIds: null,
    contentKinds: null,
    creatorId: null,
    zoom: 9,
    after: null,
  });
  expect(tree.root.findAllByType(Modal)).toHaveLength(0);
  expect(
    tree.root.findByProps({ accessibilityLabel: 'Filter pins' })
  ).toBeDefined();
});

it('applies on dismissal and skips requests for unchanged selections', async () => {
  await press('Filter pins');
  await press('Image content');
  await press('Image content');
  await press('Close filters');
  expect(mockClient.query).toHaveBeenCalledTimes(1);
  await press('Filter pins');
  await press('Video content');
  await act(async () => {
    tree.root.findByType(Modal).props.onRequestClose();
  });
  expect(mockClient.query).toHaveBeenCalledTimes(2);
  expect(mockClient.query.mock.calls[1][0].variables.input).toMatchObject({
    contentKinds: ['VIDEO'],
    creatorId: null,
    categoryIds: null,
  });
  await press('Filter pins, 1 active');
  await press('Recipes category');
  await press('Close and apply filters');
  expect(mockClient.query).toHaveBeenCalledTimes(3);
  expect(mockClient.query.mock.calls[2][0].variables.input).toMatchObject({
    contentKinds: ['VIDEO'],
    creatorId: null,
    categoryIds: ['recipes'],
  });
});

it('opens the tapped pin by ID', () => {
  tree.root
    .findByProps({ id: 'map-pins' })
    .props.onPress({ features: [{ properties: { pinId: 'pin-1' } }] });
  expect(navigate).toHaveBeenCalledWith('PinDetail', { pinId: 'pin-1' });
});

async function startNote() {
  await press('Add pin');
  act(() => {
    tree.root.findByProps({ testID: 'map-view' }).props.onPress({
      geometry: { type: 'Point', coordinates: [28.05, -26.2] },
    });
  });
  await press('Select category');
  await press('Recipes');
}

function change(label: string, value: string) {
  act(() => {
    tree.root
      .findByProps({ accessibilityLabel: label })
      .props.onChangeText(value);
  });
}

function saveButton() {
  return tree.root
    .findAllByType(Pressable)
    .find((p) =>
      p.findAllByType(Text).some((t) => t.props.children === 'Save pin')
    )!;
}

it('validates notes and replaces the draft with the returned pin, then reloads the viewport', async () => {
  await startNote();
  expect(saveButton().props.disabled).toBe(true);
  change('Note', 'a'.repeat(1001));
  expect(saveButton().props.disabled).toBe(true);
  change('Note', '🌱'.repeat(1000));
  expect(saveButton().props.disabled).toBe(false);
  change('Note', 'Fresh bread');
  change('Pin title', '  Bakery  ');
  act(() =>
    tree.root
      .findByProps({ accessibilityLabel: 'Private pin' })
      .props.onValueChange(true)
  );
  let finish!: (result: object) => void;
  mockClient.mutate.mockImplementationOnce(
    () =>
      new Promise((resolve) => {
        finish = resolve;
      })
  );
  await press('Save pin');
  expect(
    tree.root.findByProps({ id: 'draft-pin' }).props.shape.geometry.coordinates
  ).toEqual([28.05, -26.2]);
  expect(mockClient.mutate.mock.calls[0][0].variables.input).toMatchObject({
    title: 'Bakery',
    visibility: 'PRIVATE',
    categoryId: 'recipes',
    coordinate: { longitude: 28.05, latitude: -26.2 },
    contents: [{ kind: 'TEXT', text: 'Fresh bread' }],
  });
  const pin = {
    id: 'saved',
    contents: [{ kind: 'TEXT' }],
    coordinate: { longitude: 28.05, latitude: -26.2 },
    category: { id: 'recipes', color: '#e67e22' },
  };
  mockClient.query.mockResolvedValueOnce({
    data: {
      pinsInBounds: {
        pins: [pin],
        clusters: [],
        pageInfo: { hasNextPage: false },
      },
    },
  });
  await act(async () => {
    finish({ data: { createPin: pin } });
  });
  expect(tree.root.findAllByProps({ id: 'draft-pin' })).toHaveLength(0);
  expect(mockClient.query).toHaveBeenCalledTimes(2);
  expect(
    tree.root.findByProps({ id: 'map-pins' }).props.shape.features
  ).toMatchObject([{ id: 'saved' }]);
});

it('keeps a failed note available for retry and removes it on cancel', async () => {
  await startNote();
  change('Note', 'Keep me');
  mockClient.mutate.mockRejectedValueOnce(new Error('offline'));
  await press('Save pin');
  expect(
    tree.root.findByProps({ accessibilityLabel: 'Note' }).props.value
  ).toBe('Keep me');
  expect(tree.root.findByProps({ accessibilityRole: 'alert' })).toBeDefined();
  await press('Cancel');
  expect(tree.root.findAllByProps({ id: 'draft-pin' })).toHaveLength(0);
  expect(mockClient.query).toHaveBeenCalledTimes(1);
});

it('lets the viewer open each story sharing the same point', async () => {
  const pins = ['Tree', 'River', 'Seasons'].map((id) => ({
    id,
    title: id,
    category: { name: 'Nature', color: '#009955' },
    creator: { username: 'canopy_stories' },
    coordinate: { longitude: 28, latitude: -26 },
  }));
  mockClient.query.mockResolvedValueOnce({
    data: {
      pinsInBounds: { pins, clusters: [], pageInfo: { hasNextPage: false } },
    },
  });
  await pan(15);
  await press('View 3 pins at this spot');
  await press('River');
  expect(navigate).toHaveBeenCalledWith('PinDetail', { pinId: 'River' });
  expect(
    tree.root.findAllByProps({ accessibilityLabel: 'Dismiss pins' })
  ).toHaveLength(0);
});

it('applies a public creator filter from a profile and clears it from the map', async () => {
  await act(async () => {
    tree.update(
      React.createElement(MapScreen, {
        navigation: { navigate },
        route: {
          params: { author: { id: 'other-creator', username: 'walker' } },
        },
      })
    );
  });
  expect(mockClient.query.mock.calls.at(-1)?.[0].variables.input).toMatchObject(
    {
      creatorId: 'other-creator',
      publicCreatorOnly: true,
    }
  );
  const badge = tree.root.findByProps({
    accessibilityLabel: 'Clear filter for @walker',
  });
  expect(
    badge
      .findAllByType(Text)
      .some(
        (node) => [node.props.children].flat().join('') === 'Pins by @walker'
      )
  ).toBe(true);
  await press('Clear filter for @walker');
  expect(mockClient.query.mock.calls.at(-1)?.[0].variables.input).toMatchObject(
    {
      creatorId: null,
      publicCreatorOnly: false,
    }
  );
});
