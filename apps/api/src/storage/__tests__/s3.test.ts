import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { S3Storage, resetS3StorageInstance, getS3Storage } from '../s3';
import type { S3Config } from '../../config/env';

jest.mock('@aws-sdk/client-s3', () => {
  const original = jest.requireActual('@aws-sdk/client-s3');
  return {
    ...original,
    S3Client: jest.fn().mockImplementation(() => ({
      send: jest.fn(),
    })),
  };
});

jest.mock('@aws-sdk/s3-request-presigner', () => ({
  getSignedUrl: jest.fn(),
}));

const mockGetSignedUrl = getSignedUrl as jest.MockedFunction<typeof getSignedUrl>;

const testConfig: S3Config = {
  endpoint: 'http://localhost:9000',
  region: 'us-east-1',
  accessKeyId: 'test-key',
  secretAccessKey: 'test-secret',
  mediaBucket: 'test-bucket',
  forcePathStyle: true,
  presignedPutExpiresSeconds: 900,
  presignedGetExpiresSeconds: 3600,
};

describe('S3Storage', () => {
  let storage: S3Storage;
  let mockSend: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    resetS3StorageInstance();
    storage = new S3Storage(testConfig);
    mockSend = (storage.s3Client as unknown as { send: jest.Mock }).send;
  });

  describe('generatePresignedPutUrl', () => {
    it('returns a signed PUT URL using the default expiry', async () => {
      mockGetSignedUrl.mockResolvedValueOnce('https://minio/test-bucket/key?sig=put');

      const url = await storage.generatePresignedPutUrl('uploads/photo.jpg', 'image/jpeg');

      expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
      const [, , options] = mockGetSignedUrl.mock.calls[0];
      expect(options).toMatchObject({ expiresIn: testConfig.presignedPutExpiresSeconds });
      expect(url).toBe('https://minio/test-bucket/key?sig=put');
    });

    it('uses the provided expiry override', async () => {
      mockGetSignedUrl.mockResolvedValueOnce('https://minio/test-bucket/key?sig=put2');

      await storage.generatePresignedPutUrl('uploads/photo.jpg', 'image/jpeg', 120);

      const [, , options] = mockGetSignedUrl.mock.calls[0];
      expect(options).toMatchObject({ expiresIn: 120 });
    });
  });

  describe('generatePresignedGetUrl', () => {
    it('returns a signed GET URL using the default expiry', async () => {
      mockGetSignedUrl.mockResolvedValueOnce('https://minio/test-bucket/key?sig=get');

      const url = await storage.generatePresignedGetUrl('uploads/photo.jpg');

      expect(mockGetSignedUrl).toHaveBeenCalledTimes(1);
      const [, , options] = mockGetSignedUrl.mock.calls[0];
      expect(options).toMatchObject({ expiresIn: testConfig.presignedGetExpiresSeconds });
      expect(url).toBe('https://minio/test-bucket/key?sig=get');
    });

    it('uses the provided expiry override', async () => {
      mockGetSignedUrl.mockResolvedValueOnce('https://minio/test-bucket/key?sig=get2');

      await storage.generatePresignedGetUrl('uploads/photo.jpg', 600);

      const [, , options] = mockGetSignedUrl.mock.calls[0];
      expect(options).toMatchObject({ expiresIn: 600 });
    });
  });

  describe('objectExists', () => {
    it('returns true when HeadObject succeeds', async () => {
      mockSend.mockResolvedValueOnce({});

      const result = await storage.objectExists('uploads/photo.jpg');

      expect(result).toBe(true);
      expect(mockSend).toHaveBeenCalledTimes(1);
    });

    it('returns false when HeadObject returns a 404', async () => {
      const notFoundErr = Object.assign(new Error('Not Found'), {
        $metadata: { httpStatusCode: 404 },
      });
      mockSend.mockRejectedValueOnce(notFoundErr);

      const result = await storage.objectExists('uploads/missing.jpg');

      expect(result).toBe(false);
    });

    it('re-throws errors that are not 404', async () => {
      const serverErr = Object.assign(new Error('Internal Server Error'), {
        $metadata: { httpStatusCode: 500 },
      });
      mockSend.mockRejectedValueOnce(serverErr);

      await expect(storage.objectExists('uploads/photo.jpg')).rejects.toThrow(
        'Internal Server Error',
      );
    });
  });

  describe('getS3Storage singleton', () => {
    it('returns the same instance on repeated calls', () => {
      resetS3StorageInstance();
      const a = getS3Storage(testConfig);
      const b = getS3Storage();
      expect(a).toBe(b);
    });

    it('throws when called without config before initialisation', () => {
      resetS3StorageInstance();
      expect(() => getS3Storage()).toThrow(
        'S3Storage has not been initialised',
      );
    });
  });
});
