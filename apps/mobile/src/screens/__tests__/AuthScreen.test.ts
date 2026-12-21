import React from 'react';
import { Pressable, Text } from 'react-native';
import { act, create } from 'react-test-renderer';
import { useAuth } from '../../auth/AuthContext';
import { AuthScreen } from '../AuthScreen';

jest.mock('../../auth/AuthContext', () => ({ useAuth: jest.fn() }));

it('keeps unconfigured providers visible and only accepts email sign-in', () => {
  const signIn = jest.fn();
  jest.mocked(useAuth).mockReturnValue({
    signIn,
    isLoading: false,
    isAuthenticated: false,
    bootstrap: null,
    error: null,
    signOut: jest.fn(),
  });
  const tree = create(React.createElement(AuthScreen));
  const buttons = tree.root.findAllByType(Pressable);
  const [email, ...social] = buttons;
  expect(
    social.map((button) => button.findByType(Text).props.children)
  ).toEqual(['Google', 'Facebook', 'Apple']);
  for (const button of social) {
    expect(button.props.disabled).toBe(true);
    expect(button.props.onPress).toBeUndefined();
  }
  expect(email.props.disabled).toBe(false);
  act(() => {
    email.props.onPress();
  });
  expect(signIn).toHaveBeenCalledWith();
  tree.unmount();
});
