import React from 'react';
import { AccessibilityInfo, Pressable } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { RootNavigator } from '../RootNavigator';
import { useAuth } from '../../auth/AuthContext';

jest.mock('../../auth/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../../screens/MyPinsScreen', () => ({
  MyPinsScreen: 'MyPinsScreen',
}));
jest.mock('../../screens/EditProfileScreen', () => ({
  EditProfileScreen: 'EditProfileScreen',
}));
jest.mock('../../screens/MapScreen', () => ({ MapScreen: 'MapScreen' }));
jest.mock('react-native-webview', () => ({ WebView: 'WebView' }));
jest.mock('../../../../../ui/canopy-intro.svg', () => '<svg />');
jest.mock('@react-navigation/stack', () => ({
  createStackNavigator: () => ({ Navigator: 'Stack', Screen: 'Screen' }),
}));
jest.mock('@react-navigation/bottom-tabs', () => ({
  createBottomTabNavigator: () => ({ Navigator: 'Tabs', Screen: 'Tab' }),
}));

let tree: ReactTestRenderer;
const session = (isAuthenticated: boolean) =>
  jest
    .mocked(useAuth)
    .mockReturnValue({ isAuthenticated } as ReturnType<typeof useAuth>);

async function launch(reduced: boolean, authenticated = false) {
  session(authenticated);
  jest
    .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
    .mockResolvedValue(reduced);
  await act(async () => {
    tree = create(React.createElement(RootNavigator));
  });
}

function enter() {
  act(() => {
    tree.root.findByType(Pressable).props.onPress();
  });
}

afterEach(() => {
  act(() => tree?.unmount());
  jest.restoreAllMocks();
});

it('waits for a tap, shows sign-in, then opens the map when authenticated', async () => {
  await launch(false);
  expect(
    tree.root.findByProps({ testID: 'animated-logo' }).props.javaScriptEnabled
  ).toBe(false);
  expect(tree.root.findAllByProps({ name: 'Auth' })).toHaveLength(0);
  enter();
  expect(tree.root.findByProps({ name: 'Auth' })).toBeDefined();
  session(true);
  act(() => tree.update(React.createElement(RootNavigator)));
  expect(tree.root.findByProps({ initialRouteName: 'MapTab' })).toBeDefined();
});

it('keeps the static landing page until tapped even with a restored session', async () => {
  await launch(true, true);
  expect(tree.root.findByProps({ testID: 'static-logo' })).toBeDefined();
  expect(tree.root.findAllByProps({ testID: 'animated-logo' })).toHaveLength(0);
  enter();
  expect(tree.root.findByProps({ initialRouteName: 'MapTab' })).toBeDefined();
});

it('falls back to the logo if the animation cannot render', async () => {
  await launch(false);
  act(() => {
    tree.root.findByProps({ testID: 'animated-logo' }).props.onError();
  });
  expect(tree.root.findByProps({ testID: 'static-logo' })).toBeDefined();
});
