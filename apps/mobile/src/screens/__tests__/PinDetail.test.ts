import React from 'react';
import { Linking, Image, Pressable, Text } from 'react-native';
import { WebView } from 'react-native-webview';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { PinDetailScreen } from '../PinDetailScreen';

const mockQuery = jest.fn();
jest.mock('../../auth/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('@apollo/client', () => ({
  useQuery: (...args: unknown[]) => mockQuery(...args),
}));
jest.mock('@react-navigation/native', () => ({
  useIsFocused: () => true,
  DefaultTheme: { colors: {} },
}));
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));

const creator = { id: 'author', username: 'walker', bio: 'City walks' };
const navigate = jest.fn();
const retry = jest.fn().mockResolvedValue({});
const props = {
  navigation: { navigate },
  route: { params: { pinId: 'place' } },
} as unknown as React.ComponentProps<typeof PinDetailScreen>;
let tree: ReactTestRenderer;
function render(contents: object[]) {
  mockQuery.mockReturnValue({
    data: {
      pin: {
        creator,
        title: 'A walk',
        createdAt: '2026-01-01',
        category: { name: 'Trips' },
        contents,
      },
    },
    refetch: retry,
  });
  act(() => {
    tree = create(React.createElement(PinDetailScreen, props));
  });
}
function press(label: string) {
  act(() =>
    tree.root.findByProps({ accessibilityLabel: label }).props.onPress()
  );
}
afterEach(() => {
  act(() => tree.unmount());
  jest.clearAllMocks();
});
it('orders text and opens the selected creator', () => {
  render([
    { id: 'b', kind: 'TEXT', sortOrder: 1, text: 'End' },
    { id: 'a', kind: 'TEXT', sortOrder: 0, text: 'Start' },
  ]);
  const labels = tree.root
    .findAllByType(Text)
    .map((node) => node.props.children);
  expect(labels).toEqual(
    expect.arrayContaining(['Trips', 'City walks', 'Start', 'End'])
  );
  expect(labels.indexOf('Start')).toBeLessThan(labels.indexOf('End'));
  press('View profile of walker');
  expect(navigate).toHaveBeenCalledWith('CreatorProfile', {
    userId: 'author',
    creator,
  });
});
const media = { status: 'READY', originalUrl: 'https://host/photo?a=1&b=2' };
it('opens a zoomable photo and closes it', () => {
  render([{ id: 'photo', kind: 'IMAGE', media }]);
  press('Enlarge photo');
  press('Zoom in');
  expect(
    tree.root.findAllByType(Image)[1].props.style[1].transform
  ).toContainEqual({ scale: 2 });
  press('Zoom out');
  act(() =>
    tree.root
      .findAllByType(Pressable)
      .find((p) =>
        p.findAllByType(Text).some((t) => t.props.children === 'Close')
      )!
      .props.onPress()
  );
  expect(tree.root.findAllByType(Image)).toHaveLength(1);
});
it.each(['AUDIO', 'VIDEO'])(
  'offers playback controls for %s and retries failed media',
  (kind) => {
    render([{ id: 'file', kind, media }]);
    const player = tree.root.findByType(WebView);
    expect(player.props.source.html).toContain(
      '<' + kind.toLowerCase() + ' controls'
    );
    expect(player.props.source.html).toContain('a=1&amp;b=2');
    act(() => player.props.onError());
    act(() => tree.root.findAllByType(Pressable)[1].props.onPress());
    expect(retry).toHaveBeenCalled();
  }
);

it('shows linked credits and opens the selected source', () => {
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true);
  render([
    {
      id: 'note',
      kind: 'TEXT',
      text: 'Photo [Credit](https://commons.wikimedia.org/)',
    },
  ]);
  const link = tree.root.findByProps({ accessibilityRole: 'link' });
  expect(link.props.children).toBe('Credit');
  link.props.onPress();
  expect(open).toHaveBeenCalledWith('https://commons.wikimedia.org/');
  open.mockRestore();
});
