import { attachment, uploadMedia } from '../uploadMedia';
jest.mock('react-native-image-picker', () => ({}));
jest.mock('react-native-document-picker', () => ({}));

it.each([
  ['image/png', 10],
  ['audio/mpeg', 25],
  ['video/mp4', 100],
] as const)('checks the %s limit before uploading', (type, mb) => {
  const select = (size: number) =>
    attachment('file:///item', 'sample', type, size);
  expect(select(mb * 1024 * 1024).size).toBe(mb * 1024 * 1024);
  expect(() => select(mb * 1024 * 1024 + 1)).toThrow(mb + ' MB');
});
it('streams the file with progress and reuses its upload key after a dropped request', async () => {
  const original = global.XMLHttpRequest;
  const progress = jest.fn();
  const file = attachment('file:///photo', 'photo.png', 'image/png', 100);
  const request = {
    data: {
      requestMediaUpload: {
        mediaAsset: { id: 'asset', status: 'UPLOAD_REQUESTED' },
        uploadUrl: 'https://storage.invalid/upload',
        uploadHeaders: [{ name: 'Content-Type', value: file.type }],
      },
    },
  };
  const mutate = jest
    .fn()
    .mockResolvedValueOnce(request)
    .mockResolvedValueOnce(request)
    .mockResolvedValueOnce({ data: { completeMediaUpload: { id: 'asset' } } });
  const client = { mutate } as unknown as Parameters<typeof uploadMedia>[0];
  let tries = 0;
  const header = jest.fn();
  const open = jest.fn();
  global.XMLHttpRequest = class {
    upload = { onprogress: jest.fn() };
    open = open;
    setRequestHeader = header;
    status = 200;
    onerror = jest.fn();
    onload = jest.fn();
    send(body: unknown) {
      expect(body).toEqual({ uri: file.uri });
      this.upload.onprogress({ loaded: 47 });
      if (!tries++) this.onerror();
      else this.onload();
    }
  } as unknown as typeof XMLHttpRequest;
  try {
    await expect(uploadMedia(client, file, progress)).rejects.toThrow(
      'interrupted'
    );
    await expect(uploadMedia(client, file, progress)).resolves.toBe('asset');
    expect(open).toHaveBeenCalledWith('PUT', 'https://storage.invalid/upload');
    expect(header).toHaveBeenCalledWith('Content-Type', 'image/png');
    expect(progress.mock.calls).toEqual([[47], [47], [100]]);
    expect(mutate.mock.calls[0][0].variables.input.idempotencyKey).toBe(
      file.key
    );
    expect(mutate.mock.calls[1][0].variables.input.idempotencyKey).toBe(
      file.key
    );
  } finally {
    global.XMLHttpRequest = original;
  }
});
