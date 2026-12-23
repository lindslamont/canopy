import React from 'react';
import { Pressable, Switch, Text, TextInput } from 'react-native';
import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { EditPinSheet } from '../EditPinSheet';
import { UpdatePinDocument } from '../../graphql/generated/graphql';

const mockMutate = jest.fn();
const mockPick = jest.fn();
const mockUpload = jest.fn();
const mockPin = {
  id: 'pin-1',
  title: 'Original',
  visibility: 'PUBLIC',
  category: { id: 'images', name: 'Images' },
  contents: [
    {
      id: 'image-1',
      kind: 'IMAGE',
      text: null,
      caption: 'Original credit',
      media: {
        id: 'asset-1',
        thumbnailUrl: 'https://example.test/preview.jpg',
      },
    },
    { id: 'note-1', kind: 'TEXT', text: 'Original note', media: null },
  ],
};
jest.mock('@apollo/client', () => ({
  useApolloClient: () => ({ mutate: mockMutate }),
  useQuery: () => ({ data: { pin: mockPin } }),
}));
jest.mock('react-native-safe-area-context', () => ({
  useSafeAreaInsets: () => ({ bottom: 0 }),
}));
jest.mock('../../auth/AuthContext', () => ({
  useAuth: () => ({
    bootstrap: {
      categories: [{ id: 'images', name: 'Images', isActive: true }],
    },
  }),
}));
jest.mock('../uploadMedia', () => ({
  chooseFile: (...args: unknown[]) => mockPick(...args),
  uploadMedia: (...args: unknown[]) => mockUpload(...args),
}));

let tree: ReactTestRenderer;
const onSaved = jest.fn();
beforeEach(() => {
  jest.clearAllMocks();
  mockMutate.mockResolvedValue({ data: { updatePin: { id: 'pin-1' } } });
  act(() => {
    tree = create(
      React.createElement(EditPinSheet, {
        id: 'pin-1',
        onClose: jest.fn(),
        onSaved,
      })
    );
  });
});
afterEach(() => act(() => tree.unmount()));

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
    await button.props.onPress();
  });
}

it('sends only changed metadata and preserves existing attachments', async () => {
  expect(
    tree.root.findByProps({ accessibilityLabel: 'Pin title' }).props.value
  ).toBe('Original');
  act(() => tree.root.findByType(Switch).props.onValueChange(true));
  await press('Save changes');
  expect(mockMutate).toHaveBeenCalledWith({
    mutation: UpdatePinDocument,
    variables: { input: { id: 'pin-1', visibility: 'PRIVATE' } },
  });
  expect(mockUpload).not.toHaveBeenCalled();
  expect(onSaved).toHaveBeenCalledTimes(1);
});

it('uploads a replacement before saving and retains the other content item', async () => {
  mockPick.mockResolvedValue({
    kind: 'IMAGE',
    name: 'updated.jpg',
    uri: 'file:///updated.jpg',
    key: 'new',
  });
  mockUpload.mockResolvedValue('asset-2');
  await press('Replace attachment 1');
  await press('Library');
  act(() => {
    tree.root
      .findAllByType(TextInput)
      .find((node) => node.props.accessibilityLabel === 'Note 2')!
      .props.onChangeText('Updated note');
  });
  await press('Save changes');
  expect(mockUpload).toHaveBeenCalledTimes(1);
  expect(mockMutate.mock.calls[0][0].variables.input).toEqual({
    id: 'pin-1',
    contents: [
      {
        id: 'image-1',
        kind: 'IMAGE',
        mediaAssetId: 'asset-2',
        caption: null,
        sortOrder: 0,
      },
      { id: 'note-1', kind: 'TEXT', text: 'Updated note', sortOrder: 1 },
    ],
  });
  expect(mockUpload.mock.invocationCallOrder[0]).toBeLessThan(
    mockMutate.mock.invocationCallOrder[0]
  );
});
