import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {Files} from 'files-sdk';
import {neon} from 'files-sdk/neon';
import {uploadsDir} from './db.ts';

function hasNeonStorageConfig(): boolean {
  return Boolean(
    process.env.AWS_ACCESS_KEY_ID?.trim() &&
    process.env.AWS_SECRET_ACCESS_KEY?.trim() &&
    process.env.AWS_ENDPOINT_URL_S3?.trim() &&
    process.env.AWS_REGION?.trim()
  );
}

let neonFiles: Files | null = null;

function getNeonFiles(): Files | null {
  if (!hasNeonStorageConfig()) return null;
  if (!neonFiles) {
    neonFiles = new Files({
      adapter: neon({bucket: process.env.NEON_STORAGE_BUCKET || 'ficg-media'}),
    });
  }
  return neonFiles;
}

export async function deleteUploadedMedia(filename: string): Promise<void> {
  const safeName = path.basename(filename);
  if (!safeName || safeName !== filename) return;

  const files = getNeonFiles();
  if (files) {
    const key = `uploads/${safeName}`;
    if (await files.exists(key)) await files.delete(key);
    return;
  }

  const objectUploadUrl = (process.env.MEDIA_OBJECT_UPLOAD_URL || '').trim();
  const objectPublicBase = (process.env.MEDIA_OBJECT_PUBLIC_URL || '').trim();
  const objectAuthHeader = (process.env.MEDIA_OBJECT_AUTH_TOKEN || '').trim();
  if (objectUploadUrl && objectPublicBase) {
    const objectBase = objectUploadUrl.endsWith('/') ? objectUploadUrl.slice(0, -1) : objectUploadUrl;
    const target = `${objectBase}/${safeName}`;
    const headers: Record<string, string> = {};
    if (objectAuthHeader) headers.Authorization = `Bearer ${objectAuthHeader}`;
    const response = await fetch(target, {method: 'DELETE', headers});
    if (!response.ok && response.status !== 404) throw new Error('OBJECT_STORAGE_DELETE_FAILED');
    return;
  }

  const destination = resolveUploadsFilePath(safeName);
  if (destination) await fs.promises.rm(destination, {force: true});
}

export async function getUploadedMedia(filename: string): Promise<{buffer: Buffer; mimeType: string} | null> {
  const safeName = path.basename(filename);
  if (!safeName || safeName !== filename) return null;
  const files = getNeonFiles();

  const key = 'uploads/' + filename;
  if (files) {
    if (!await files.exists(key)) return null;
    const file = await files.download(key);
    return {
      buffer: Buffer.from(await file.arrayBuffer()),
      mimeType: file.contentType || 'application/octet-stream',
    };
  }

  // External object storage uploads use MEDIA_OBJECT_PUBLIC_URL as their read base.
  const objectPublicBase = (process.env.MEDIA_OBJECT_PUBLIC_URL || '').trim();
  if (objectPublicBase) {
    const objectAuthHeader = (process.env.MEDIA_OBJECT_AUTH_TOKEN || '').trim();
    const headers: Record<string, string> = {};
    if (objectAuthHeader) headers.Authorization = `Bearer ${objectAuthHeader}`;
    const base = objectPublicBase.endsWith('/') ? objectPublicBase.slice(0, -1) : objectPublicBase;
    const response = await fetch(`${base}/${encodeURIComponent(filename)}`, {headers});
    if (response.status === 404) return null;
    if (!response.ok) throw new Error('OBJECT_STORAGE_DOWNLOAD_FAILED');
    return {
      buffer: Buffer.from(await response.arrayBuffer()),
      mimeType: response.headers.get('content-type') || 'application/octet-stream',
    };
  }

  return null;
}

export interface MediaUploadResult {
  url: string;
  mediaType: 'image' | 'video';
  storageProvider: 'persistent-disk' | 'object-storage' | 'local';
  fileSizeBytes: number;
  mimeType: string;
}

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_VIDEO_BYTES = 25 * 1024 * 1024; // 25 MB

export const ALLOWED_MEDIA_EXT: Record<string, {ext: string; type: 'image' | 'video'}> = {
  'image/jpeg': {ext: 'jpg', type: 'image'},
  'image/jpg': {ext: 'jpg', type: 'image'},
  'image/png': {ext: 'png', type: 'image'},
  'image/webp': {ext: 'webp', type: 'image'},
  'video/mp4': {ext: 'mp4', type: 'video'},
  'video/webm': {ext: 'webm', type: 'video'},
  'video/quicktime': {ext: 'mp4', type: 'video'},
};

export function getMediaStorageInfo() {
  const neonConfigured = hasNeonStorageConfig();
  const objectStorageBase = (process.env.MEDIA_OBJECT_UPLOAD_URL || '').trim();
  const persistentDiskPath = (process.env.PERSISTENT_DATA_DIR || process.env.DATA_DIR || '').trim();
  const objectStorageConfigured = neonConfigured || Boolean(objectStorageBase && (process.env.MEDIA_OBJECT_PUBLIC_URL || '').trim());
  const provider: 'object-storage' | 'persistent-disk' | 'local' = objectStorageConfigured
    ? 'object-storage'
    : persistentDiskPath
      ? 'persistent-disk'
      : 'local';

  return {
    provider,
    configCheck: {
      accessKeyId: Boolean(process.env.AWS_ACCESS_KEY_ID?.trim()),
      secretAccessKey: Boolean(process.env.AWS_SECRET_ACCESS_KEY?.trim()),
      endpoint: Boolean(process.env.AWS_ENDPOINT_URL_S3?.trim()),
      region: Boolean(process.env.AWS_REGION?.trim()),
    },
    persistentConfigured: provider !== 'local',
    objectStorageConfigured,
    maxImageBytes: MAX_IMAGE_BYTES,
    maxVideoBytes: MAX_VIDEO_BYTES,
    allowedImageTypes: ['image/jpeg', 'image/png', 'image/webp'],
    allowedVideoTypes: ['video/mp4', 'video/webm'],
  };
}

function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
  if (buffer.length < 8) return false;
  if (mimeType === 'image/jpeg' || mimeType === 'image/jpg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buffer.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  if (mimeType === 'video/webm') {
    // EBML header 0x1A 0x45 0xDF 0xA3
    return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }
  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') {
    // ISO Base Media box (typically "ftyp" at offset 4, or valid MP4 box header)
    const box = buffer.subarray(4, 8).toString('ascii');
    return ['ftyp', 'moov', 'mdat', 'free', 'wide'].includes(box);
  }
  return false;
}

export function resolveUploadsFilePath(filename: string): string | null {
  const safeName = path.basename(filename);
  if (!safeName || safeName !== filename) return null;
  const resolvedRoot = path.resolve(uploadsDir);
  const destination = path.resolve(resolvedRoot, safeName);
  if (!destination.startsWith(resolvedRoot + path.sep)) {
    return null;
  }
  return destination;
}

export async function saveUploadedMedia(
  buffer: Buffer,
  rawMimeType: string
): Promise<MediaUploadResult> {
  const mimeType = rawMimeType.split(';')[0].trim().toLowerCase();
  const meta = ALLOWED_MEDIA_EXT[mimeType];
  if (!meta) {
    throw new Error('UNSUPPORTED_MEDIA_TYPE');
  }

  const maxBytes = meta.type === 'video' ? MAX_VIDEO_BYTES : MAX_IMAGE_BYTES;
  if (buffer.length === 0) {
    throw new Error('EMPTY_MEDIA_FILE');
  }
  if (buffer.length > maxBytes) {
    throw new Error(meta.type === 'video' ? 'VIDEO_TOO_LARGE' : 'IMAGE_TOO_LARGE');
  }

  if (!validateMagicBytes(buffer, mimeType)) {
    throw new Error('INVALID_MEDIA_SIGNATURE');
  }

  const info = getMediaStorageInfo();
  const filename = `${crypto.randomUUID()}.${meta.ext}`;

  const neonStorage = getNeonFiles();
  if (neonStorage) {
    await neonStorage.upload(`uploads/${filename}`, buffer, {contentType: mimeType});
    return {
      url: `/uploads/${filename}`,
      mediaType: meta.type,
      storageProvider: 'object-storage',
      fileSizeBytes: buffer.length,
      mimeType,
    };
  }

  // Optional external object storage webhook/REST PUT integration when configured in production env
  const objectUploadUrl = (process.env.MEDIA_OBJECT_UPLOAD_URL || '').trim();
  const objectPublicBase = (process.env.MEDIA_OBJECT_PUBLIC_URL || '').trim();
  const objectAuthHeader = (process.env.MEDIA_OBJECT_AUTH_TOKEN || '').trim();

  if (objectUploadUrl && objectPublicBase) {
    const targetPut = `${objectUploadUrl.replace(/\/$/, '')}/${filename}`;
    const headers: Record<string, string> = {'Content-Type': mimeType};
    if (objectAuthHeader) {
      headers['Authorization'] = `Bearer ${objectAuthHeader}`;
    }
    const resp = await fetch(targetPut, {
      method: 'PUT',
      headers,
      body: new Uint8Array(buffer),
    });
    if (!resp.ok) {
      throw new Error('OBJECT_STORAGE_UPLOAD_FAILED');
    }
    return {
      url: `${objectPublicBase.replace(/\/$/, '')}/${filename}`,
      mediaType: meta.type,
      storageProvider: 'object-storage',
      fileSizeBytes: buffer.length,
      mimeType,
    };
  }

  // Confined write into persistent DATA_DIR/uploads
  const destination = resolveUploadsFilePath(filename);
  if (!destination) {
    throw new Error('INVALID_STORAGE_PATH');
  }

  await fs.promises.writeFile(destination, buffer);
  return {
    url: `/uploads/${filename}`,
    mediaType: meta.type,
    storageProvider: info.provider === 'persistent-disk' ? 'persistent-disk' : 'local',
    fileSizeBytes: buffer.length,
    mimeType,
  };
}
