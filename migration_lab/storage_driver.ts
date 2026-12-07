import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import type {DatabaseSync} from 'node:sqlite';
import {assertIsolatedTmpPath} from './synthetic_fixtures.ts';

export const LAB_MAX_IMAGE_BYTES = 8 * 1024 * 1024;
export const LAB_MAX_VIDEO_BYTES = 25 * 1024 * 1024;

export const LAB_ALLOWED_MEDIA: Record<string, {ext: string; mediaType: 'image' | 'video'}> = {
  'image/jpeg': {ext: 'jpg', mediaType: 'image'},
  'image/jpg': {ext: 'jpg', mediaType: 'image'},
  'image/png': {ext: 'png', mediaType: 'image'},
  'image/webp': {ext: 'webp', mediaType: 'image'},
  'video/mp4': {ext: 'mp4', mediaType: 'video'},
  'video/webm': {ext: 'webm', mediaType: 'video'},
  'video/quicktime': {ext: 'mp4', mediaType: 'video'},
};

export function validateMagicBytes(buffer: Buffer, mimeType: string): boolean {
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
    return buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
  }
  if (mimeType === 'video/mp4' || mimeType === 'video/quicktime') {
    const box = buffer.subarray(4, 8).toString('ascii');
    return ['ftyp', 'moov', 'mdat', 'free', 'wide'].includes(box);
  }
  return false;
}

export interface UnifiedPutResult {
  key: string;
  publicOrGatewayUrl: string;
  mediaType: 'image' | 'video';
  mimeType: string;
  fileSizeBytes: number;
  sha256: string;
  etag: string;
  storageProvider: 'local-tmp' | 'cloudflare-r2';
}

export interface MediaStorageDriver {
  readonly providerName: 'local-tmp' | 'cloudflare-r2';
  putObject(key: string, buffer: Buffer, rawMimeType: string): Promise<UnifiedPutResult>;
  getObject(key: string): Promise<{body: Buffer; mimeType: string; etag: string} | null>;
  headObject(key: string): Promise<{exists: boolean; sizeBytes: number; mimeType: string; etag: string} | null>;
  deleteObject(key: string): Promise<boolean>;
  createSignedReadUrl(key: string, ttlSec?: number): string;
  verifySignedReadUrl(fullUrl: string, nowMs?: number): {valid: boolean; key?: string; reason?: string};
}

function assertValidUploadPayload(buffer: Buffer, rawMimeType: string) {
  const mimeType = rawMimeType.split(';')[0].trim().toLowerCase();
  const meta = LAB_ALLOWED_MEDIA[mimeType];
  if (!meta) throw new Error('UNSUPPORTED_MEDIA_TYPE');
  if (buffer.length === 0) throw new Error('EMPTY_MEDIA_FILE');
  const limit = meta.mediaType === 'video' ? LAB_MAX_VIDEO_BYTES : LAB_MAX_IMAGE_BYTES;
  if (buffer.length > limit) {
    throw new Error(meta.mediaType === 'video' ? 'VIDEO_TOO_LARGE' : 'IMAGE_TOO_LARGE');
  }
  if (!validateMagicBytes(buffer, mimeType)) {
    throw new Error('INVALID_MEDIA_SIGNATURE');
  }
  return {mimeType, meta};
}

export class LocalTempStorageDriver implements MediaStorageDriver {
  readonly providerName = 'local-tmp' as const;
  private readonly rootDir: string;
  private readonly signingSecret: string;

  constructor(rootDirInput: string, signingSecret = 'lab-local-signing-secret') {
    this.rootDir = assertIsolatedTmpPath(rootDirInput);
    fs.mkdirSync(this.rootDir, {recursive: true});
    this.signingSecret = signingSecret;
  }

  private safeResolve(key: string): string {
    const clean = path.basename(key);
    if (!clean || clean !== key) throw new Error('INVALID_STORAGE_KEY');
    return path.join(this.rootDir, clean);
  }

  async putObject(key: string, buffer: Buffer, rawMimeType: string): Promise<UnifiedPutResult> {
    const {mimeType, meta} = assertValidUploadPayload(buffer, rawMimeType);
    const dest = this.safeResolve(key);
    await fs.promises.writeFile(dest, buffer);
    const sha256 = crypto.createHash('sha256').update(buffer).digest('hex');
    const etag = `"${crypto.createHash('md5').update(buffer).digest('hex')}"`;
    return {
      key: path.basename(key),
      publicOrGatewayUrl: `/uploads/${path.basename(key)}`,
      mediaType: meta.mediaType,
      mimeType,
      fileSizeBytes: buffer.length,
      sha256,
      etag,
      storageProvider: 'local-tmp',
    };
  }

  async getObject(key: string) {
    const dest = this.safeResolve(key);
    if (!fs.existsSync(dest)) return null;
    const body = await fs.promises.readFile(dest);
    const etag = `"${crypto.createHash('md5').update(body).digest('hex')}"`;
    return {body, mimeType: 'application/octet-stream', etag};
  }

  async headObject(key: string) {
    const dest = this.safeResolve(key);
    if (!fs.existsSync(dest)) return null;
    const st = await fs.promises.stat(dest);
    return {exists: true, sizeBytes: st.size, mimeType: 'application/octet-stream', etag: ''};
  }

  async deleteObject(key: string): Promise<boolean> {
    const dest = this.safeResolve(key);
    if (!fs.existsSync(dest)) return false;
    await fs.promises.unlink(dest);
    return true;
  }

  createSignedReadUrl(key: string, ttlSec = 120): string {
    const cleanKey = path.basename(key);
    const exp = Math.floor(Date.now() / 1000) + ttlSec;
    const sig = crypto
      .createHmac('sha256', this.signingSecret)
      .update(`${cleanKey}:${exp}`)
      .digest('hex');
    return `/uploads/${cleanKey}?exp=${exp}&sig=${sig}`;
  }

  verifySignedReadUrl(fullUrl: string, nowMs = Date.now()) {
    const u = new URL(fullUrl, 'http://127.0.0.1');
    const cleanKey = path.basename(u.pathname);
    const exp = Number(u.searchParams.get('exp') || 0);
    const sig = u.searchParams.get('sig') || '';
    if (!cleanKey || !exp || !sig) return {valid: false, reason: 'MISSING_SIGNATURE'};
    if (Math.floor(nowMs / 1000) > exp) return {valid: false, reason: 'EXPIRED_URL'};
    const expected = crypto
      .createHmac('sha256', this.signingSecret)
      .update(`${cleanKey}:${exp}`)
      .digest('hex');
    if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
      return {valid: false, reason: 'INVALID_SIGNATURE'};
    }
    return {valid: true, key: cleanKey};
  }
}

export interface R2DriverConfig {
  endpoint: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  region?: string;
  signingSecret?: string;
}

function hmacSha256(key: string | Buffer, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

export class CloudflareR2S3Driver implements MediaStorageDriver {
  readonly providerName = 'cloudflare-r2' as const;
  private readonly endpointUrl: URL;
  private readonly bucket: string;
  private readonly accessKeyId: string;
  private readonly secretAccessKey: string;
  private readonly region: string;
  private readonly signingSecret: string;

  constructor(cfg: R2DriverConfig) {
    this.endpointUrl = new URL(cfg.endpoint.replace(/\/$/, ''));
    if (
      this.endpointUrl.hostname !== '127.0.0.1' &&
      this.endpointUrl.hostname !== 'localhost'
    ) {
      throw new Error(`Stage 1 sandbox refuses external R2 network endpoint: ${cfg.endpoint}`);
    }
    this.bucket = cfg.bucket;
    this.accessKeyId = cfg.accessKeyId;
    this.secretAccessKey = cfg.secretAccessKey;
    this.region = cfg.region || 'auto';
    this.signingSecret = cfg.signingSecret || cfg.secretAccessKey;
  }

  private signHeaders(method: string, objectPath: string, bodyDigestHex: string, extraHeaders: Record<string, string> = {}) {
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const host = this.endpointUrl.host;

    const allHeaders: Record<string, string> = {
      host,
      'x-amz-content-sha256': bodyDigestHex,
      'x-amz-date': amzDate,
      ...Object.fromEntries(Object.entries(extraHeaders).map(([k, v]) => [k.toLowerCase(), v])),
    };

    const sortedKeys = Object.keys(allHeaders).sort();
    const canonicalHeaders = sortedKeys.map((k) => `${k}:${allHeaders[k].trim()}\n`).join('');
    const signedHeaders = sortedKeys.join(';');

    const canonicalRequest = [
      method,
      objectPath,
      '',
      canonicalHeaders,
      signedHeaders,
      bodyDigestHex,
    ].join('\n');

    const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      scope,
      sha256Hex(canonicalRequest),
    ].join('\n');

    const kDate = hmacSha256(`AWS4${this.secretAccessKey}`, dateStamp);
    const kRegion = hmacSha256(kDate, this.region);
    const kService = hmacSha256(kRegion, 's3');
    const kSigning = hmacSha256(kService, 'aws4_request');
    const signature = crypto.createHmac('sha256', kSigning).update(stringToSign).digest('hex');

    return {
      ...allHeaders,
      authorization: `AWS4-HMAC-SHA256 Credential=${this.accessKeyId}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    };
  }

  private objectPath(key: string): string {
    const clean = path.basename(key);
    if (!clean || clean !== key) throw new Error('INVALID_STORAGE_KEY');
    return `/${this.bucket}/${encodeURIComponent(clean)}`;
  }

  async putObject(key: string, buffer: Buffer, rawMimeType: string): Promise<UnifiedPutResult> {
    const {mimeType, meta} = assertValidUploadPayload(buffer, rawMimeType);
    const cleanKey = path.basename(key);
    const objPath = this.objectPath(cleanKey);
    const payloadHash = sha256Hex(buffer);
    const headers = this.signHeaders('PUT', objPath, payloadHash, {'content-type': mimeType});
    const resp = await fetch(`${this.endpointUrl.origin}${objPath}`, {
      method: 'PUT',
      headers,
      body: new Uint8Array(buffer),
    });
    if (!resp.ok) {
      throw new Error(`R2_PUT_FAILED_${resp.status}`);
    }
    const etag = resp.headers.get('etag') || `"${crypto.createHash('md5').update(buffer).digest('hex')}"`;
    return {
      key: cleanKey,
      // Gateway path remains /uploads/<key> so Web and Android API contracts remain untouched!
      publicOrGatewayUrl: `/uploads/${cleanKey}`,
      mediaType: meta.mediaType,
      mimeType,
      fileSizeBytes: buffer.length,
      sha256: payloadHash,
      etag,
      storageProvider: 'cloudflare-r2',
    };
  }

  async getObject(key: string) {
    const objPath = this.objectPath(key);
    const headers = this.signHeaders('GET', objPath, sha256Hex(''));
    const resp = await fetch(`${this.endpointUrl.origin}${objPath}`, {method: 'GET', headers});
    if (resp.status === 404) return null;
    if (!resp.ok) throw new Error(`R2_GET_FAILED_${resp.status}`);
    const body = Buffer.from(await resp.arrayBuffer());
    return {
      body,
      mimeType: resp.headers.get('content-type') || 'application/octet-stream',
      etag: resp.headers.get('etag') || '',
    };
  }

  async headObject(key: string) {
    const objPath = this.objectPath(key);
    const headers = this.signHeaders('HEAD', objPath, sha256Hex(''));
    const resp = await fetch(`${this.endpointUrl.origin}${objPath}`, {method: 'HEAD', headers});
    if (resp.status === 404) return null;
    if (!resp.ok) throw new Error(`R2_HEAD_FAILED_${resp.status}`);
    return {
      exists: true,
      sizeBytes: Number(resp.headers.get('content-length') || 0),
      mimeType: resp.headers.get('content-type') || 'application/octet-stream',
      etag: resp.headers.get('etag') || '',
    };
  }

  async deleteObject(key: string): Promise<boolean> {
    const objPath = this.objectPath(key);
    const headers = this.signHeaders('DELETE', objPath, sha256Hex(''));
    const resp = await fetch(`${this.endpointUrl.origin}${objPath}`, {method: 'DELETE', headers});
    if (resp.status === 404) return false;
    if (!resp.ok) throw new Error(`R2_DELETE_FAILED_${resp.status}`);
    return true;
  }

  createSignedReadUrl(key: string, ttlSec = 120): string {
    const cleanKey = path.basename(key);
    const exp = Math.floor(Date.now() / 1000) + ttlSec;
    const payload = `${this.bucket}/${cleanKey}:${exp}`;
    const sig = crypto.createHmac('sha256', this.signingSecret).update(payload).digest('hex');
    return `${this.endpointUrl.origin}/${this.bucket}/${encodeURIComponent(cleanKey)}?exp=${exp}&sig=${sig}`;
  }

  verifySignedReadUrl(fullUrl: string, nowMs = Date.now()) {
    try {
      const u = new URL(fullUrl);
      const segments = u.pathname.split('/').filter(Boolean);
      if (segments.length !== 2 || segments[0] !== this.bucket) {
        return {valid: false, reason: 'BUCKET_MISMATCH'};
      }
      const cleanKey = decodeURIComponent(segments[1]);
      const exp = Number(u.searchParams.get('exp') || 0);
      const sig = u.searchParams.get('sig') || '';
      if (!exp || !sig) return {valid: false, reason: 'MISSING_SIGNATURE'};
      if (Math.floor(nowMs / 1000) > exp) return {valid: false, reason: 'EXPIRED_URL'};
      const expected = crypto
        .createHmac('sha256', this.signingSecret)
        .update(`${this.bucket}/${cleanKey}:${exp}`)
        .digest('hex');
      if (sig.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) {
        return {valid: false, reason: 'INVALID_SIGNATURE'};
      }
      return {valid: true, key: cleanKey};
    } catch {
      return {valid: false, reason: 'MALFORMED_URL'};
    }
  }
}

export function checkMediaReadAccess(
  db: DatabaseSync,
  mediaPath: string,
  viewerUserId: string | null
): {allowed: boolean; status: number; reason: string} {
  const draftRef = db
    .prepare('SELECT user_id FROM video_drafts WHERE server_media_url = ? LIMIT 1')
    .get(mediaPath) as {user_id: string} | undefined;
  if (draftRef) {
    const published = Boolean(
      db.prepare('SELECT 1 FROM short_videos WHERE video_url = ? OR cover_url = ? LIMIT 1').get(mediaPath, mediaPath) ||
        db.prepare('SELECT 1 FROM community_posts WHERE media_url = ? LIMIT 1').get(mediaPath) ||
        db.prepare('SELECT 1 FROM stories WHERE media_url = ? LIMIT 1').get(mediaPath) ||
        db.prepare('SELECT 1 FROM users WHERE avatar_url = ? OR cover_url = ? LIMIT 1').get(mediaPath, mediaPath)
    );
    if (!published) {
      if (viewerUserId !== draftRef.user_id) {
        return {allowed: false, status: 403, reason: 'UNPUBLISHED_DRAFT_OWNER_ONLY'};
      }
      return {allowed: true, status: 200, reason: 'DRAFT_OWNER'};
    }
  }

  const asset = db
    .prepare('SELECT owner_id, visibility FROM media_assets WHERE url = ? LIMIT 1')
    .get(mediaPath) as {owner_id: string; visibility: string} | undefined;
  if (!asset) {
    return {allowed: false, status: 403, reason: 'UNINDEXED_MEDIA_DENIED'};
  }

  const ownerId = asset.owner_id;
  if (viewerUserId === ownerId) {
    return {allowed: true, status: 200, reason: 'OWNER'};
  }
  if (viewerUserId) {
    const blocked = db
      .prepare('SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?) LIMIT 1')
      .get(ownerId, viewerUserId, viewerUserId, ownerId);
    if (blocked) return {allowed: false, status: 403, reason: 'BLOCKED'};

    const excluded = db
      .prepare('SELECT 1 FROM content_exclusions WHERE owner_id = ? AND hidden_from_user_id = ? LIMIT 1')
      .get(ownerId, viewerUserId);
    if (excluded) return {allowed: false, status: 403, reason: 'EXCLUDED'};
  }

  if (asset.visibility === 'private') {
    return {allowed: false, status: 403, reason: 'PRIVATE_ASSET'};
  }

  const owner = db
    .prepare('SELECT is_private, is_minor, account_type, birth_year FROM users WHERE id = ? LIMIT 1')
    .get(ownerId) as {is_private: number; is_minor: number; account_type: string; birth_year: number | null} | undefined;
  if (!owner) {
    return {allowed: false, status: 403, reason: 'OWNER_NOT_FOUND'};
  }

  const isMinor =
    owner.is_minor === 1 ||
    owner.account_type === 'child' ||
    (typeof owner.birth_year === 'number' && new Date().getFullYear() - owner.birth_year < 18);

  if (asset.visibility === 'friends' || asset.visibility === 'followers' || owner.is_private === 1 || isMinor) {
    if (!viewerUserId) {
      return {allowed: false, status: 403, reason: 'AUTH_REQUIRED_FOR_PROTECTED_MEDIA'};
    }
    const isFriend = Boolean(
      db
        .prepare(
          "SELECT 1 FROM friendships WHERE ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)) AND status = 'accepted' LIMIT 1"
        )
        .get(viewerUserId, ownerId, ownerId, viewerUserId)
    );
    if (!isFriend) {
      return {allowed: false, status: 403, reason: 'MINOR_OR_PRIVATE_PROTECTED'};
    }
  }

  return {allowed: true, status: 200, reason: 'ALLOWED'};
}

export async function startMockR2Server(storageDirInput: string): Promise<{
  endpoint: string;
  close: () => Promise<void>;
}> {
  const storageDir = assertIsolatedTmpPath(storageDirInput);
  fs.mkdirSync(storageDir, {recursive: true});

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const auth = String(req.headers.authorization || '');
    if (!auth.startsWith('AWS4-HMAC-SHA256 Credential=')) {
      res.writeHead(403, {'Content-Type': 'application/xml'});
      res.end('<Error><Code>AccessDenied</Code></Error>');
      return;
    }

    const parts = urlObj.pathname.split('/').filter(Boolean);
    if (parts.length !== 2) {
      res.writeHead(400);
      res.end('Bad key');
      return;
    }
    const bucket = parts[0];
    const key = path.basename(decodeURIComponent(parts[1]));
    const bucketDir = path.join(storageDir, bucket);
    fs.mkdirSync(bucketDir, {recursive: true});
    const filePath = path.join(bucketDir, key);
    const metaPath = `${filePath}.meta.json`;

    if (req.method === 'PUT') {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(Buffer.from(ch));
      const body = Buffer.concat(chunks);
      const declaredSha = String(req.headers['x-amz-content-sha256'] || '');
      const actualSha = sha256Hex(body);
      if (declaredSha && declaredSha !== actualSha) {
        res.writeHead(400);
        res.end('Digest mismatch');
        return;
      }
      const etag = `"${crypto.createHash('md5').update(body).digest('hex')}"`;
      const contentType = String(req.headers['content-type'] || 'application/octet-stream');
      fs.writeFileSync(filePath, body);
      fs.writeFileSync(metaPath, JSON.stringify({contentType, etag, sizeBytes: body.length}));
      res.writeHead(200, {ETag: etag});
      res.end();
      return;
    }

    if (req.method === 'HEAD') {
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const meta = fs.existsSync(metaPath)
        ? (JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {contentType: string; etag: string; sizeBytes: number})
        : {contentType: 'application/octet-stream', etag: '', sizeBytes: fs.statSync(filePath).size};
      res.writeHead(200, {
        'Content-Type': meta.contentType,
        'Content-Length': String(meta.sizeBytes),
        ETag: meta.etag,
      });
      res.end();
      return;
    }

    if (req.method === 'GET') {
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const body = fs.readFileSync(filePath);
      const meta = fs.existsSync(metaPath)
        ? (JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {contentType: string; etag: string})
        : {contentType: 'application/octet-stream', etag: ''};
      res.writeHead(200, {
        'Content-Type': meta.contentType,
        'Content-Length': String(body.length),
        ETag: meta.etag,
      });
      res.end(body);
      return;
    }

    if (req.method === 'DELETE') {
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end();
        return;
      }
      fs.unlinkSync(filePath);
      if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
      res.writeHead(204);
      res.end();
      return;
    }

    res.writeHead(405);
    res.end();
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind mock R2 server');
  return {
    endpoint: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

export interface SupabaseStorageConfig {
  projectUrl: string;
  bucket: string;
  apiKey: string;
  objectPrefix?: string;
  allowRemote?: boolean;
  signingSecret?: string;
}

export class SupabaseStorageDriver implements MediaStorageDriver {
  readonly providerName = 'supabase-storage' as unknown as 'cloudflare-r2';
  readonly storageLabel = 'supabase-storage' as const;
  private readonly baseUrl: URL;
  private readonly bucket: string;
  private readonly apiKey: string;
  private readonly prefix: string;
  private readonly signingSecret: string;

  constructor(cfg: SupabaseStorageConfig) {
    this.baseUrl = new URL(cfg.projectUrl.replace(/\/$/, ''));
    const isLocal = this.baseUrl.hostname === '127.0.0.1' || this.baseUrl.hostname === 'localhost';
    if (!isLocal && !cfg.allowRemote) {
      throw new Error('Stage 2 sandbox refuses external Supabase endpoint unless allowRemote=true');
    }
    if (!isLocal && this.baseUrl.protocol !== 'https:') {
      throw new Error('Remote Supabase Storage endpoint must use HTTPS');
    }
    this.bucket = encodeURIComponent(cfg.bucket);
    this.apiKey = cfg.apiKey;
    this.prefix = (cfg.objectPrefix || 'stage2-lab').replace(/^\/+|\/+$/g, '');
    this.signingSecret = cfg.signingSecret || 'stage2-supabase-local-sign-secret';
  }

  private remoteKey(key: string): string {
    const clean = path.basename(key);
    if (!clean || clean !== key) throw new Error('INVALID_STORAGE_KEY');
    return this.prefix ? `${this.prefix}/${clean}` : clean;
  }

  private authHeaders(extra: Record<string, string> = {}): Record<string, string> {
    return {
      Authorization: `Bearer ${this.apiKey}`,
      apikey: this.apiKey,
      ...extra,
    };
  }

  async putObject(key: string, buffer: Buffer, rawMimeType: string): Promise<UnifiedPutResult> {
    const {mimeType, meta} = assertValidUploadPayload(buffer, rawMimeType);
    const cleanKey = path.basename(key);
    const objectPath = this.remoteKey(cleanKey);
    const url = `${this.baseUrl.origin}/storage/v1/object/${this.bucket}/${objectPath}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: this.authHeaders({
        'Content-Type': mimeType,
        'x-upsert': 'true',
      }),
      body: new Uint8Array(buffer),
    });
    if (!resp.ok) {
      throw new Error(`SUPABASE_PUT_FAILED_${resp.status}`);
    }
    const sha256 = sha256Hex(buffer);
    const etag = resp.headers.get('etag') || `"${crypto.createHash('md5').update(buffer).digest('hex')}"`;
    return {
      key: cleanKey,
      publicOrGatewayUrl: `/uploads/${cleanKey}`,
      mediaType: meta.mediaType,
      mimeType,
      fileSizeBytes: buffer.length,
      sha256,
      etag,
      // Keep return field compatible with UnifiedPutResult; storageLabel identifies supabase-storage
      storageProvider: 'local-tmp',
    };
  }

  async getObject(key: string) {
    const objectPath = this.remoteKey(key);
    const url = `${this.baseUrl.origin}/storage/v1/object/authenticated/${this.bucket}/${objectPath}`;
    const resp = await fetch(url, {
      method: 'GET',
      headers: this.authHeaders(),
    });
    if (resp.status === 404 || resp.status === 400) return null;
    if (!resp.ok) throw new Error(`SUPABASE_GET_FAILED_${resp.status}`);
    const body = Buffer.from(await resp.arrayBuffer());
    return {
      body,
      mimeType: resp.headers.get('content-type') || 'application/octet-stream',
      etag: resp.headers.get('etag') || '',
    };
  }

  async headObject(key: string) {
    const objectPath = this.remoteKey(key);
    const url = `${this.baseUrl.origin}/storage/v1/object/authenticated/${this.bucket}/${objectPath}`;
    const resp = await fetch(url, {
      method: 'HEAD',
      headers: this.authHeaders(),
    });
    if (resp.status === 404 || resp.status === 400) return null;
    if (!resp.ok) throw new Error(`SUPABASE_HEAD_FAILED_${resp.status}`);
    return {
      exists: true,
      sizeBytes: Number(resp.headers.get('content-length') || 0),
      mimeType: resp.headers.get('content-type') || 'application/octet-stream',
      etag: resp.headers.get('etag') || '',
    };
  }

  async deleteObject(key: string): Promise<boolean> {
    const objectPath = this.remoteKey(key);
    const url = `${this.baseUrl.origin}/storage/v1/object/${this.bucket}/${objectPath}`;
    const resp = await fetch(url, {
      method: 'DELETE',
      headers: this.authHeaders(),
    });
    if (resp.status === 404) return false;
    if (!resp.ok) throw new Error(`SUPABASE_DELETE_FAILED_${resp.status}`);
    return true;
  }

  async createRemoteSignedReadUrl(key: string, ttlSec = 120): Promise<string> {
    const objectPath = this.remoteKey(key);
    const url = `${this.baseUrl.origin}/storage/v1/object/sign/${this.bucket}/${objectPath}`;
    const resp = await fetch(url, {
      method: 'POST',
      headers: this.authHeaders({'Content-Type': 'application/json'}),
      body: JSON.stringify({expiresIn: ttlSec}),
    });
    if (!resp.ok) {
      throw new Error(`SUPABASE_SIGN_FAILED_${resp.status}`);
    }
    const json = (await resp.json()) as {signedURL?: string; signedUrl?: string};
    const rel = json.signedURL || json.signedUrl || '';
    if (!rel) throw new Error('SUPABASE_SIGN_EMPTY_RESPONSE');
    if (rel.startsWith('http://') || rel.startsWith('https://')) return rel;
    return `${this.baseUrl.origin}/storage/v1${rel.startsWith('/') ? rel : `/${rel}`}`;
  }

  createSignedReadUrl(key: string, ttlSec = 120): string {
    const cleanKey = path.basename(key);
    const exp = Math.floor(Date.now() / 1000) + ttlSec;
    const token = crypto
      .createHmac('sha256', this.signingSecret)
      .update(`${this.bucket}/${this.prefix}/${cleanKey}:${exp}`)
      .digest('hex');
    return `${this.baseUrl.origin}/storage/v1/object/sign/${this.bucket}/${encodeURIComponent(cleanKey)}?exp=${exp}&token=${token}`;
  }

  verifySignedReadUrl(fullUrl: string, nowMs = Date.now()) {
    try {
      const u = new URL(fullUrl);
      const token = u.searchParams.get('token') || '';
      const exp = Number(u.searchParams.get('exp') || 0);
      const cleanKey = path.basename(decodeURIComponent(u.pathname));
      if (!cleanKey || !exp || !token) return {valid: false, reason: 'MISSING_SIGNATURE'};
      if (Math.floor(nowMs / 1000) > exp) return {valid: false, reason: 'EXPIRED_URL'};
      const expected = crypto
        .createHmac('sha256', this.signingSecret)
        .update(`${this.bucket}/${this.prefix}/${cleanKey}:${exp}`)
        .digest('hex');
      if (token.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(token), Buffer.from(expected))) {
        return {valid: false, reason: 'INVALID_SIGNATURE'};
      }
      return {valid: true, key: cleanKey};
    } catch {
      return {valid: false, reason: 'MALFORMED_URL'};
    }
  }
}

export async function startMockSupabaseStorageServer(
  storageDirInput: string,
  expectedApiKey = 'LAB_SUPABASE_KEY_ONLY',
  signingSecret = 'stage2-supabase-local-sign-secret'
): Promise<{
  projectUrl: string;
  close: () => Promise<void>;
}> {
  const storageDir = assertIsolatedTmpPath(storageDirInput);
  fs.mkdirSync(storageDir, {recursive: true});

  const server = http.createServer(async (req, res) => {
    const urlObj = new URL(req.url || '/', 'http://127.0.0.1');
    const pathname = urlObj.pathname;

    // Public signed download endpoint (token checked without Bearer header)
    if (req.method === 'GET' && pathname.startsWith('/storage/v1/object/sign/')) {
      const rest = pathname.slice('/storage/v1/object/sign/'.length);
      const slashIdx = rest.indexOf('/');
      if (slashIdx <= 0) {
        res.writeHead(400);
        res.end('Bad signed path');
        return;
      }
      const bucket = rest.slice(0, slashIdx);
      const objRel = rest.slice(slashIdx + 1);
      const exp = Number(urlObj.searchParams.get('exp') || 0);
      const token = urlObj.searchParams.get('token') || '';
      const expected = crypto
        .createHmac('sha256', signingSecret)
        .update(`${bucket}/${objRel}:${exp}`)
        .digest('hex');
      if (!exp || Math.floor(Date.now() / 1000) > exp || token !== expected) {
        res.writeHead(403, {'Content-Type': 'application/json'});
        res.end(JSON.stringify({error: 'Invalid or expired signed URL'}));
        return;
      }
      const resolved = path.resolve(storageDir, bucket, objRel);
      const bucketRoot = path.resolve(storageDir, bucket) + path.sep;
      if (!resolved.startsWith(bucketRoot) || !fs.existsSync(resolved)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const body = fs.readFileSync(resolved);
      res.writeHead(200, {'Content-Type': 'application/octet-stream', 'Content-Length': String(body.length)});
      res.end(body);
      return;
    }

    const auth = String(req.headers.authorization || '');
    const apiKey = String(req.headers.apikey || '');
    if (auth !== `Bearer ${expectedApiKey}` || apiKey !== expectedApiKey) {
      res.writeHead(401, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({error: 'Unauthorized'}));
      return;
    }

    if (req.method === 'POST' && pathname.startsWith('/storage/v1/object/sign/')) {
      const rest = pathname.slice('/storage/v1/object/sign/'.length);
      const slashIdx = rest.indexOf('/');
      if (slashIdx <= 0) {
        res.writeHead(400);
        res.end();
        return;
      }
      const bucket = rest.slice(0, slashIdx);
      const objRel = rest.slice(slashIdx + 1);
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(Buffer.from(ch));
      const payload = JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as {expiresIn?: number};
      const ttl = Math.max(1, Number(payload.expiresIn || 120));
      const exp = Math.floor(Date.now() / 1000) + ttl;
      const token = crypto
        .createHmac('sha256', signingSecret)
        .update(`${bucket}/${objRel}:${exp}`)
        .digest('hex');
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({signedURL: `/object/sign/${bucket}/${objRel}?exp=${exp}&token=${token}`}));
      return;
    }

    const isAuthenticatedRead = pathname.startsWith('/storage/v1/object/authenticated/');
    const prefix = isAuthenticatedRead ? '/storage/v1/object/authenticated/' : '/storage/v1/object/';
    if (!pathname.startsWith(prefix)) {
      res.writeHead(404);
      res.end();
      return;
    }

    const rest = pathname.slice(prefix.length);
    const slashIdx = rest.indexOf('/');
    if (slashIdx <= 0) {
      res.writeHead(400);
      res.end();
      return;
    }
    const bucket = rest.slice(0, slashIdx);
    const objRel = rest.slice(slashIdx + 1);
    const bucketRoot = path.resolve(storageDir, bucket);
    fs.mkdirSync(bucketRoot, {recursive: true});
    const filePath = path.resolve(bucketRoot, objRel);
    if (!filePath.startsWith(bucketRoot + path.sep)) {
      res.writeHead(400);
      res.end();
      return;
    }
    const metaPath = `${filePath}.meta.json`;

    if (req.method === 'POST') {
      const chunks: Buffer[] = [];
      for await (const ch of req) chunks.push(Buffer.from(ch));
      const body = Buffer.concat(chunks);
      fs.mkdirSync(path.dirname(filePath), {recursive: true});
      const etag = `"${crypto.createHash('md5').update(body).digest('hex')}"`;
      const contentType = String(req.headers['content-type'] || 'application/octet-stream');
      fs.writeFileSync(filePath, body);
      fs.writeFileSync(metaPath, JSON.stringify({contentType, etag, sizeBytes: body.length}));
      res.writeHead(200, {'Content-Type': 'application/json', ETag: etag});
      res.end(JSON.stringify({Key: `${bucket}/${objRel}`}));
      return;
    }

    if (req.method === 'HEAD') {
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const meta = fs.existsSync(metaPath)
        ? (JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {contentType: string; etag: string; sizeBytes: number})
        : {contentType: 'application/octet-stream', etag: '', sizeBytes: fs.statSync(filePath).size};
      res.writeHead(200, {
        'Content-Type': meta.contentType,
        'Content-Length': String(meta.sizeBytes),
        ETag: meta.etag,
      });
      res.end();
      return;
    }

    if (req.method === 'GET') {
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end();
        return;
      }
      const body = fs.readFileSync(filePath);
      const meta = fs.existsSync(metaPath)
        ? (JSON.parse(fs.readFileSync(metaPath, 'utf8')) as {contentType: string; etag: string})
        : {contentType: 'application/octet-stream', etag: ''};
      res.writeHead(200, {
        'Content-Type': meta.contentType,
        'Content-Length': String(body.length),
        ETag: meta.etag,
      });
      res.end(body);
      return;
    }

    if (req.method === 'DELETE') {
      if (!fs.existsSync(filePath)) {
        res.writeHead(404);
        res.end();
        return;
      }
      fs.unlinkSync(filePath);
      if (fs.existsSync(metaPath)) fs.unlinkSync(metaPath);
      res.writeHead(200, {'Content-Type': 'application/json'});
      res.end(JSON.stringify({message: 'Deleted'}));
      return;
    }

    res.writeHead(405);
    res.end();
  });

  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve());
  });
  const addr = server.address();
  if (!addr || typeof addr === 'string') throw new Error('Failed to bind mock Supabase Storage server');
  return {
    projectUrl: `http://127.0.0.1:${addr.port}`,
    close: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

