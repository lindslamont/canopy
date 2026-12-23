import { Readable } from 'stream';
import { createHash } from 'crypto';
import {
  CopyObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { GraphQLError } from 'graphql';
import sharp from 'sharp';
import { getS3Storage } from './s3';

interface Upload {
  bucket: string;
  id: string;
  object_key: string;
  content_type: string;
  byte_size: string;
  kind: string;
}

function invalid(message: string): never {
  throw new GraphQLError(message, { extensions: { code: 'BAD_USER_INPUT' } });
}

function matchesType(type: string, head: Buffer) {
  const ascii = head.toString('latin1');
  switch (type) {
    case 'audio/mpeg':
      return (
        ascii.startsWith('ID3') ||
        (head[0] === 255 && (head[1] & 0xe6) === 0xe2)
      );
    case 'audio/aac':
      return (
        ascii.startsWith('ADIF') ||
        ascii.startsWith('ID3') ||
        (head[0] === 255 && (head[1] & 0xf6) === 0xf0)
      );
    case 'audio/ogg':
      return ascii.startsWith('OggS');
    case 'video/mp4':
      return ascii.slice(4, 8) === 'ftyp';
    case 'video/webm':
      return (
        head.subarray(0, 4).toString('hex') === '1a45dfa3' &&
        ascii.includes('webm')
      );
    default:
      return false;
  }
}

export async function verifyUpload(asset: Upload, expected: string | null) {
  const client = getS3Storage().s3Client;
  const Bucket = asset.bucket;
  const Key = 'incoming/' + asset.id;
  const object = await client
    .send(new GetObjectCommand({ Bucket, Key }))
    .catch((error) => {
      if (error.$metadata?.httpStatusCode === 404)
        invalid('Upload not found. Please upload the file again.');
      throw error;
    });
  const body = object.Body;
  if (!(body instanceof Readable)) invalid('Empty upload.');
  if (
    object.ContentLength !== Number(asset.byte_size) ||
    object.ContentType !== asset.content_type ||
    !object.ETag
  ) {
    body.destroy();
    invalid('Uploaded size or content type does not match the request.');
  }
  // Hash in bounded memory. Only images need the whole buffer for decoding.
  const hash = createHash('sha256');
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of body) {
    if (asset.kind === 'IMAGE' || bytes < 512) chunks.push(chunk);
    bytes += chunk.length;
    hash.update(chunk);
  }
  const checksum = hash.digest('hex');
  if (bytes !== Number(asset.byte_size) || (expected && checksum !== expected))
    invalid('Upload checksum or size mismatch.');
  const data = Buffer.concat(chunks);
  let thumbnail: string | null = null;
  if (asset.kind === 'IMAGE') {
    const image = sharp(data, { limitInputPixels: 64000000 });
    const metadata = await image
      .metadata()
      .catch(() => invalid('Invalid image file.'));
    if ('image/' + metadata.format !== asset.content_type)
      invalid('Image format mismatch.');
    const preview = await image
      .rotate()
      .resize(240, 240, { fit: 'cover' })
      .jpeg({ quality: 80 })
      .toBuffer()
      .catch(() => invalid('Unable to read this image.'));
    thumbnail = asset.object_key + '.thumb.jpg';
    await client.send(
      new PutObjectCommand({
        Bucket,
        Key: thumbnail,
        Body: preview,
        ContentType: 'image/jpeg',
      })
    );
  } else if (!matchesType(asset.content_type, data))
    invalid('The file does not match the selected media type.');
  // Publish only the object version we actually checked.
  await client.send(
    new CopyObjectCommand({
      Bucket,
      Key: asset.object_key,
      CopySource: Bucket + '/' + Key,
      CopySourceIfMatch: object.ETag,
      MetadataDirective: 'REPLACE',
      ContentType: asset.content_type,
    })
  );
  return { thumbnail, checksum };
}
