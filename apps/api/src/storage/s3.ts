import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
  CreateBucketCommand,
  HeadBucketCommand,
  BucketAlreadyOwnedByYou,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { S3Config } from '../config/env';

export class S3Storage {
  private client: S3Client;
  private signer: S3Client;
  private config: S3Config;

  constructor(config: S3Config) {
    this.config = config;
    const options = {
      requestChecksumCalculation: 'WHEN_REQUIRED' as const,
      endpoint: config.endpoint,
      region: config.region,
      credentials: {
        accessKeyId: config.accessKeyId,
        secretAccessKey: config.secretAccessKey,
      },
      forcePathStyle: config.forcePathStyle,
    };
    this.client = new S3Client(options);
    this.signer = config.publicEndpoint
      ? new S3Client({ ...options, endpoint: config.publicEndpoint })
      : this.client;
  }

  /**
   * Generate a short-lived presigned PUT URL for direct client-to-storage upload.
   * @param key - Object key within the media bucket
   * @param contentType - MIME type of the object being uploaded
   * @param expiresSeconds - Override the default PUT expiry
   */
  async generatePresignedPutUrl(
    key: string,
    contentType: string,
    expiresSeconds?: number,
    byteSize?: number,
  ): Promise<string> {
    const command = new PutObjectCommand({
      Bucket: this.config.mediaBucket,
      Key: key,
      ContentType: contentType,
      ContentLength: byteSize,
    });
    return getSignedUrl(this.signer, command, {
      signableHeaders: new Set(['content-type', 'content-length']),
      expiresIn: expiresSeconds ?? this.config.presignedPutExpiresSeconds,
    });
  }

  /**
   * Generate a short-lived presigned GET URL for reading an object.
   * @param key - Object key within the media bucket
   * @param expiresSeconds - Override the default GET expiry
   */
  async generatePresignedGetUrl(
    key: string,
    expiresSeconds?: number,
  ): Promise<string> {
    const command = new GetObjectCommand({
      Bucket: this.config.mediaBucket,
      Key: key,
    });
    return getSignedUrl(this.signer, command, {
      expiresIn: expiresSeconds ?? this.config.presignedGetExpiresSeconds,
    });
  }

  /**
   * Check whether an object exists in the media bucket.
   * Returns true if the object is present, false if it is absent (404),
   * and re-throws any other error.
   */
  async objectExists(key: string): Promise<boolean> {
    try {
      await this.client.send(
        new HeadObjectCommand({ Bucket: this.config.mediaBucket, Key: key }),
      );
      return true;
    } catch (err: unknown) {
      const status = (err as { $metadata?: { httpStatusCode?: number } })
        ?.$metadata?.httpStatusCode;
      if (status === 404) return false;
      throw err;
    }
  }

  /**
   * Permanently delete an object from the media bucket.
   * Resolves silently even if the object does not exist (idempotent).
   */
  async deleteObject(key: string): Promise<void> {
    await this.client.send(
      new DeleteObjectCommand({ Bucket: this.config.mediaBucket, Key: key }),
    );
  }

  /**
   * Ensure all required buckets exist, creating them if necessary.
   * Call once during application startup.
   */
  async ensureBucketsExist(buckets: string[] = [this.config.mediaBucket]): Promise<void> {
    for (const bucket of buckets) {
      try {
        await this.client.send(new HeadBucketCommand({ Bucket: bucket }));
        console.log(`[S3] Bucket already exists: ${bucket}`);
      } catch (err: unknown) {
        const status = (err as { $metadata?: { httpStatusCode?: number } })
          ?.$metadata?.httpStatusCode;
        if (status === 404 || status === 403) {
          // 404 = does not exist, 403 can also mean not found on some S3-compat stores
          try {
            await this.client.send(new CreateBucketCommand({ Bucket: bucket }));
            console.log(`[S3] Created bucket: ${bucket}`);
          } catch (createErr: unknown) {
            if (createErr instanceof BucketAlreadyOwnedByYou) {
              // Race condition — another process created it between our check and create
              console.log(`[S3] Bucket already owned: ${bucket}`);
            } else {
              throw createErr;
            }
          }
        } else {
          throw err;
        }
      }
    }
  }

  /** Expose the underlying S3Client for advanced use cases. */
  get s3Client(): S3Client {
    return this.client;
  }
}

// Module-level singleton — initialised lazily so tests can skip S3 entirely.
let _instance: S3Storage | null = null;

export function getS3Storage(config?: S3Config): S3Storage {
  if (!_instance) {
    if (!config) {
      throw new Error(
        'S3Storage has not been initialised. Pass an S3Config on first call.',
      );
    }
    _instance = new S3Storage(config);
  }
  return _instance;
}

/** Reset the singleton — used in tests only. */
export function resetS3StorageInstance(): void {
  _instance = null;
}
