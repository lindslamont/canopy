import type { useApolloClient } from '@apollo/client';
import { launchCamera, launchImageLibrary } from 'react-native-image-picker';
import DocumentPicker from 'react-native-document-picker';
import {
  RequestMediaUploadDocument,
  CompleteMediaUploadDocument,
  type MediaKind,
} from '../graphql/generated/graphql';

export interface Attachment {
  uri: string;
  name: string;
  type: string;
  size: number;
  kind: MediaKind;
  key: string;
}
const types: Record<string, MediaKind> = {
  'image/jpeg': 'IMAGE',
  'image/png': 'IMAGE',
  'image/webp': 'IMAGE',
  'audio/mpeg': 'AUDIO',
  'audio/aac': 'AUDIO',
  'audio/ogg': 'AUDIO',
  'video/mp4': 'VIDEO',
  'video/webm': 'VIDEO',
};
const limits = { IMAGE: 10, AUDIO: 25, VIDEO: 100 };
export function draftKey() {
  return (
    Date.now().toString(36) +
    '-' +
    Math.random().toString(36).slice(2) +
    '-' +
    Math.random().toString(36).slice(2)
  );
}
export function attachment(
  uri: string,
  name: string,
  type: string,
  size: number
): Attachment {
  const mime =
    (
      {
        'audio/mp3': 'audio/mpeg',
        'audio/x-aac': 'audio/aac',
        'application/ogg': 'audio/ogg',
        'image/jpg': 'image/jpeg',
      } as Record<string, string>
    )[type] ?? type;
  const kind = types[mime];
  if (!kind)
    throw new Error('Choose JPEG, PNG, WebP, MP3, AAC, OGG, MP4 or WebM.');
  if (!uri || !Number.isInteger(size) || size <= 0)
    throw new Error('Cannot read this file. Choose a local copy.');
  if (size > limits[kind] * 1024 * 1024)
    throw new Error(
      'Choose a file up to ' +
        limits[kind] +
        ' MB. Try compressing or trimming it first.'
    );
  return { uri, name, type: mime, size, kind, key: draftKey() };
}

export async function chooseFile(
  source: 'Camera' | 'Library' | 'Files',
  photosOnly = false
) {
  if (source === 'Files') {
    try {
      const doc = await DocumentPicker.pickSingle({
        type: photosOnly
          ? [DocumentPicker.types.images]
          : [
              DocumentPicker.types.audio,
              DocumentPicker.types.video,
              DocumentPicker.types.images,
            ],
        copyTo: 'cachesDirectory',
      });
      return attachment(
        doc.fileCopyUri || doc.uri,
        doc.name || 'file',
        doc.type || '',
        doc.size ?? 0
      );
    } catch (error) {
      if (DocumentPicker.isCancel(error)) return;
      throw error;
    }
  }
  const result =
    source === 'Camera'
      ? await launchCamera({ mediaType: 'photo', saveToPhotos: false })
      : await launchImageLibrary({
          mediaType: photosOnly ? 'photo' : 'mixed',
          selectionLimit: 1,
        });
  if (result.didCancel) return;
  const file = result.assets?.[0];
  if (!file?.uri)
    throw new Error(
      'Cannot open the camera or library. Check access and try again.'
    );
  return attachment(
    file.uri,
    file.fileName || 'attachment',
    file.type || '',
    file.fileSize ?? 0
  );
}

function put(
  file: Attachment,
  url: string,
  headers: { name: string; value: string }[],
  progress: (percent: number) => void
) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.timeout = 300000;
    headers.forEach(({ name, value }) => xhr.setRequestHeader(name, value));
    xhr.upload.onprogress = (event) =>
      progress(Math.min(99, Math.round((event.loaded / file.size) * 100)));
    const failed = () =>
      reject(new Error('Upload interrupted. Check your connection and retry.'));
    xhr.onerror = failed;
    xhr.ontimeout = failed;
    xhr.onabort = failed;
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : failed();
    // React Native streams a file URI via native networking, without base64 in JS.
    xhr.send({ uri: file.uri } as unknown as Blob);
  });
}

export async function uploadMedia(
  client: ReturnType<typeof useApolloClient>,
  file: Attachment,
  progress: (percent: number) => void
) {
  const result = await client.mutate({
    mutation: RequestMediaUploadDocument,
    fetchPolicy: 'no-cache',
    variables: {
      input: {
        idempotencyKey: file.key,
        kind: file.kind,
        fileName: file.name,
        contentType: file.type,
        byteSize: file.size,
        checksumSha256: null,
      },
    },
  });
  const ticket = result.data?.requestMediaUpload;
  if (!ticket) throw new Error('Could not start upload.');
  const id = ticket.mediaAsset.id;
  if (ticket.mediaAsset.status === 'UPLOAD_REQUESTED') {
    await put(file, ticket.uploadUrl, ticket.uploadHeaders, progress);
    const done = await client.mutate({
      mutation: CompleteMediaUploadDocument,
      variables: { input: { mediaAssetId: id, checksumSha256: null } },
    });
    if (!done.data?.completeMediaUpload)
      throw new Error('Could not verify upload.');
  } else if (!['UPLOADED', 'READY'].includes(ticket.mediaAsset.status))
    throw new Error('Please select this file again.');
  progress(100);
  return id;
}
