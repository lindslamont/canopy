import { Readable } from 'stream';
import { createHash } from 'crypto';
import sharp from 'sharp';
import { verifyUpload } from './verifyUpload';

const mockSend = jest.fn();
jest.mock('./s3', () => ({
  getS3Storage: () => ({ s3Client: { send: mockSend } }),
}));

function stage(data: Buffer, type = 'image/png', kind = 'IMAGE') {
  mockSend.mockResolvedValueOnce({
    Body: Readable.from([data]),
    ContentLength: data.length,
    ContentType: type,
    ETag: 'source-version',
  });
  return {
    id: 'asset',
    object_key: 'final',
    bucket: 'media',
    kind,
    content_type: type,
    byte_size: String(data.length),
  };
}

beforeEach(() => {
  mockSend.mockReset().mockResolvedValue({});
});

it('creates a JPEG preview and publishes only the verified version', async () => {
  const data = await sharp({
    create: { width: 8, height: 8, channels: 3, background: 'green' },
  })
    .png()
    .toBuffer();
  const checksum = createHash('sha256').update(data).digest('hex');
  await expect(verifyUpload(stage(data), checksum)).resolves.toEqual({
    checksum,
    thumbnail: 'final.thumb.jpg',
  });
  expect(
    await sharp(mockSend.mock.calls[1][0].input.Body).metadata()
  ).toMatchObject({ format: 'jpeg', width: 240, height: 240 });
  expect(mockSend.mock.calls[2][0].input).toMatchObject({
    CopySourceIfMatch: 'source-version',
    Key: 'final',
  });
});

it('never publishes missing, corrupted or mislabeled uploads', async () => {
  const data = Buffer.from('invalid');
  mockSend.mockRejectedValueOnce({ $metadata: { httpStatusCode: 404 } });
  const asset = stage(data);
  await expect(verifyUpload(asset, null)).rejects.toThrow('not found');
  await expect(verifyUpload(asset, '0'.repeat(64))).rejects.toThrow('checksum');
  await expect(verifyUpload(stage(data), null)).rejects.toThrow(
    'Invalid image'
  );
  await expect(
    verifyUpload(stage(data, 'video/mp4', 'VIDEO'), null)
  ).rejects.toThrow('media type');
  await expect(
    verifyUpload({ ...stage(data), byte_size: '1' }, null)
  ).rejects.toThrow('size');
  expect(mockSend).toHaveBeenCalledTimes(5);
});
