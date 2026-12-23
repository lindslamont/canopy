import { createHash } from 'crypto';
import { readFile } from 'fs/promises';
import { resolve } from 'path';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import sharp from 'sharp';
import { getConfig } from '../config/env';
import { getS3Storage } from '../storage/s3';

export async function storeStoryPhotos(files: string[]) {
  const config = getConfig().s3;
  const storage = getS3Storage(config);
  const photos = new Map<
    string,
    {
      key: string;
      thumbnail: string;
      bucket: string;
      bytes: number;
      checksum: string;
    }
  >();
  if (!files.length) return photos;
  await storage.ensureBucketsExist();
  const bucket = config.mediaBucket;
  async function upload(Key: string, Body: Buffer) {
    await storage.s3Client.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key,
        Body,
        ContentType: 'image/jpeg',
      })
    );
  }
  for (const file of new Set(files)) {
    const image = await readFile(
      resolve(__dirname, '../../../../seed-pins', file)
    );
    const checksum = createHash('sha256').update(image).digest('hex');
    const key = 'stories/' + checksum + '.jpg';
    const thumbnail = 'stories/' + checksum + '.thumb.jpg';
    if (!(await storage.objectExists(key))) await upload(key, image);
    if (!(await storage.objectExists(thumbnail))) {
      const preview = await sharp(image)
        .rotate()
        .resize(240, 240, { fit: 'cover' })
        .jpeg({ quality: 80 })
        .toBuffer();
      await upload(thumbnail, preview);
    }
    photos.set(file, { key, thumbnail, bucket, bytes: image.length, checksum });
  }
  return photos;
}
