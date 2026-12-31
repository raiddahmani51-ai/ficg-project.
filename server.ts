import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import {GoogleGenAI, Type} from '@google/genai';
import {WebSocket, WebSocketServer} from 'ws';
import {
  db,
  grantXpSafely,
  recordCreatorSupport,
  releasesDir,
  resolveServerVerifiedVip,
  uploadsDir,
} from './server/db.ts';
import {COUNTRIES} from './server/seedData.ts';
import {deleteUploadedMedia, getMediaStorageInfo, getUploadedMedia, resolveUploadsFilePath, saveUploadedMedia} from './server/storage.ts';
import {registerExtendedRoutes} from './server/routesExtra.ts';

const PORT = Number(process.env.PORT) || 3000;
const IS_PRODUCTION = process.env.NODE_ENV === 'production';

function isWeakOrPlaceholderSecret(val: string): boolean {
  const trimmed = val.trim();
  if (trimmed.length < 32) return true;
  return /^(change_me|my_|example|default|test|password|123456)/i.test(trimmed);
}

const rawSessionSecret = (process.env.SESSION_SECRET || '').trim();
if (IS_PRODUCTION && isWeakOrPlaceholderSecret(rawSessionSecret)) {
  console.error(
    '[FICG FATAL] SESSION_SECRET must be set in production to a strong random value (at least 32 characters). Refusing to start.'
  );
  process.exit(1);
}

const rawAdminPasscode = (process.env.ADMIN_PASSCODE || '').trim();
if (
  IS_PRODUCTION &&
  (!rawAdminPasscode ||
    rawAdminPasscode.length < 8 ||
    /^(admin|12345678|password|changeme|ficgadmin)$/i.test(rawAdminPasscode))
) {
  console.error(
    '[FICG FATAL] ADMIN_PASSCODE must be configured in production (minimum 8 non-trivial characters). Refusing to start.'
  );
  process.exit(1);
}

const SESSION_SECRET = rawSessionSecret || crypto.randomBytes(32).toString('hex');

const authRateWindows = new Map<string, number[]>();

function getClientIp(req: express.Request): string {
  return String(req.ip || req.socket?.remoteAddress || 'unknown').slice(0, 64);
}

function pruneRateBucket(fullKey: string, windowMs: number, now = Date.now()): number[] {
  const arr = authRateWindows.get(fullKey);
  if (!arr || arr.length === 0) return [];
  const valid = arr.filter((ts) => now - ts < windowMs);
  if (valid.length === 0) {
    authRateWindows.delete(fullKey);
  } else if (valid.length !== arr.length) {
    authRateWindows.set(fullKey, valid);
  }
  return valid;
}

function maybeSweepRateMap(windowMs = 15 * 60_000) {
  if (authRateWindows.size <= 2000) return;
  const now = Date.now();
  for (const [k, list] of authRateWindows.entries()) {
    const valid = list.filter((ts) => now - ts < windowMs);
    if (valid.length === 0) {
      authRateWindows.delete(k);
    } else {
      authRateWindows.set(k, valid);
    }
  }
}

function inspectRateLimit(
  bucket: string,
  key: string,
  maxCount: number,
  windowMs: number
): {allowed: boolean; retryAfterSec: number} {
  const now = Date.now();
  const fullKey = `${bucket}:${key}`;
  const valid = pruneRateBucket(fullKey, windowMs, now);
  if (valid.length >= maxCount) {
    const oldest = valid[0] || now;
    const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    return {allowed: false, retryAfterSec};
  }
  return {allowed: true, retryAfterSec: 0};
}

function recordRateHit(bucket: string, key: string, windowMs: number): void {
  maybeSweepRateMap(windowMs);
  const now = Date.now();
  const fullKey = `${bucket}:${key}`;
  const valid = pruneRateBucket(fullKey, windowMs, now);
  valid.push(now);
  authRateWindows.set(fullKey, valid);
}

function consumeRateLimit(
  bucket: string,
  key: string,
  maxCount: number,
  windowMs: number
): {allowed: boolean; retryAfterSec: number} {
  const check = inspectRateLimit(bucket, key, maxCount, windowMs);
  if (!check.allowed) return check;
  recordRateHit(bucket, key, windowMs);
  return {allowed: true, retryAfterSec: 0};
}

function clearRateLimit(bucket: string, key: string): void {
  authRateWindows.delete(`${bucket}:${key}`);
}

function checkPasswordChangeRateLimit(
  userId: string,
  ip: string,
  recordFailure = false,
  clear = false
): {allowed: boolean; retryAfterSec: number} {
  const windowMs = 15 * 60_000;
  const userKey = `pw_fail_user:${userId}`;
  const ipKey = `pw_fail_ip:${ip}`;
  if (clear) {
    clearRateLimit('sec', userKey);
    return {allowed: true, retryAfterSec: 0};
  }
  if (recordFailure) {
    recordRateHit('sec', userKey, windowMs);
    recordRateHit('sec', ipKey, windowMs);
    return {allowed: true, retryAfterSec: 0};
  }
  const userFailCheck = inspectRateLimit('sec', userKey, 5, windowMs);
  if (!userFailCheck.allowed) return userFailCheck;
  const ipFailCheck = inspectRateLimit('sec', ipKey, 15, windowMs);
  if (!ipFailCheck.allowed) return ipFailCheck;
  const userReqCheck = consumeRateLimit('sec', `pw_req:${userId}`, 12, windowMs);
  if (!userReqCheck.allowed) return userReqCheck;
  return {allowed: true, retryAfterSec: 0};
}

const VALID_PLATFORMS = new Set(['PC', 'Mobile', 'PlayStation', 'Xbox']);
const VALID_LANGUAGES = new Set([
  'ar',
  'en',
  'fr',
  'es',
  'de',
  'pt',
  'tr',
  'ja',
  'zh',
]);
const AVATAR_COLORS = ['#EC4899', '#F43F5E', '#F59E0B', '#3B82F6', '#10B981', '#8B5CF6'];

const VIP_PLANS = [
  {
    code: 'vip_monthly',
    nameAr: 'عضوية VIP الشهرية',
    nameEn: 'VIP Monthly Pass',
    priceUsd: 4.99,
    amountCents: 499,
    durationDays: 30,
    benefitsAr: [
      'شارة VIP الموثقة من الخادم بجانب اسمك في المنشورات والتعليقات والفيديوهات',
      'إطار ملف شخصي ذهبي مميز مع تمييز بطاقات التفاعل',
      'أولوية إبراز المقاطع القصيرة والمشاركات في أقسام الألعاب',
    ],
    benefitsEn: [
      'Server-verified VIP badge across profile, posts, comments, and videos',
      'Signature golden VIP profile frame and highlighted author cards',
      'Featured creator flair across short videos and game hubs',
    ],
  },
  {
    code: 'vip_annual',
    nameAr: 'عضوية VIP السنوية',
    nameEn: 'VIP Annual Pass',
    priceUsd: 39.99,
    amountCents: 3999,
    durationDays: 365,
    benefitsAr: [
      'جميع مزايا VIP الشهرية مع توفير 33% سنوياً',
      'وصول مبكر لأقسام الألعاب والتحديثات المضافة حديثاً',
      'تحقق مستمر عبر الخادم عند تفعيل بوابة الدفع الرسمية',
    ],
    benefitsEn: [
      'All VIP Monthly perks with 33% annual savings',
      'Early access to newly launched game communities',
      'Continuous server-side subscription verification',
    ],
  },
];

function hashSecret(secret: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(secret, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verifySecret(secret: string, stored: string): boolean {
  if (!stored || !stored.includes(':')) return false;
  const [salt, keyHex] = stored.split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(secret, salt, 64);
  const original = Buffer.from(keyHex, 'hex');
  if (derived.length !== original.length) return false;
  return crypto.timingSafeEqual(derived, original);
}

interface SessionPayload {
  userId: string;
  role: string;
  exp: number;
  sid?: string;
  tv?: number;
}

function signToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): SessionPayload | null {
  if (!token || !token.includes('.')) return null;
  const [encoded, sig] = token.split('.');
  if (!encoded || !sig) return null;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed || typeof parsed.userId !== 'string' || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k) out[k] = decodeURIComponent(v);
  }
  return out;
}

function setSessionCookie(res: express.Response, name: string, value: string, maxAgeSeconds: number) {
  res.cookie(name, value, {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: maxAgeSeconds * 1000,
    path: '/',
  });
}

function clearSessionCookie(res: express.Response, name: string) {
  res.cookie(name, '', {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    partitioned: true,
    maxAge: 0,
    path: '/',
  });
}

function checkOriginOrCustomHeader(req: express.Request): boolean {
  if (req.get('X-Requested-With') === 'XMLHttpRequest') return true;
  if (req.get('Authorization')?.startsWith('Bearer ')) return true;
  const origin = req.get('Origin');
  const host = req.get('X-Forwarded-Host') || req.get('Host');
  if (!origin || !host) return true;
  try {
    const originHost = new URL(origin).host;
    return originHost === host;
  } catch {
    return false;
  }
}

function validateSessionPayload(payload: SessionPayload | null): SessionPayload | null {
  if (!payload || typeof payload.userId !== 'string' || payload.exp < Date.now()) {
    return null;
  }
  if (payload.role !== 'admin') {
    const usr = db
      .prepare('SELECT id, token_version FROM users WHERE id = ?')
      .get(payload.userId) as {id: string; token_version?: number} | undefined;
    if (!usr) return null;
    const tokenTv = typeof payload.tv === 'number' ? payload.tv : 1;
    if (Number(usr.token_version || 1) !== tokenTv) return null;
    if (payload.sid) {
      const sess = db
        .prepare('SELECT is_revoked FROM user_sessions WHERE id = ? AND user_id = ?')
        .get(payload.sid, payload.userId) as {is_revoked: number} | undefined;
      if (!sess || sess.is_revoked === 1) return null;
    }
  }
  return payload;
}

function extractUserSession(req: express.Request): SessionPayload | null {
  let payload: SessionPayload | null = null;
  const authHeader = req.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    payload = verifyToken(authHeader.slice(7).trim());
  }
  if (!payload) {
    const cookies = parseCookies(req.headers.cookie);
    if (cookies.ficg_session) {
      payload = verifyToken(cookies.ficg_session);
    }
  }
  return validateSessionPayload(payload);
}

function extractAdminSession(req: express.Request): boolean {
  const adminHeader = req.get('X-Admin-Token');
  if (adminHeader) {
    const payload = verifyToken(adminHeader);
    if (payload?.role === 'admin') return true;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.ficg_admin) {
    const payload = verifyToken(cookies.ficg_admin);
    if (payload?.role === 'admin') return true;
  }
  const userSession = extractUserSession(req);
  if (userSession?.role === 'admin') return true;
  return false;
}

interface DbUserRow {
  id: string;
  username: string;
  display_name: string;
  email: string;
  password_hash: string;
  role: string;
  country_code: string;
  country_name: string;
  region_state: string;
  language: string;
  platforms_json: string;
  is_minor: number;
  is_vip: number;
  avatar_color: string;
  bio: string;
  allow_dm_from: string;
  allow_friend_requests_from: string;
  created_at: string;
}

function parsePlatformsJson(raw: unknown): string[] {
  try {
    const arr = JSON.parse(String(raw || '["Mobile"]'));
    return Array.isArray(arr) ? arr.map(String).filter((p) => VALID_PLATFORMS.has(p)) : ['Mobile'];
  } catch {
    return ['Mobile'];
  }
}

function safeParseJson<T>(raw: unknown, fallback: T): T {
  try {
    return JSON.parse(String(raw || '')) as T;
  } catch {
    return fallback;
  }
}

function resolveRegistrationAge(
  body: Record<string, unknown>
):
  | {ok: true; age: number; birthYear: number}
  | {ok: false; error: string; errorCode: 'ERR_AGE_REQUIRED' | 'ERR_INVALID_AGE'} {
  const now = new Date();
  const nowYear = now.getUTCFullYear();
  const nowMonth = now.getUTCMonth() + 1;
  const nowDay = now.getUTCDate();
  const candidateAges: number[] = [];
  let resolvedBirthYear: number | null = null;
  let sawAnyAgeInput = false;

  const rawBirthDate = body.birthDate ?? body.dateOfBirth ?? body.dob;
  if (rawBirthDate !== undefined && rawBirthDate !== null && String(rawBirthDate).trim() !== '') {
    sawAnyAgeInput = true;
    const rawStr = String(rawBirthDate).trim();
    const match = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:$|T)/.exec(rawStr);
    let y: number;
    let m: number;
    let d: number;
    if (match) {
      y = Number(match[1]);
      m = Number(match[2]);
      d = Number(match[3]);
    } else {
      const parsed = new Date(rawStr);
      if (Number.isNaN(parsed.getTime())) {
        return {
          ok: false,
          error: 'تاريخ الميلاد غير صالح',
          errorCode: 'ERR_INVALID_AGE',
        };
      }
      y = parsed.getUTCFullYear();
      m = parsed.getUTCMonth() + 1;
      d = parsed.getUTCDate();
    }
    const checkDate = new Date(Date.UTC(y, m - 1, d));
    if (
      y < 1900 ||
      y > nowYear ||
      m < 1 ||
      m > 12 ||
      d < 1 ||
      d > 31 ||
      checkDate.getUTCFullYear() !== y ||
      checkDate.getUTCMonth() + 1 !== m ||
      checkDate.getUTCDate() !== d ||
      checkDate.getTime() > now.getTime()
    ) {
      return {
        ok: false,
        error: 'تاريخ الميلاد غير صالح',
        errorCode: 'ERR_INVALID_AGE',
      };
    }
    let exactAge = nowYear - y;
    if (nowMonth < m || (nowMonth === m && nowDay < d)) {
      exactAge -= 1;
    }
    if (exactAge < 4 || exactAge > 120) {
      return {
        ok: false,
        error: 'العمر المحسوب من تاريخ الميلاد غير مسموح به',
        errorCode: 'ERR_INVALID_AGE',
      };
    }
    candidateAges.push(exactAge);
    resolvedBirthYear = y;
  }

  if (body.birthYear !== undefined && body.birthYear !== null && String(body.birthYear).trim() !== '') {
    sawAnyAgeInput = true;
    const yr = Number(body.birthYear);
    if (!Number.isInteger(yr) || yr < 1900 || yr > nowYear) {
      return {
        ok: false,
        error: 'سنة الميلاد غير صالحة',
        errorCode: 'ERR_INVALID_AGE',
      };
    }
    const computedFromYear = nowYear - yr;
    if (computedFromYear < 4 || computedFromYear > 120) {
      return {
        ok: false,
        error: 'العمر المحسوب من سنة الميلاد غير مسموح به',
        errorCode: 'ERR_INVALID_AGE',
      };
    }
    candidateAges.push(computedFromYear);
    if (resolvedBirthYear === null || yr > resolvedBirthYear) {
      resolvedBirthYear = yr;
    }
  }

  if (body.age !== undefined && body.age !== null && String(body.age).trim() !== '') {
    sawAnyAgeInput = true;
    const rawAge = Number(body.age);
    if (!Number.isFinite(rawAge) || rawAge < 4 || rawAge > 120) {
      return {
        ok: false,
        error: 'العمر المدخل غير صالح',
        errorCode: 'ERR_INVALID_AGE',
      };
    }
    const floored = Math.floor(rawAge);
    candidateAges.push(floored);
    const derivedYr = nowYear - floored;
    if (resolvedBirthYear === null || derivedYr > resolvedBirthYear) {
      resolvedBirthYear = derivedYr;
    }
  }

  if (!sawAnyAgeInput || candidateAges.length === 0) {
    return {
      ok: false,
      error: 'يرجى إدخال العمر أو سنة الميلاد أو تاريخ الميلاد للتحقق من حماية القُصّر',
      errorCode: 'ERR_AGE_REQUIRED',
    };
  }

  // Always enforce the minimum (most protective) age if multiple age signals were sent
  const effectiveAge = Math.min(...candidateAges);
  return {
    ok: true,
    age: effectiveAge,
    birthYear: resolvedBirthYear ?? nowYear - effectiveAge,
  };
}

function isRowMinor(r: Record<string, unknown>): boolean {
  const birthYear =
    r.birth_year !== null && r.birth_year !== undefined && Number.isFinite(Number(r.birth_year))
      ? Number(r.birth_year)
      : null;
  const minorByBirthYear = birthYear !== null && new Date().getUTCFullYear() - birthYear < 18;
  return Boolean(r.is_minor) || r.account_type === 'child' || minorByBirthYear;
}

function sanitizeUser(row: DbUserRow | Record<string, unknown>) {
  const r = row as Record<string, unknown>;
  const id = String(r.id);
  const vip = resolveServerVerifiedVip(id);
  const minor = isRowMinor(r);
  return {
    id,
    username: String(r.username),
    displayName: String(r.display_name),
    email: String(r.email || ''),
    role: String(r.role || 'user'),
    accountType: minor ? 'child' : String(r.account_type || 'personal'),
    isPrivate: minor ? true : Boolean(r.is_private),
    countryCode: String(r.country_code || 'DZ'),
    countryName: String(r.country_name || ''),
    regionState: minor ? '' : String(r.region_state || ''),
    language: String(r.language || 'ar'),
    platforms: parsePlatformsJson(r.platforms_json),
    isMinor: minor,
    isVip: vip.isVip,
    isCelebrityVerified: Boolean(r.is_celebrity_verified),
    vipPlanCode: vip.planCode,
    vipExpiresAt: vip.expiresAt,
    avatarColor: String(r.avatar_color || '#EC4899'),
    avatarUrl: String(r.avatar_url || ''),
    coverUrl: String(r.cover_url || ''),
    bio: String(r.bio || ''),
    xp: Number(r.xp || 0),
    level: Number(r.level || 1),
    dailyStreak: Number(r.daily_streak || 0),
    socialLinks: safeParseJson<Record<string, string>>(r.social_links_json, {}),
    profileTheme: safeParseJson<Record<string, unknown>>(r.profile_theme_json, {}),
    featuredAchievements: safeParseJson<string[]>(r.featured_achievements_json, []),
    allowDmFrom: minor
      ? String(r.allow_dm_from) === 'nobody'
        ? 'nobody'
        : 'friends'
      : String(r.allow_dm_from || 'friends'),
    allowFriendRequestsFrom: minor
      ? 'nobody'
      : String(r.allow_friend_requests_from || 'everyone'),
    allowCommentsFrom: String(r.allow_comments_from || 'everyone'),
    allowReposts: r.allow_reposts === undefined ? true : Boolean(r.allow_reposts),
    parentConsentVerified: Boolean(r.parent_consent_verified),
    createdAt: String(r.created_at || ''),
  };
}

function sanitizeUrl(url: string): string {
  const trimmed = url.trim();
  if (!trimmed) return '';
  if (
    trimmed.startsWith('/src/assets/') ||
    trimmed.startsWith('/assets/') ||
    trimmed.startsWith('/uploads/')
  ) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return parsed.toString();
  } catch {
    return '';
  }
  return '';
}

const VALID_ASSET_PURPOSES = new Set(['general', 'avatar', 'story', 'post', 'video', 'cover']);
const ALLOWED_AVATAR_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp']);

function normalizeAssetPurpose(raw: unknown): string {
  const val = String(raw || '').trim().toLowerCase();
  return VALID_ASSET_PURPOSES.has(val) ? val : 'general';
}

function safeCleanupUnusedAvatar(oldUrl: string, ownerUserId: string): void {
  const cleanUrl = String(oldUrl || '').trim();
  if (!cleanUrl || !cleanUrl.startsWith('/uploads/')) return;
  const filename = path.basename(cleanUrl);
  const resolved = resolveUploadsFilePath(filename);
  if (!resolved) return;

  const isUsedInUsers = Boolean(
    db.prepare('SELECT 1 FROM users WHERE avatar_url = ? OR cover_url = ? LIMIT 1').get(cleanUrl, cleanUrl)
  );
  if (isUsedInUsers) return;

  const isUsedInPosts = Boolean(
    db.prepare('SELECT 1 FROM community_posts WHERE media_url = ? LIMIT 1').get(cleanUrl)
  );
  if (isUsedInPosts) return;

  const isUsedInVideos = Boolean(
    db.prepare('SELECT 1 FROM short_videos WHERE video_url = ? OR cover_url = ? LIMIT 1').get(cleanUrl, cleanUrl)
  );
  if (isUsedInVideos) return;

  const isUsedInStories = Boolean(
    db.prepare('SELECT 1 FROM stories WHERE media_url = ? LIMIT 1').get(cleanUrl)
  );
  if (isUsedInStories) return;

  const isUsedInNews = Boolean(
    db.prepare('SELECT 1 FROM news_articles WHERE image_url = ? LIMIT 1').get(cleanUrl)
  );
  if (isUsedInNews) return;

  const isUsedInGames = Boolean(
    db.prepare('SELECT 1 FROM games WHERE cover_image = ? LIMIT 1').get(cleanUrl)
  );
  if (isUsedInGames) return;

  const isUsedInStores = Boolean(
    db.prepare('SELECT 1 FROM business_stores WHERE logo_url = ? LIMIT 1').get(cleanUrl)
  );
  if (isUsedInStores) return;

  const isUsedInProducts = Boolean(
    db.prepare('SELECT 1 FROM store_products WHERE image_url = ? LIMIT 1').get(cleanUrl)
  );
  if (isUsedInProducts) return;

  const isUsedInScreenshots = Boolean(
    db.prepare('SELECT 1 FROM game_screenshots WHERE image_url = ? LIMIT 1').get(cleanUrl)
  );
  if (isUsedInScreenshots) return;

  const isUsedInDrafts = Boolean(
    db.prepare('SELECT 1 FROM video_drafts WHERE server_media_url = ? LIMIT 1').get(cleanUrl)
  );
  if (isUsedInDrafts) return;

  const otherAssetOwner = Boolean(
    db.prepare('SELECT 1 FROM media_assets WHERE url = ? AND owner_id != ? LIMIT 1').get(cleanUrl, ownerUserId)
  );
  if (otherAssetOwner) return;

  const nonAvatarAsset = Boolean(
    db
      .prepare("SELECT 1 FROM media_assets WHERE url = ? AND owner_id = ? AND asset_purpose NOT IN ('avatar', 'general') LIMIT 1")
      .get(cleanUrl, ownerUserId)
  );
  if (nonAvatarAsset) return;

  db.prepare('DELETE FROM media_assets WHERE url = ? AND owner_id = ?').run(cleanUrl, ownerUserId);
  void deleteUploadedMedia(filename).catch((error) => {
    console.error('[FICG] Failed to clean up unused avatar media:', error instanceof Error ? error.message : 'unknown error');
  });
}

function getBlockedUserIds(userId: string | undefined): Set<string> {
  if (!userId) return new Set();
  const rows = db
    .prepare(
      `SELECT blocked_id as peer_id FROM user_blocks WHERE blocker_id = ?
       UNION
       SELECT blocker_id as peer_id FROM user_blocks WHERE blocked_id = ?`
    )
    .all(userId, userId) as Array<{peer_id: string}>;
  return new Set(rows.map((r) => String(r.peer_id)));
}

function isUserAcceptedFriend(userA: string, userB: string): boolean {
  if (!userA || !userB) return false;
  if (userA === userB) return true;
  return Boolean(
    db
      .prepare(
        "SELECT 1 FROM friendships WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))"
      )
      .get(userA, userB, userB, userA)
  );
}

function isUserFollower(followerId: string, ownerId: string): boolean {
  if (!followerId || !ownerId) return false;
  if (followerId === ownerId) return true;
  return Boolean(
    db
      .prepare('SELECT 1 FROM user_follows WHERE follower_id = ? AND following_id = ?')
      .get(followerId, ownerId)
  );
}

function canViewUserContent(viewerId: string | undefined, ownerId: string): boolean {
  if (viewerId && viewerId === ownerId) return true;
  if (getBlockedUserIds(viewerId).has(ownerId)) return false;
  if (viewerId) {
    const excluded = db
      .prepare('SELECT 1 FROM content_exclusions WHERE owner_id = ? AND hidden_from_user_id = ?')
      .get(ownerId, viewerId);
    if (excluded) return false;
  }
  const owner = db
    .prepare('SELECT is_private, is_minor, account_type, birth_year FROM users WHERE id = ?')
    .get(ownerId) as Record<string, unknown> | undefined;
  if (!owner) return false;
  if (Number(owner.is_private || 0) === 1 || isRowMinor(owner)) {
    if (!viewerId) return false;
    if (isUserFollower(viewerId, ownerId)) return true;
    return isUserAcceptedFriend(viewerId, ownerId);
  }
  return true;
}

function canCommentOnAuthorContent(
  viewerId: string,
  authorId: string,
  itemAllowComments: number
): {ok: true} | {ok: false; status: number; error: string} {
  if (!canViewUserContent(viewerId, authorId)) {
    return {ok: false, status: 403, error: 'غير مصرح لك بالتعليق على هذا المحتوى'};
  }
  if (viewerId === authorId) return {ok: true};
  if (itemAllowComments === 0) {
    return {ok: false, status: 403, error: 'التعليقات معطلة على هذا المحتوى'};
  }
  const author = db
    .prepare('SELECT allow_comments_from, is_minor, account_type, birth_year FROM users WHERE id = ?')
    .get(authorId) as Record<string, unknown> | undefined;
  if (!author) {
    return {ok: false, status: 404, error: 'صاحب المحتوى غير موجود'};
  }
  const setting = String(author.allow_comments_from || 'everyone');
  if (setting === 'nobody') {
    return {ok: false, status: 403, error: 'قام صاحب الحساب بإغلاق التعليقات'};
  }
  if (setting === 'friends' && !isUserAcceptedFriend(viewerId, authorId)) {
    return {ok: false, status: 403, error: 'التعليقات مقتصرة على الأصدقاء فقط'};
  }
  if (setting === 'followers' && !isUserFollower(viewerId, authorId) && !isUserAcceptedFriend(viewerId, authorId)) {
    return {ok: false, status: 403, error: 'التعليقات مقتصرة على المتابعين والأصدقاء فقط'};
  }
  return {ok: true};
}

function isCreatorSpecialFollower(creatorId: string, supporterId: string): boolean {
  if (!creatorId || !supporterId || creatorId === supporterId) return false;
  const row = db
    .prepare(
      'SELECT is_special_follower, total_score FROM creator_support_scores WHERE creator_id = ? AND supporter_id = ?'
    )
    .get(creatorId, supporterId) as {is_special_follower: number; total_score: number} | undefined;
  return Boolean(row && (row.is_special_follower === 1 || row.total_score >= 5));
}

function getFollowedGamesSet(userId: string | undefined): Set<string> {
  if (!userId) return new Set();
  const rows = db
    .prepare('SELECT game_id FROM game_follows WHERE user_id = ?')
    .all(userId) as Array<{game_id: string}>;
  return new Set(rows.map((r) => String(r.game_id)));
}

function mapGameRow(g: Record<string, unknown>, followedGames?: Set<string>) {
  const id = String(g.id);
  return {
    id,
    slug: String(g.slug),
    name: String(g.name),
    genre: String(g.genre),
    category: String(g.category || 'Action'),
    description: String(g.description || ''),
    developer: String(g.developer || ''),
    latestUpdateNote: String(g.latest_update_note || ''),
    followersCount: Number(g.followers_count || 0),
    isFollowing: followedGames ? followedGames.has(id) : false,
    coverImage: String(g.cover_image),
    isPopular: Boolean(g.is_popular),
    sortOrder: Number(g.sort_order || 0),
  };
}

function mapNewsRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    gameId: String(row.game_id),
    title: String(row.title),
    summary: String(row.summary),
    category: String(row.category),
    credibility: String(row.credibility),
    imageUrl: String(row.image_url),
    source: String(row.source),
    publishedAt: String(row.published_at),
    updatedAt: String(row.updated_at),
    isTrending: Boolean(row.is_trending),
    keyFacts: JSON.parse(String(row.key_facts_json || '[]')) as string[],
    fullContent: JSON.parse(String(row.full_content_json || '[]')) as string[],
  };
}

function mapCodeRow(row: Record<string, unknown>) {
  return {
    id: String(row.id),
    gameId: String(row.game_id),
    title: String(row.title),
    effect: String(row.effect),
    category: String(row.category),
    status: String(row.status),
    ps5: JSON.parse(String(row.ps5_json || '[]')) as string[],
    xbox: JSON.parse(String(row.xbox_json || '[]')) as string[],
    pcCode: String(row.pc_code),
    mobileCode: String(row.mobile_code),
    note: row.note ? String(row.note) : null,
    updatedAt: String(row.updated_at),
  };
}

function mapPostRow(r: Record<string, unknown>, likedSet?: Set<string>) {
  const id = String(r.id);
  const authorId = String(r.author_id);
  const isChild = Boolean(r.is_minor) || r.account_type === 'child';
  const allowCommentsBool = r.allow_comments === undefined ? true : Boolean(r.allow_comments);
  const pinnedBool = Boolean(r.is_pinned);
  return {
    id,
    authorId,
    authorUsername: String(r.username),
    authorDisplayName: String(r.display_name),
    authorAvatarColor: String(r.avatar_color),
    authorAvatarUrl: String(r.avatar_url || ''),
    authorAccountType: String(r.account_type || (isChild ? 'child' : 'personal')),
    authorIsVip: Boolean(r.is_vip),
    authorIsCelebrityVerified: Boolean(r.is_celebrity_verified),
    authorIsCreator: Boolean(r.author_is_creator),
    authorLevel: Number(r.level || 1),
    authorPlatforms: parsePlatformsJson(r.platforms_json),
    gameId: String(r.game_id),
    gameName: String(r.game_name || r.game_id),
    countryCode: String(r.country_code),
    countryName: String(r.country_name || ''),
    regionState: isChild ? '' : String(r.region_state || ''),
    content: String(r.content),
    mediaUrl: String(r.media_url || ''),
    mediaType: String(r.media_type || 'none'),
    isTrending: Boolean(r.is_trending),
    isPinned: pinnedBool,
    pinned: pinnedBool,
    isSpoiler: Boolean(r.is_spoiler),
    allowComments: allowCommentsBool,
    commentsEnabled: allowCommentsBool,
    allowRepost: r.allow_repost === undefined ? true : Boolean(r.allow_repost),
    hashtags: safeParseJson<string[]>(r.hashtags_json, []),
    likesCount: Number(r.likes_count),
    commentsCount: Number(r.comments_count),
    repostsCount: Number(r.reposts_count || 0),
    likedByMe: likedSet ? likedSet.has(id) : false,
    createdAt: String(r.created_at),
  };
}

function mapVideoRow(r: Record<string, unknown>, likedSet?: Set<string>) {
  const id = String(r.id);
  const isChild = Boolean(r.is_minor) || r.account_type === 'child';
  const allowCommentsBool = r.allow_comments === undefined ? true : Boolean(r.allow_comments);
  const pinnedBool = Boolean(r.is_pinned);
  return {
    id,
    authorId: String(r.author_id),
    authorUsername: String(r.username),
    authorDisplayName: String(r.display_name),
    authorAvatarColor: String(r.avatar_color),
    authorAvatarUrl: String(r.avatar_url || ''),
    authorAccountType: String(isChild ? 'child' : r.account_type || 'personal'),
    authorIsVip: Boolean(r.is_vip),
    authorIsCelebrityVerified: Boolean(r.is_celebrity_verified),
    authorIsCreator: Boolean(r.author_is_creator),
    authorLevel: Number(r.level || 1),
    authorPlatforms: parsePlatformsJson(r.platforms_json),
    gameId: String(r.game_id),
    gameName: String(r.game_name || r.game_id),
    countryCode: String(r.country_code),
    title: String(r.title),
    caption: String(r.caption || ''),
    category: String(r.category || 'Gameplay'),
    videoUrl: String(r.video_url),
    coverUrl: String(r.cover_url || ''),
    soundId: String(r.sound_id || ''),
    storageProvider: String(r.storage_provider || 'local'),
    fileSizeBytes: Number(r.file_size_bytes || 0),
    mimeType: String(r.mime_type || 'video/mp4'),
    viewsCount: Number(r.views_count || 0),
    repostsCount: Number(r.reposts_count || 0),
    isPinned: pinnedBool,
    pinned: pinnedBool,
    isSpoiler: Boolean(r.is_spoiler),
    allowComments: allowCommentsBool,
    commentsEnabled: allowCommentsBool,
    allowRepost: r.allow_repost === undefined ? true : Boolean(r.allow_repost),
    likesCount: Number(r.likes_count),
    commentsCount: Number(r.comments_count),
    likedByMe: likedSet ? likedSet.has(id) : false,
    isTrending: Boolean(r.is_trending),
    createdAt: String(r.created_at),
  };
}

function bumpManifest(label?: string) {
  const current = db
    .prepare('SELECT release_version FROM sync_manifest WHERE id = 1')
    .get() as {release_version: number} | undefined;
  const nextVersion = (current?.release_version || 1) + 1;
  const now = new Date().toISOString();
  db.prepare(
    'UPDATE sync_manifest SET release_version = ?, release_label = ?, last_weekly_published_at = ? WHERE id = 1'
  ).run(
    nextVersion,
    label || `التحديث الأسبوعي #${nextVersion}`,
    now
  );
  return {
    releaseVersion: nextVersion,
    releaseLabel: label || `التحديث الأسبوعي #${nextVersion}`,
    lastWeeklyPublishedAt: now,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);

  // CSRF guard for mutating API routes
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (!checkOriginOrCustomHeader(req)) {
        res.status(403).json({error: 'Forbidden origin'});
        return;
      }
    }
    next();
  });

  // Raw binary media upload route (mounted BEFORE express.json for streaming progress uploads up to 25 MB)
  app.post(
    '/api/media/upload-binary',
    express.raw({type: () => true, limit: '26mb'}),
    async (req, res) => {
      const session = extractUserSession(req);
      if (!session) {
        res.status(401).json({error: 'يجب تسجيل الدخول لرفع الوسائط', errorCode: 'ERR_INVALID_LOGIN'});
        return;
      }
      const rawMime = String(req.get('X-Media-Mime') || req.get('Content-Type') || '');
      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      try {
        const result = await saveUploadedMedia(bodyBuf, rawMime);
        const owner = db.prepare('SELECT is_private FROM users WHERE id = ?').get(session.userId) as
          | {is_private: number}
          | undefined;
        const requestedVis = String(req.get('X-Media-Visibility') || '');
        const assetPurpose = normalizeAssetPurpose(req.get('X-Asset-Purpose'));
        const visibility =
          owner?.is_private === 1
            ? 'followers'
            : ['public', 'followers', 'friends', 'private'].includes(requestedVis)
              ? requestedVis
              : 'public';
        db.prepare(
          `INSERT INTO media_assets (id, owner_id, url, media_type, visibility, storage_provider, mime_type, file_size_bytes, asset_purpose, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(
          `med-${crypto.randomUUID()}`,
          session.userId,
          result.url,
          result.mediaType,
          visibility,
          result.storageProvider,
          result.mimeType,
          result.fileSizeBytes,
          assetPurpose,
          new Date().toISOString()
        );
        res.status(201).json(result);
      } catch (err) {
        const code = err instanceof Error ? err.message : 'UPLOAD_FAILED';
        const message =
          code === 'EMPTY_MEDIA_FILE'
            ? 'الملف فارغ ولم يتم استلام أي بيانات'
            : code === 'VIDEO_TOO_LARGE'
              ? 'حجم الفيديو يتجاوز الحد الأقصى المسموح به (25 ميجابايت)'
              : code === 'IMAGE_TOO_LARGE'
                ? 'حجم الصورة يتجاوز الحد الأقصى المسموح به (8 ميجابايت)'
                : code === 'INVALID_MEDIA_SIGNATURE'
                  ? 'محتوى الملف لا يطابق الصيغة المصرح بها'
                  : 'صيغة الملف غير مدعومة (MP4, WebM, JPG, PNG, WebP فقط)';
        res.status(400).json({error: message, errorCode: code});
      }
    }
  );

  // Raw binary profile avatar upload route (mounted BEFORE express.json)
  app.post(
    '/api/profile/avatar-binary',
    express.raw({type: () => true, limit: '9mb'}),
    async (req, res) => {
      const session = extractUserSession(req);
      if (!session) {
        res.status(401).json({error: 'يجب تسجيل الدخول لتحديث الصورة الشخصية', errorCode: 'ERR_INVALID_LOGIN'});
        return;
      }
      const rawMime = String(req.get('X-Media-Mime') || req.get('Content-Type') || '')
        .split(';')[0]
        .trim()
        .toLowerCase();
      if (!ALLOWED_AVATAR_MIMES.has(rawMime)) {
        res.status(400).json({
          error: 'صيغة الصورة الشخصية غير مدعومة (JPG, PNG, WebP فقط)',
          errorCode: 'UNSUPPORTED_AVATAR_TYPE',
        });
        return;
      }
      const bodyBuf = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      try {
        const result = await saveUploadedMedia(bodyBuf, rawMime);
        const existing = db
          .prepare('SELECT id, avatar_url, is_private FROM users WHERE id = ?')
          .get(session.userId) as {id: string; avatar_url: string; is_private: number} | undefined;
        if (!existing) {
          res.status(404).json({error: 'الحساب غير موجود', errorCode: 'ERR_USER_NOT_FOUND'});
          return;
        }
        const oldAvatarUrl = String(existing.avatar_url || '');
        const visibility = existing.is_private === 1 ? 'followers' : 'public';
        db.prepare(
          `INSERT INTO media_assets (id, owner_id, url, media_type, visibility, storage_provider, mime_type, file_size_bytes, asset_purpose, created_at)
           VALUES (?, ?, ?, 'image', ?, ?, ?, ?, 'avatar', ?)`
        ).run(
          `med-${crypto.randomUUID()}`,
          session.userId,
          result.url,
          visibility,
          result.storageProvider,
          result.mimeType,
          result.fileSizeBytes,
          new Date().toISOString()
        );
        db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(result.url, session.userId);
        if (oldAvatarUrl && oldAvatarUrl !== result.url) {
          safeCleanupUnusedAvatar(oldAvatarUrl, session.userId);
        }
        const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as unknown as DbUserRow;
        res.json({ok: true, avatarUrl: result.url, user: sanitizeUser(updated)});
      } catch (err) {
        const code = err instanceof Error ? err.message : 'UPLOAD_FAILED';
        const message =
          code === 'EMPTY_MEDIA_FILE'
            ? 'الملف فارغ ولم يتم استلام أي بيانات'
            : code === 'IMAGE_TOO_LARGE'
              ? 'حجم الصورة يتجاوز الحد الأقصى المسموح به (8 ميجابايت)'
              : code === 'INVALID_MEDIA_SIGNATURE'
                ? 'محتوى الملف لا يطابق صيغة صورة صالحة'
                : 'صيغة الصورة الشخصية غير مدعومة (JPG, PNG, WebP فقط)';
        res.status(400).json({error: message, errorCode: code});
      }
    }
  );

  app.use(express.json({limit: '22mb'}));

  // Guarded static serving for user-uploaded images & videos (enforces blocks, private/child accounts & media visibility)
  app.use('/uploads', (req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    const filename = path.basename(req.path || '');
    if (!filename || !resolveUploadsFilePath(filename)) {
      res.status(400).json({error: 'Invalid media path'});
      return;
    }
    const mediaPath = `/uploads/${filename}`;
    const session = extractUserSession(req);
    const draftRef = db
      .prepare('SELECT user_id FROM video_drafts WHERE server_media_url = ? LIMIT 1')
      .get(mediaPath) as {user_id: string} | undefined;
    if (draftRef) {
      const isPublishedMedia = Boolean(
        db.prepare('SELECT 1 FROM short_videos WHERE video_url = ? OR cover_url = ? LIMIT 1').get(mediaPath, mediaPath) ||
          db.prepare('SELECT 1 FROM community_posts WHERE media_url = ? LIMIT 1').get(mediaPath) ||
          db.prepare('SELECT 1 FROM stories WHERE media_url = ? LIMIT 1').get(mediaPath) ||
          db.prepare('SELECT 1 FROM game_screenshots WHERE image_url = ? LIMIT 1').get(mediaPath) ||
          db.prepare('SELECT 1 FROM users WHERE avatar_url = ? OR cover_url = ? LIMIT 1').get(mediaPath, mediaPath)
      );
      if (!isPublishedMedia) {
        if (session?.userId !== draftRef.user_id) {
          res.status(403).json({error: 'هذا الملف مرتبط بمسودة خاصة بصاحب الحساب فقط'});
          return;
        }
        next();
        return;
      }
    }
    const asset = db
      .prepare('SELECT owner_id, visibility FROM media_assets WHERE url = ?')
      .get(mediaPath) as {owner_id: string; visibility: string} | undefined;
    if (asset) {
      const ownerId = asset.owner_id;
      if (session?.userId !== ownerId) {
        if (getBlockedUserIds(session?.userId).has(ownerId)) {
          res.status(403).json({error: 'هذا الملف محمي وفق إعدادات الخصوصية والحظر'});
          return;
        }
        if (
          session?.userId &&
          db
            .prepare('SELECT 1 FROM content_exclusions WHERE owner_id = ? AND hidden_from_user_id = ?')
            .get(ownerId, session.userId)
        ) {
          res.status(403).json({error: 'هذا الملف محمي وفق إعدادات خصوصية الحساب'});
          return;
        }
        if (asset.visibility === 'private') {
          res.status(403).json({error: 'هذا الملف خاص بصاحب الحساب فقط'});
          return;
        }
        if (asset.visibility === 'friends') {
          if (!session?.userId || !isUserAcceptedFriend(session.userId, ownerId)) {
            res.status(403).json({error: 'هذا الملف مخصص للأصدقاء فقط'});
            return;
          }
        }
        const owner = db
          .prepare('SELECT is_private, is_minor, account_type, birth_year FROM users WHERE id = ?')
          .get(ownerId) as Record<string, unknown> | undefined;
        if (
          asset.visibility !== 'public' ||
          !owner ||
          Number(owner.is_private || 0) === 1 ||
          isRowMinor(owner)
        ) {
          if (!canViewUserContent(session?.userId, ownerId)) {
            res.status(403).json({error: 'هذا الملف محمي وفق إعدادات خصوصية الحساب'});
            return;
          }
        }
      }
      next();
      return;
    }

    // Default-deny for unindexed files unless safely tied to an active public reference
    const refOwner =
      (
        db
          .prepare('SELECT id as owner_id FROM users WHERE avatar_url = ? OR cover_url = ? LIMIT 1')
          .get(mediaPath, mediaPath) as {owner_id: string} | undefined
      ) ||
      (
        db
          .prepare('SELECT author_id as owner_id FROM community_posts WHERE media_url = ? LIMIT 1')
          .get(mediaPath) as {owner_id: string} | undefined
      ) ||
      (
        db
          .prepare('SELECT author_id as owner_id FROM short_videos WHERE video_url = ? OR cover_url = ? LIMIT 1')
          .get(mediaPath, mediaPath) as {owner_id: string} | undefined
      ) ||
      (
        db
          .prepare('SELECT author_id as owner_id FROM stories WHERE media_url = ? LIMIT 1')
          .get(mediaPath) as {owner_id: string} | undefined
      ) ||
      (
        db
          .prepare('SELECT author_id as owner_id FROM game_screenshots WHERE image_url = ? LIMIT 1')
          .get(mediaPath) as {owner_id: string} | undefined
      );

    if (refOwner) {
      if (!canViewUserContent(session?.userId, refOwner.owner_id)) {
        res.status(403).json({error: 'هذا الملف محمي وفق إعدادات خصوصية الحساب'});
        return;
      }
      next();
      return;
    }

    const isPublicCatalogAsset = Boolean(
      db.prepare('SELECT 1 FROM business_stores WHERE logo_url = ? LIMIT 1').get(mediaPath) ||
        db.prepare('SELECT 1 FROM store_products WHERE image_url = ? LIMIT 1').get(mediaPath) ||
        db.prepare('SELECT 1 FROM news_articles WHERE image_url = ? LIMIT 1').get(mediaPath) ||
        db.prepare('SELECT 1 FROM games WHERE cover_image = ? LIMIT 1').get(mediaPath)
    );
    if (!isPublicCatalogAsset) {
      res.status(403).json({error: 'هذا الملف غير متاح للوصول المباشر'});
      return;
    }
    next();
  });
  app.use('/uploads', async (req, res, next) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    next();
    return;
  }
  const filename = path.basename(req.path || '');
  if (!filename || !resolveUploadsFilePath(filename)) {
    next();
    return;
  }
  try {
    const remoteMedia = await getUploadedMedia(filename);
    if (!remoteMedia) {
      next();
      return;
    }
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', remoteMedia.mimeType);
    res.setHeader('Cache-Control', 'private, max-age=3600');
    if (req.method === 'HEAD') {
      res.status(200).end();
      return;
    }
    res.status(200).send(remoteMedia.buffer);
  } catch (error) {
    console.error('[media-storage] Neon download failed:', error instanceof Error ? error.message : 'unknown');
    res.status(503).json({error: 'تعذر تحميل الملف حاليا'});
  }
});
app.use('/uploads', express.static(uploadsDir, {index: false, maxAge: '1d'}));

  function resolveApkPath(): string | null {
    const candidates = [
      path.join(releasesDir, 'FICG-app.apk'),
      path.resolve(process.cwd(), 'public', 'downloads', 'FICG-app.apk'),
      path.resolve(process.cwd(), 'dist', 'downloads', 'FICG-app.apk'),
    ];
    for (const candidate of candidates) {
      if (fs.existsSync(candidate) && fs.statSync(candidate).size > 100000) {
        return candidate;
      }
    }
    return null;
  }

  // APK Download & Status Routes (real compiled APK only)
  app.get('/api/android/status', (_req, res) => {
    const apkPath = resolveApkPath();
    const sizeBytes = apkPath ? fs.statSync(apkPath).size : 0;
    res.json({
      apkAvailable: Boolean(apkPath),
      sizeBytes,
      downloadUrl: apkPath ? '/downloads/FICG-app.apk' : null,
      packageId: 'com.faceintel.ficg',
      versionName: '2.2.0',
    });
  });

  app.get('/downloads/FICG-app.apk', (_req, res) => {
    const apkPath = resolveApkPath();
    if (!apkPath) {
      res.status(404).json({error: 'APK not compiled yet'});
      return;
    }
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Disposition', 'attachment; filename="FICG-app.apk"');
    res.sendFile(apkPath);
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      app: 'Face Intel Community Gaming (FICG)',
      storage: getMediaStorageInfo().provider,
    });
  });

  app.get('/api/media/config', (_req, res) => {
    res.json(getMediaStorageInfo());
  });

  // Countries metadata
  app.get('/api/countries', (_req, res) => {
    res.json({countries: COUNTRIES});
  });

  // Auth Routes
  app.post('/api/auth/register', (req, res) => {
    const clientIp = getClientIp(req);
    const regRl = consumeRateLimit('auth_register_ip', clientIp, 10, 15 * 60_000);
    if (!regRl.allowed) {
      res.setHeader('Retry-After', String(regRl.retryAfterSec));
      res.status(429).json({
        error: 'تم تجاوز الحد المسموح لمحاولات إنشاء الحساب، يرجى المحاولة لاحقاً',
        errorCode: 'ERR_RATE_LIMITED',
      });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const ageCheck = resolveRegistrationAge(body);
    if (ageCheck.ok === false) {
      res.status(400).json({
        error: ageCheck.error,
        errorCode: ageCheck.errorCode,
      });
      return;
    }

    const username = String(body.username || '').trim();
    const displayName = String(body.displayName || username).trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const countryCode = String(body.countryCode || 'DZ').toUpperCase();
    const language = VALID_LANGUAGES.has(String(body.language))
      ? String(body.language)
      : 'ar';
    const rawAccountType = String(body.accountType || '');
    const isComputedMinor = ageCheck.age < 18;
    // Server age authority: minors (< 18) can NEVER override protection by passing isMinor=false or accountType='personal'|'business'
    const isMinorFlag = isComputedMinor || Boolean(body.isMinor) || rawAccountType === 'child';
    const accountType = isMinorFlag
      ? 'child'
      : rawAccountType === 'business'
        ? 'business'
        : 'personal';
    const parentGuardianEmail = String(body.parentGuardianEmail || '').trim().toLowerCase().slice(0, 120);
    const parentConsentVerified = Boolean(body.parentConsentVerified);
    // Child accounts strictly enforce maximum privacy regardless of client payload
    const regionState = isMinorFlag ? '' : String(body.regionState || '').trim().slice(0, 60);
    const isPrivate = isMinorFlag ? 1 : body.isPrivate ? 1 : 0;
    const allowDmFrom = body.allowDmFrom === 'nobody' ? 'nobody' : 'friends';
    const allowFriendRequestsFrom = isMinorFlag
      ? 'nobody'
      : body.allowFriendRequestsFrom === 'nobody'
        ? 'nobody'
        : 'everyone';

    const rawPlatforms = Array.isArray(body.platforms) ? body.platforms : ['Mobile'];
    const platforms = rawPlatforms
      .map((p) => String(p))
      .filter((p) => VALID_PLATFORMS.has(p));

    if (username.length < 3 || username.length > 24 || !/^[a-zA-Z0-9_\-.]+$/.test(username)) {
      res.status(400).json({
        error: 'اسم المستخدم يجب أن يكون بين 3 و24 حرفاً بالإنجليزية والأرقام فقط',
        errorCode: 'ERR_USERNAME_INVALID',
      });
      return;
    }
    if (!email.includes('@') || email.length < 5 || email.length > 120) {
      res.status(400).json({
        error: 'البريد الإلكتروني غير صالح',
        errorCode: 'ERR_EMAIL_INVALID',
      });
      return;
    }
    if (password.length < 6 || password.length > 100) {
      res.status(400).json({
        error: 'كلمة المرور يجب أن تكون 6 أحرف على الأقل',
        errorCode: 'ERR_PASSWORD_SHORT',
      });
      return;
    }
    if (accountType === 'child' && parentGuardianEmail && !parentGuardianEmail.includes('@')) {
      res.status(400).json({
        error: 'بريد ولي الأمر غير صالح',
        errorCode: 'ERR_EMAIL_INVALID',
      });
      return;
    }

    const country = COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0];
    const finalPlatforms = platforms.length > 0 ? platforms : ['Mobile'];

    const existing = db
      .prepare('SELECT id FROM users WHERE lower(email) = ? OR lower(username) = ?')
      .get(email, username.toLowerCase());
    if (existing) {
      res.status(409).json({
        error: 'البريد الإلكتروني أو اسم المستخدم مسجل مسبقاً',
        errorCode: 'ERR_ACCOUNT_EXISTS',
      });
      return;
    }

    const id = `user-${crypto.randomUUID()}`;
    const passwordHash = hashSecret(password);
    const avatarColor = AVATAR_COLORS[Math.floor(Math.random() * AVATAR_COLORS.length)];
    const now = new Date().toISOString();
    const sid = `sess-${crypto.randomUUID()}`;

    try {
      db.prepare(
        `INSERT INTO users
          (id, username, display_name, email, password_hash, role, account_type, is_private, country_code, country_name, region_state, language, platforms_json, is_minor, birth_year, parent_guardian_email, parent_consent_verified, is_vip, avatar_color, bio, allow_dm_from, allow_friend_requests_from, token_version, created_at)
         VALUES (?, ?, ?, ?, ?, 'user', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, '', ?, ?, 1, ?)`
      ).run(
        id,
        username,
        displayName || username,
        email,
        passwordHash,
        accountType,
        isPrivate,
        country.code,
        country.nameAr,
        regionState,
        language,
        JSON.stringify(finalPlatforms),
        isMinorFlag ? 1 : 0,
        ageCheck.birthYear,
        parentGuardianEmail,
        parentConsentVerified ? 1 : 0,
        avatarColor,
        allowDmFrom,
        allowFriendRequestsFrom,
        now
      );

      if (accountType === 'business') {
        const storeName = String(body.storeName || `${displayName || username} Store`).trim().slice(0, 80);
        const storeDesc = String(body.storeDescription || 'متجر منتجات ألعاب رسمي داخل FICG').trim().slice(0, 300);
        db.prepare(
          `INSERT INTO business_stores (id, owner_id, store_name, logo_url, description, country_code, is_trusted_verified, rating_avg, ratings_count, created_at)
           VALUES (?, ?, ?, '', ?, ?, 0, 5.0, 0, ?)`
        ).run(`store-${crypto.randomUUID()}`, id, storeName, storeDesc, country.code, now);
      }

      db.prepare(
        'INSERT INTO user_sessions (id, user_id, device_label, ip_hint, is_revoked, created_at, last_seen_at) VALUES (?, ?, ?, ?, 0, ?, ?)'
      ).run(
        sid,
        id,
        String(req.get('User-Agent') || 'Web/Android').slice(0, 80),
        String(req.ip || '').slice(0, 45),
        now,
        now
      );

      const userRow = db
        .prepare('SELECT * FROM users WHERE id = ?')
        .get(id) as unknown as DbUserRow | undefined;

      if (!userRow) {
        res.status(500).json({
          error: 'تعذر التحقق من حفظ الحساب في قاعدة البيانات',
          errorCode: 'ERR_SERVER_SAVE_FAILED',
        });
        return;
      }

      const token = signToken({
        userId: userRow.id,
        role: userRow.role,
        exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
        sid,
        tv: 1,
      });
      setSessionCookie(res, 'ficg_session', token, 7 * 24 * 60 * 60);
      res.status(201).json({user: sanitizeUser(userRow), token});
    } catch {
      res.status(500).json({
        error: 'تعذر حفظ الحساب في قاعدة البيانات',
        errorCode: 'ERR_SERVER_SAVE_FAILED',
      });
    }
  });

  app.post('/api/auth/login', (req, res) => {
    const clientIp = getClientIp(req);
    const body = req.body as Record<string, unknown>;
    const identifier = String(body.identifier || body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    const totalRl = consumeRateLimit('auth_login_total_ip', clientIp, 40, 15 * 60_000);
    if (!totalRl.allowed) {
      res.setHeader('Retry-After', String(totalRl.retryAfterSec));
      res.status(429).json({
        error: 'تم إرسال طلبات دخول كثيرة جداً، يرجى الانتظار قليلاً',
        errorCode: 'ERR_RATE_LIMITED',
      });
      return;
    }

    const failIpRl = inspectRateLimit('auth_login_fail_ip', clientIp, 15, 15 * 60_000);
    if (!failIpRl.allowed) {
      res.setHeader('Retry-After', String(failIpRl.retryAfterSec));
      res.status(429).json({
        error: 'تم إيقاف محاولات الدخول مؤقتاً بسبب كثرة المحاولات الفاشلة',
        errorCode: 'ERR_RATE_LIMITED',
      });
      return;
    }

    const idFailKey = `${clientIp}:${identifier.slice(0, 80)}`;
    if (identifier) {
      const failIdRl = inspectRateLimit('auth_login_fail_id', idFailKey, 6, 15 * 60_000);
      if (!failIdRl.allowed) {
        res.setHeader('Retry-After', String(failIdRl.retryAfterSec));
        res.status(429).json({
          error: 'محاولات دخول فاشلة متكررة لهذا الحساب، يرجى الانتظار ثم المحاولة مجدداً',
          errorCode: 'ERR_RATE_LIMITED',
        });
        return;
      }
    }

    if (!identifier || !password) {
      res.status(400).json({
        error: 'يرجى إدخال البريد/اسم المستخدم وكلمة المرور',
        errorCode: 'ERR_MISSING_CREDENTIALS',
      });
      return;
    }

    const userRow = db
      .prepare('SELECT * FROM users WHERE lower(email) = ? OR lower(username) = ?')
      .get(identifier, identifier) as unknown as (DbUserRow & {token_version?: number}) | undefined;

    if (!userRow || !verifySecret(password, userRow.password_hash)) {
      recordRateHit('auth_login_fail_ip', clientIp, 15 * 60_000);
      if (identifier) {
        recordRateHit('auth_login_fail_id', idFailKey, 15 * 60_000);
      }
      res.status(401).json({
        error: 'بيانات الدخول غير صحيحة',
        errorCode: 'ERR_INVALID_LOGIN',
      });
      return;
    }

    clearRateLimit('auth_login_fail_id', idFailKey);

    const sid = `sess-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO user_sessions (id, user_id, device_label, ip_hint, is_revoked, created_at, last_seen_at) VALUES (?, ?, ?, ?, 0, ?, ?)'
    ).run(
      sid,
      userRow.id,
      String(req.get('User-Agent') || 'Web/Android').slice(0, 80),
      String(req.ip || '').slice(0, 45),
      now,
      now
    );

    const token = signToken({
      userId: userRow.id,
      role: userRow.role,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      sid,
      tv: Number(userRow.token_version || 1),
    });
    setSessionCookie(res, 'ficg_session', token, 7 * 24 * 60 * 60);
    res.json({user: sanitizeUser(userRow), token});
  });

  app.post('/api/auth/logout', (req, res) => {
    const session = extractUserSession(req);
    if (session?.sid) {
      db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE id = ? AND user_id = ?').run(
        session.sid,
        session.userId
      );
      revokeUserSockets(session.userId, {sid: session.sid});
    } else if (session?.userId) {
      revokeUserSockets(session.userId);
    }
    clearSessionCookie(res, 'ficg_session');
    res.json({ok: true});
  });

  app.get('/api/auth/me', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.json({user: null});
      return;
    }
    const row = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(session.userId) as unknown as DbUserRow | undefined;
    res.json({user: row ? sanitizeUser(row) : null});
  });

  app.patch('/api/profile', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({
        error: 'يجب تسجيل الدخول لتعديل الملف الشخصي',
        errorCode: 'ERR_INVALID_LOGIN',
      });
      return;
    }

    const body = req.body as Record<string, unknown>;
    const existing = db
      .prepare('SELECT * FROM users WHERE id = ?')
      .get(session.userId) as unknown as Record<string, unknown> | undefined;
    if (!existing) {
      res.status(404).json({
        error: 'الحساب غير موجود',
        errorCode: 'ERR_SERVER_SAVE_FAILED',
      });
      return;
    }

    const isChildLocked = isRowMinor(existing);
    const displayName = String(body.displayName || existing.display_name).trim().slice(0, 40);
    const countryCode = String(body.countryCode || existing.country_code).toUpperCase();
    const country = COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0];
    const regionState = isChildLocked
      ? ''
      : String(body.regionState !== undefined ? body.regionState : existing.region_state)
          .trim()
          .slice(0, 60);
    const language = VALID_LANGUAGES.has(String(body.language))
      ? String(body.language)
      : String(existing.language);
    const bio = String(body.bio !== undefined ? body.bio : existing.bio)
      .trim()
      .slice(0, 200);
    const allowDmFrom = body.allowDmFrom === 'nobody' ? 'nobody' : 'friends';
    const allowFriendRequestsFrom = isChildLocked
      ? 'nobody'
      : body.allowFriendRequestsFrom === 'nobody'
        ? 'nobody'
        : 'everyone';
    const isPrivate = isChildLocked
      ? 1
      : body.isPrivate !== undefined
        ? body.isPrivate
          ? 1
          : 0
        : Number(existing.is_private || 0);
    const avatarUrl =
      body.avatarUrl !== undefined
        ? sanitizeUrl(String(body.avatarUrl || ''))
        : String(existing.avatar_url || '');
    const coverUrl =
      body.coverUrl !== undefined
        ? sanitizeUrl(String(body.coverUrl || ''))
        : String(existing.cover_url || '');
    const allowCommentsFrom = ['everyone', 'followers', 'friends', 'nobody'].includes(
      String(body.allowCommentsFrom)
    )
      ? String(body.allowCommentsFrom)
      : String(existing.allow_comments_from || 'everyone');
    const allowReposts =
      body.allowReposts !== undefined
        ? body.allowReposts
          ? 1
          : 0
        : Number(existing.allow_reposts !== undefined ? existing.allow_reposts : 1);

    let socialLinksJson = String(existing.social_links_json || '{}');
    if (body.socialLinks && typeof body.socialLinks === 'object') {
      const cleanLinks: Record<string, string> = {};
      for (const k of ['tiktok', 'youtube', 'discord', 'instagram']) {
        const rawVal = String((body.socialLinks as Record<string, unknown>)[k] || '').trim().slice(0, 120);
        if (rawVal) cleanLinks[k] = rawVal;
      }
      socialLinksJson = JSON.stringify(cleanLinks);
    }

    let featuredAchievementsJson = String(existing.featured_achievements_json || '[]');
    if (Array.isArray(body.featuredAchievements)) {
      featuredAchievementsJson = JSON.stringify(
        body.featuredAchievements.slice(0, 6).map((x) => String(x).slice(0, 60))
      );
    }

    let platformsJson = String(existing.platforms_json || '["Mobile"]');
    if (Array.isArray(body.platforms)) {
      const valid = body.platforms.map(String).filter((p) => VALID_PLATFORMS.has(p));
      if (valid.length > 0) platformsJson = JSON.stringify(valid);
    }

    // Security rule: never allow client payloads to mutate is_vip, role, xp, level, or unlock child protection
    db.prepare(
      `UPDATE users
       SET display_name = ?, country_code = ?, country_name = ?, region_state = ?, language = ?, platforms_json = ?, bio = ?,
           is_private = ?, avatar_url = ?, cover_url = ?, social_links_json = ?, featured_achievements_json = ?,
           allow_dm_from = ?, allow_friend_requests_from = ?, allow_comments_from = ?, allow_reposts = ?
       WHERE id = ?`
    ).run(
      displayName || String(existing.username),
      country.code,
      country.nameAr,
      regionState,
      language,
      platformsJson,
      bio,
      isPrivate,
      avatarUrl,
      coverUrl,
      socialLinksJson,
      featuredAchievementsJson,
      allowDmFrom,
      allowFriendRequestsFrom,
      allowCommentsFrom,
      allowReposts,
      session.userId
    );

    const oldAvatarUrl = String(existing.avatar_url || '');
    if (body.avatarUrl !== undefined && oldAvatarUrl && oldAvatarUrl !== avatarUrl) {
      safeCleanupUnusedAvatar(oldAvatarUrl, session.userId);
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as unknown as DbUserRow;
    res.json({user: sanitizeUser(updated)});
  });

  // Dedicated Profile Avatar Upload (base64 JSON) & Reset Endpoints
  app.post('/api/profile/avatar', async (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({
        error: 'يجب تسجيل الدخول لتحديث الصورة الشخصية',
        errorCode: 'ERR_INVALID_LOGIN',
      });
      return;
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const rawMime = String(body.mimeType || '').split(';')[0].trim().toLowerCase();
    if (!ALLOWED_AVATAR_MIMES.has(rawMime)) {
      res.status(400).json({
        error: 'صيغة الصورة الشخصية غير مدعومة (JPG, PNG, WebP فقط)',
        errorCode: 'UNSUPPORTED_AVATAR_TYPE',
      });
      return;
    }

    const base64Data = String(body.base64 || '');
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');

    try {
      const result = await saveUploadedMedia(buffer, rawMime);
      const existing = db
        .prepare('SELECT id, avatar_url, is_private FROM users WHERE id = ?')
        .get(session.userId) as {id: string; avatar_url: string; is_private: number} | undefined;
      if (!existing) {
        res.status(404).json({error: 'الحساب غير موجود', errorCode: 'ERR_USER_NOT_FOUND'});
        return;
      }

      const oldAvatarUrl = String(existing.avatar_url || '');
      const visibility = existing.is_private === 1 ? 'followers' : 'public';
      db.prepare(
        `INSERT INTO media_assets (id, owner_id, url, media_type, visibility, storage_provider, mime_type, file_size_bytes, asset_purpose, created_at)
         VALUES (?, ?, ?, 'image', ?, ?, ?, ?, 'avatar', ?)`
      ).run(
        `med-${crypto.randomUUID()}`,
        session.userId,
        result.url,
        visibility,
        result.storageProvider,
        result.mimeType,
        result.fileSizeBytes,
        new Date().toISOString()
      );

      db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(result.url, session.userId);
      if (oldAvatarUrl && oldAvatarUrl !== result.url) {
        safeCleanupUnusedAvatar(oldAvatarUrl, session.userId);
      }

      const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as unknown as DbUserRow;
      res.json({ok: true, avatarUrl: result.url, user: sanitizeUser(updated)});
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UPLOAD_FAILED';
      const message =
        code === 'EMPTY_MEDIA_FILE'
          ? 'الملف فارغ ولم يتم استلام أي بيانات'
          : code === 'IMAGE_TOO_LARGE'
            ? 'حجم الصورة يتجاوز الحد الأقصى المسموح به (8 ميجابايت)'
            : code === 'INVALID_MEDIA_SIGNATURE'
              ? 'محتوى الملف لا يطابق صيغة صورة صالحة'
              : 'صيغة الصورة الشخصية غير مدعومة (JPG, PNG, WebP فقط)';
      res.status(400).json({error: message, errorCode: code});
    }
  });

  app.delete('/api/profile/avatar', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({
        error: 'يجب تسجيل الدخول لحذف الصورة الشخصية',
        errorCode: 'ERR_INVALID_LOGIN',
      });
      return;
    }

    const existing = db
      .prepare('SELECT id, avatar_url FROM users WHERE id = ?')
      .get(session.userId) as {id: string; avatar_url: string} | undefined;
    if (!existing) {
      res.status(404).json({error: 'الحساب غير موجود', errorCode: 'ERR_USER_NOT_FOUND'});
      return;
    }

    const oldAvatarUrl = String(existing.avatar_url || '');
    db.prepare("UPDATE users SET avatar_url = '' WHERE id = ?").run(session.userId);
    if (oldAvatarUrl) {
      safeCleanupUnusedAvatar(oldAvatarUrl, session.userId);
    }

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as unknown as DbUserRow;
    res.json({ok: true, user: sanitizeUser(updated)});
  });

  // VIP System (Strictly Server-Verified, Payment Gateway Preview Only)
  app.get('/api/vip/plans', (_req, res) => {
    res.json({
      plans: VIP_PLANS,
      paymentsActivated: false,
      noticeAr: 'بوابة الدفع الحقيقية قيد التجهيز. يتم التحقق من اشتراك VIP حصرياً عبر الخادم.',
      noticeEn:
        'Real payment processing is not activated yet. VIP status is verified strictly server-side.',
    });
  });

  app.get('/api/vip/status', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول للتحقق من حالة VIP', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const vip = resolveServerVerifiedVip(session.userId);
    const intents = db
      .prepare(
        `SELECT id, plan_code, amount_cents, currency, status, created_at
         FROM vip_payment_intents
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 5`
      )
      .all(session.userId) as Array<Record<string, unknown>>;

    res.json({
      isVip: vip.isVip,
      verified: true,
      planCode: vip.planCode,
      expiresAt: vip.expiresAt,
      paymentsActivated: false,
      recentIntents: intents.map((i) => ({
        id: String(i.id),
        planCode: String(i.plan_code),
        amountCents: Number(i.amount_cents),
        currency: String(i.currency),
        status: String(i.status),
        createdAt: String(i.created_at),
      })),
    });
  });

  app.post('/api/vip/intent', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول أولاً', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const planCode = String(body.planCode || 'vip_monthly');
    const plan = VIP_PLANS.find((p) => p.code === planCode);
    if (!plan) {
      res.status(400).json({error: 'الخطة المختارة غير صالحة'});
      return;
    }

    const intentId = `vintent-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO vip_payment_intents
        (id, user_id, plan_code, amount_cents, currency, status, provider, created_at)
       VALUES (?, ?, ?, ?, 'USD', 'awaiting_payment_gateway', 'future_gateway', ?)`
    ).run(intentId, session.userId, plan.code, plan.amountCents, now);

    // Intentionally does NOT activate VIP status until real payment verification is integrated
    const currentVip = resolveServerVerifiedVip(session.userId);
    res.status(202).json({
      ok: true,
      intentId,
      planCode: plan.code,
      status: 'awaiting_payment_gateway',
      paymentsActivated: false,
      isVip: currentVip.isVip,
      messageAr:
        'تم تسجيل طلب الاشتراك بنجاح. الدفع الحقيقي غير مفعّل بعد ولن يُمنح VIP إلا بعد التحقق من الخادم وبوابة الدفع.',
      messageEn:
        'Checkout intent recorded. Real payments are not active yet; VIP is only granted after server-side payment verification.',
    });
  });

  // Games Directory, Categories, Dedicated Section Details & Follow
  app.get('/api/games', (req, res) => {
    const session = extractUserSession(req);
    const followedSet = getFollowedGamesSet(session?.userId);
    const category = String(req.query.category || 'all').trim();
    const q = String(req.query.q || '').trim().toLowerCase();

    const rows = db
      .prepare('SELECT * FROM games ORDER BY sort_order ASC')
      .all() as Record<string, unknown>[];

    const categories = Array.from(new Set(rows.map((g) => String(g.category || 'Action'))));

    const filtered = rows
      .filter((g) => {
        const matchCat = category === 'all' || String(g.category) === category;
        const matchQ =
          !q ||
          String(g.name).toLowerCase().includes(q) ||
          String(g.genre).toLowerCase().includes(q) ||
          String(g.category).toLowerCase().includes(q);
        return matchCat && matchQ;
      })
      .map((g) => {
        const mapped = mapGameRow(g, followedSet);
        const newsCount = (
          db.prepare('SELECT COUNT(*) as c FROM news_articles WHERE game_id = ?').get(mapped.id) as {
            c: number;
          }
        ).c;
        const postsCount = (
          db
            .prepare(
              "SELECT COUNT(*) as c FROM community_posts WHERE game_id = ? AND moderation_status = 'active'"
            )
            .get(mapped.id) as {c: number}
        ).c;
        const videosCount = (
          db
            .prepare(
              "SELECT COUNT(*) as c FROM short_videos WHERE game_id = ? AND moderation_status = 'active'"
            )
            .get(mapped.id) as {c: number}
        ).c;
        const codesCount = (
          db.prepare('SELECT COUNT(*) as c FROM game_codes WHERE game_id = ?').get(mapped.id) as {
            c: number;
          }
        ).c;
        return {
          ...mapped,
          newsCount,
          postsCount,
          videosCount,
          codesCount,
        };
      });

    res.json({games: filtered, categories});
  });

  app.get('/api/games/:slugOrId', (req, res) => {
    const session = extractUserSession(req);
    const followedSet = getFollowedGamesSet(session?.userId);
    const blockedIds = getBlockedUserIds(session?.userId);
    const key = req.params.slugOrId;

    const gameRow = db
      .prepare('SELECT * FROM games WHERE id = ? OR slug = ?')
      .get(key, key) as Record<string, unknown> | undefined;

    if (!gameRow) {
      res.status(404).json({error: 'القسم غير موجود'});
      return;
    }

    const game = mapGameRow(gameRow, followedSet);
    const news = (
      db
        .prepare('SELECT * FROM news_articles WHERE game_id = ? ORDER BY published_at DESC, updated_at DESC')
        .all(game.id) as Record<string, unknown>[]
    ).map(mapNewsRow);

    const codes = (
      db
        .prepare('SELECT * FROM game_codes WHERE game_id = ? ORDER BY updated_at DESC')
        .all(game.id) as Record<string, unknown>[]
    ).map(mapCodeRow);

    const likedPostSet = new Set<string>();
    const likedVideoSet = new Set<string>();
    if (session?.userId) {
      for (const r of db
        .prepare('SELECT post_id FROM post_likes WHERE user_id = ?')
        .all(session.userId) as Array<{post_id: string}>) {
        likedPostSet.add(r.post_id);
      }
      for (const r of db
        .prepare('SELECT video_id FROM video_likes WHERE user_id = ?')
        .all(session.userId) as Array<{video_id: string}>) {
        likedVideoSet.add(r.video_id);
      }
    }

    const postRows = db
      .prepare(
        `SELECT p.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.account_type, u.is_minor, u.is_vip, u.is_celebrity_verified, (EXISTS (SELECT 1 FROM community_posts cp WHERE cp.author_id = u.id AND cp.moderation_status = 'active') OR EXISTS (SELECT 1 FROM short_videos cv WHERE cv.author_id = u.id AND cv.moderation_status = 'active')) AS author_is_creator, u.level, u.platforms_json, u.country_name, g.name as game_name
         FROM community_posts p
         JOIN users u ON u.id = p.author_id
         LEFT JOIN games g ON g.id = p.game_id
         ${'WHERE'} p.game_id = ? AND p.moderation_status = 'active'
         ORDER BY p.is_pinned DESC, p.created_at DESC
         LIMIT 40`
      )
      .all(game.id) as Record<string, unknown>[];

    const posts = postRows
      .filter((r) => canViewUserContent(session?.userId, String(r.author_id)))
      .map((r) => mapPostRow(r, likedPostSet));

    const videoRows = db
      .prepare(
        `SELECT v.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.account_type, u.is_vip, u.is_celebrity_verified, (EXISTS (SELECT 1 FROM community_posts cp WHERE cp.author_id = u.id AND cp.moderation_status = 'active') OR EXISTS (SELECT 1 FROM short_videos cv WHERE cv.author_id = u.id AND cv.moderation_status = 'active')) AS author_is_creator, u.level, u.platforms_json, g.name as game_name
         FROM short_videos v
         JOIN users u ON u.id = v.author_id
         LEFT JOIN games g ON g.id = v.game_id
         WHERE v.game_id = ? AND v.moderation_status = 'active'
         ORDER BY v.is_pinned DESC, v.created_at DESC
         LIMIT 25`
      )
      .all(game.id) as Record<string, unknown>[];

    const videos = videoRows
      .filter((r) => canViewUserContent(session?.userId, String(r.author_id)))
      .map((r) => mapVideoRow(r, likedVideoSet));

    res.json({game, news, codes, posts, videos});
  });

  app.post('/api/games/:id/follow', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول لمتابعة اللعبة', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const gameId = req.params.id;
    const game = db
      .prepare('SELECT id, followers_count FROM games WHERE id = ?')
      .get(gameId) as {id: string; followers_count: number} | undefined;
    if (!game) {
      res.status(404).json({error: 'اللعبة غير موجودة'});
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM game_follows WHERE user_id = ? AND game_id = ?')
      .get(session.userId, gameId);
    let following = false;
    if (existing) {
      db.prepare('DELETE FROM game_follows WHERE user_id = ? AND game_id = ?').run(
        session.userId,
        gameId
      );
      db.prepare('UPDATE games SET followers_count = MAX(0, followers_count - 1) WHERE id = ?').run(
        gameId
      );
    } else {
      db.prepare('INSERT INTO game_follows (user_id, game_id, created_at) VALUES (?, ?, ?)').run(
        session.userId,
        gameId,
        new Date().toISOString()
      );
      db.prepare('UPDATE games SET followers_count = followers_count + 1 WHERE id = ?').run(gameId);
      following = true;
    }

    const updated = db
      .prepare('SELECT followers_count FROM games WHERE id = ?')
      .get(gameId) as {followers_count: number};
    res.json({following, followersCount: updated.followers_count});
  });

  // Home Discovery Feed
  app.get('/api/home', (req, res) => {
    const countryCode = String(req.query.country || 'DZ').toUpperCase();
    const country = COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0];
    const session = extractUserSession(req);
    const followedSet = getFollowedGamesSet(session?.userId);
    const blockedIds = getBlockedUserIds(session?.userId);

    const games = db
      .prepare('SELECT * FROM games ORDER BY sort_order ASC')
      .all() as Record<string, unknown>[];

    const trendingNews = (
      db
        .prepare('SELECT * FROM news_articles WHERE is_trending = 1 ORDER BY updated_at DESC LIMIT 4')
        .all() as Record<string, unknown>[]
    ).map(mapNewsRow);

    const allowedCodes = [country.code, ...country.neighbors];
    const placeholders = allowedCodes.map(() => '?').join(',');
    const excludeId = session?.userId || '';
    const suggestedRows = db
      .prepare(
        `SELECT id, username, display_name, country_code, country_name, region_state, platforms_json, is_vip, is_minor, account_type, is_private, avatar_color, avatar_url, bio
         FROM users
         WHERE country_code IN (${placeholders}) AND id != ? AND is_minor = 0 AND account_type != 'child' AND is_private = 0
         ORDER BY CASE WHEN country_code = ? THEN 0 ELSE 1 END, created_at DESC
         LIMIT 12`
      )
      .all(...allowedCodes, excludeId, country.code) as Record<string, unknown>[];

    const friendSuggestions = suggestedRows
      .filter((r) => !blockedIds.has(String(r.id)))
      .slice(0, 8)
      .map((r) => ({
        id: String(r.id),
        username: String(r.username),
        displayName: String(r.display_name),
        countryCode: String(r.country_code),
        countryName: String(r.country_name),
        regionState: String(r.region_state || ''),
        platforms: parsePlatformsJson(r.platforms_json),
        isVip: Boolean(r.is_vip),
        avatarColor: String(r.avatar_color),
        avatarUrl: String(r.avatar_url || ''),
        bio: String(r.bio || ''),
      }));

    const countryCounts = db
      .prepare(
        `SELECT country_code, country_name, COUNT(*) as members_count
         FROM users
         GROUP BY country_code, country_name
         ORDER BY members_count DESC
         LIMIT 8`
      )
      .all() as Record<string, unknown>[];

    res.json({
      games: games.map((g) => mapGameRow(g, followedSet)),
      trendingNews,
      friendSuggestions,
      communities: countryCounts.map((c) => ({
        countryCode: String(c.country_code),
        countryName: String(c.country_name),
        membersCount: Number(c.members_count),
      })),
    });
  });

  // Community Posts
  app.get('/api/posts', (req, res) => {
    const scope = String(req.query.scope || 'world');
    const countryCode = String(req.query.country || 'DZ').toUpperCase();
    const gameId = String(req.query.gameId || 'all');
    const trendingOnly = req.query.trending === '1';
    const session = extractUserSession(req);
    const blockedIds = getBlockedUserIds(session?.userId);

    const country = COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0];
    const whereClauses: string[] = ["p.moderation_status = 'active'"];
    const params: (string | number)[] = [];

    if (scope === 'country') {
      whereClauses.push('p.country_code = ?');
      params.push(country.code);
    } else if (scope === 'neighbors') {
      const codes = [country.code, ...country.neighbors];
      whereClauses.push(`p.country_code IN (${codes.map(() => '?').join(',')})`);
      params.push(...codes);
    }

    if (gameId && gameId !== 'all') {
      whereClauses.push('p.game_id = ?');
      params.push(gameId);
    }

    if (trendingOnly) {
      whereClauses.push('p.is_trending = 1');
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;
    const rows = db
      .prepare(
        `SELECT p.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.account_type, u.is_minor, u.is_vip, u.is_celebrity_verified, (EXISTS (SELECT 1 FROM community_posts cp WHERE cp.author_id = u.id AND cp.moderation_status = 'active') OR EXISTS (SELECT 1 FROM short_videos cv WHERE cv.author_id = u.id AND cv.moderation_status = 'active')) AS author_is_creator, u.level, u.platforms_json, u.country_name, g.name as game_name
         FROM community_posts p
         JOIN users u ON u.id = p.author_id
         LEFT JOIN games g ON g.id = p.game_id
         ${whereSql}
         ORDER BY p.is_pinned DESC, p.created_at DESC
         LIMIT 50`
      )
      .all(...params) as Record<string, unknown>[];

    const likedSet = new Set<string>();
    if (session?.userId) {
      for (const r of db
        .prepare('SELECT post_id FROM post_likes WHERE user_id = ?')
        .all(session.userId) as Array<{post_id: string}>) {
        likedSet.add(r.post_id);
      }
    }

    res.json({
      posts: rows
        .filter((r) => canViewUserContent(session?.userId, String(r.author_id)))
        .map((r) => mapPostRow(r, likedSet)),
    });
  });

  app.post('/api/posts', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول لنشر منشور في المجتمع'});
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as unknown as (DbUserRow & {account_type?: string}) | undefined;
    if (!user) {
      res.status(401).json({error: 'المستخدم غير موجود'});
      return;
    }

    const body = req.body as Record<string, unknown>;
    const content = String(body.content || '').trim();
    const gameId = String(body.gameId || 'gta6');
    const mediaUrl = sanitizeUrl(String(body.mediaUrl || ''));
    const requestedMediaType = String(body.mediaType || '').toLowerCase();
    const mediaType = mediaUrl
      ? requestedMediaType === 'image' || requestedMediaType === 'video'
        ? requestedMediaType
        : /\.(mp4|webm)$/i.test(mediaUrl)
          ? 'video'
          : 'image'
      : 'none';
    const isSpoiler = body.isSpoiler ? 1 : 0;
    const rawAllowComments =
      body.allowComments !== undefined ? body.allowComments : body.commentsEnabled;
    const allowComments = rawAllowComments === false || rawAllowComments === 0 ? 0 : 1;
    const allowRepost = body.allowRepost === false ? 0 : 1;
    const extractedTags = Array.from(new Set((content.match(/#[\p{L}\p{N}_]+/gu) || []).slice(0, 8)));

    if ((content.length < 3 && !mediaUrl) || content.length > 1000) {
      res.status(400).json({
        error: 'محتوى المنشور يجب أن يكون بين 3 و1000 حرف',
        errorCode: 'ERR_POST_LENGTH',
      });
      return;
    }

    const gameExists = db.prepare('SELECT id FROM games WHERE id = ?').get(gameId);
    if (!gameExists) {
      res.status(400).json({error: 'اللعبة المختارة غير صالحة'});
      return;
    }

    const id = `post-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    const safeRegion = user.is_minor || user.account_type === 'child' ? '' : user.region_state;

    db.prepare(
      `INSERT INTO community_posts
        (id, author_id, game_id, country_code, region_state, content, media_url, media_type, is_trending, is_spoiler, allow_comments, allow_repost, hashtags_json, likes_count, comments_count, moderation_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 0, 0, 'active', ?)`
    ).run(
      id,
      user.id,
      gameId,
      user.country_code,
      safeRegion,
      content,
      mediaUrl,
      mediaType,
      isSpoiler,
      allowComments,
      allowRepost,
      JSON.stringify(extractedTags),
      now
    );

    const todayKey = now.slice(0, 10);
    grantXpSafely(user.id, 'create_post', `post:${todayKey}:${id}`, 20);
    res.status(201).json({id, createdAt: now});
  });

  // Base64 Media Upload (kept for backwards compatibility; validates magic bytes & size limits)
  app.post('/api/media/upload', async (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول لرفع الوسائط', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const mimeType = String(body.mimeType || '').toLowerCase();
    const assetPurpose = normalizeAssetPurpose(body.assetPurpose);
    const base64Data = String(body.base64 || '');
    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');

    try {
      const result = await saveUploadedMedia(buffer, mimeType);
      const owner = db.prepare('SELECT is_private FROM users WHERE id = ?').get(session.userId) as
        | {is_private: number}
        | undefined;
      const visibility = owner?.is_private === 1 ? 'followers' : 'public';
      db.prepare(
        `INSERT INTO media_assets (id, owner_id, url, media_type, visibility, storage_provider, mime_type, file_size_bytes, asset_purpose, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).run(
        `med-${crypto.randomUUID()}`,
        session.userId,
        result.url,
        result.mediaType,
        visibility,
        result.storageProvider,
        result.mimeType,
        result.fileSizeBytes,
        assetPurpose,
        new Date().toISOString()
      );
      res.status(201).json(result);
    } catch (err) {
      const code = err instanceof Error ? err.message : 'UPLOAD_FAILED';
      const message =
        code === 'VIDEO_TOO_LARGE'
          ? 'حجم الفيديو يتجاوز الحد الأقصى المسموح به (25 ميجابايت)'
          : code === 'IMAGE_TOO_LARGE'
            ? 'حجم الصورة يتجاوز الحد الأقصى المسموح به (8 ميجابايت)'
            : 'صيغة أو محتوى الملف غير مدعوم';
      res.status(400).json({error: message, errorCode: code});
    }
  });

  // Toggle Like on Post
  app.post('/api/posts/:id/like', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول للإعجاب', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const postId = req.params.id;
    const post = db
      .prepare('SELECT id, author_id, likes_count, moderation_status FROM community_posts WHERE id = ?')
      .get(postId) as {id: string; author_id: string; likes_count: number; moderation_status: string} | undefined;
    if (!post) {
      res.status(404).json({error: 'المنشور غير موجود'});
      return;
    }
    if (
      (post.moderation_status !== 'active' && post.author_id !== session.userId) ||
      !canViewUserContent(session.userId, post.author_id)
    ) {
      res.status(403).json({error: 'غير مصرح لك بالتفاعل مع هذا المنشور'});
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?')
      .get(postId, session.userId);
    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(postId, session.userId);
      db.prepare('UPDATE community_posts SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(postId);
    } else {
      db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(
        postId,
        session.userId,
        new Date().toISOString()
      );
      db.prepare('UPDATE community_posts SET likes_count = likes_count + 1 WHERE id = ?').run(postId);
      recordCreatorSupport(post.author_id, session.userId, 'like');
      liked = true;
    }
    const updated = db
      .prepare('SELECT likes_count FROM community_posts WHERE id = ?')
      .get(postId) as {likes_count: number};
    res.json({liked, likesCount: updated.likes_count});
  });

  // Post Comments & Replies (with Author Platforms, VIP Badge & Contextual Special Follower)
  app.get('/api/posts/:id/comments', (req, res) => {
    const session = extractUserSession(req);
    const blockedIds = getBlockedUserIds(session?.userId);
    const postId = req.params.id;
    const postRow = db
      .prepare('SELECT author_id, moderation_status FROM community_posts WHERE id = ?')
      .get(postId) as {author_id: string; moderation_status: string} | undefined;
    if (!postRow) {
      res.status(404).json({error: 'المنشور غير موجود'});
      return;
    }
    if (
      (postRow.moderation_status !== 'active' && postRow.author_id !== session?.userId) ||
      !canViewUserContent(session?.userId, postRow.author_id)
    ) {
      res.status(403).json({error: 'غير مصرح بعرض تعليقات هذا المنشور'});
      return;
    }
    const rows = db
      .prepare(
        `SELECT c.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.is_vip, u.platforms_json
         FROM post_comments c
         JOIN users u ON u.id = c.author_id
         WHERE c.post_id = ?
         ORDER BY c.created_at ASC`
      )
      .all(postId) as Record<string, unknown>[];
    res.json({
      comments: rows
        .filter((r) => !blockedIds.has(String(r.author_id)))
        .map((r) => ({
          id: String(r.id),
          postId: String(r.post_id),
          authorId: String(r.author_id),
          authorUsername: String(r.username),
          authorDisplayName: String(r.display_name),
          authorAvatarColor: String(r.avatar_color),
          authorAvatarUrl: String(r.avatar_url || ''),
          authorIsVip: Boolean(r.is_vip),
          authorIsSpecialFollower: postRow
            ? isCreatorSpecialFollower(postRow.author_id, String(r.author_id))
            : false,
          authorPlatforms: parsePlatformsJson(r.platforms_json),
          parentId: r.parent_id ? String(r.parent_id) : null,
          content: String(r.content),
          createdAt: String(r.created_at),
        })),
    });
  });

  app.post('/api/posts/:id/comments', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول للتعليق', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const postId = req.params.id;
    const post = db
      .prepare('SELECT id, author_id, allow_comments, moderation_status FROM community_posts WHERE id = ?')
      .get(postId) as
      | {id: string; author_id: string; allow_comments: number; moderation_status: string}
      | undefined;
    if (!post) {
      res.status(404).json({error: 'المنشور غير موجود'});
      return;
    }
    if (post.moderation_status !== 'active' && post.author_id !== session.userId) {
      res.status(403).json({error: 'المنشور غير متاح للتعليق'});
      return;
    }
    const commentCheck = canCommentOnAuthorContent(session.userId, post.author_id, post.allow_comments);
    if (commentCheck.ok === false) {
      res.status(commentCheck.status).json({error: commentCheck.error});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const content = String(body.content || '').trim();
    const parentId = body.parentId ? String(body.parentId).trim() : null;
    if (parentId) {
      const parentExists = db
        .prepare('SELECT 1 FROM post_comments WHERE id = ? AND post_id = ?')
        .get(parentId, postId);
      if (!parentExists) {
        res.status(400).json({error: 'التعليق الأصلي غير موجود'});
        return;
      }
    }
    if (content.length < 1 || content.length > 500) {
      res.status(400).json({error: 'التعليق يجب أن يكون بين 1 و500 حرف'});
      return;
    }
    const id = `cmt-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO post_comments (id, post_id, author_id, parent_id, content, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, postId, session.userId, parentId, content, now);
    db.prepare('UPDATE community_posts SET comments_count = comments_count + 1 WHERE id = ?').run(postId);
    recordCreatorSupport(post.author_id, session.userId, 'comment');
    grantXpSafely(session.userId, 'comment_post', `cmt:${now.slice(0, 10)}:${id}`, 8);
    res.status(201).json({id, createdAt: now});
  });

  // Short Videos (Vertical Reels Feed + Comments + Upload + Safety)
  app.get('/api/videos', (req, res) => {
    const session = extractUserSession(req);
    const trendingOnly = req.query.trending === '1';
    const gameId = String(req.query.gameId || 'all');
    const category = String(req.query.category || 'all');

    const whereClauses: string[] = ["v.moderation_status = 'active'"];
    const params: (string | number)[] = [];
    if (trendingOnly) {
      whereClauses.push('v.is_trending = 1');
    }
    if (gameId && gameId !== 'all') {
      whereClauses.push('v.game_id = ?');
      params.push(gameId);
    }
    if (category && category !== 'all') {
      whereClauses.push('v.category = ?');
      params.push(category);
    }

    const whereSql = `WHERE ${whereClauses.join(' AND ')}`;
    const rows = db
      .prepare(
        `SELECT v.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.account_type, u.is_minor, u.is_vip, u.is_celebrity_verified, (EXISTS (SELECT 1 FROM community_posts cp WHERE cp.author_id = u.id AND cp.moderation_status = 'active') OR EXISTS (SELECT 1 FROM short_videos cv WHERE cv.author_id = u.id AND cv.moderation_status = 'active')) AS author_is_creator, u.level, u.platforms_json, g.name as game_name
         FROM short_videos v
         JOIN users u ON u.id = v.author_id
         LEFT JOIN games g ON g.id = v.game_id
         ${whereSql}
         ORDER BY v.created_at DESC
         LIMIT 40`
      )
      .all(...params) as Record<string, unknown>[];

    const likedSet = new Set<string>();
    if (session?.userId) {
      for (const r of db
        .prepare('SELECT video_id FROM video_likes WHERE user_id = ?')
        .all(session.userId) as Array<{video_id: string}>) {
        likedSet.add(r.video_id);
      }
    }

    res.json({
      videos: rows
        .filter((r) => canViewUserContent(session?.userId, String(r.author_id)))
        .map((r) => mapVideoRow(r, likedSet)),
    });
  });

  app.post('/api/videos', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول لرفع فيديو', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as unknown as DbUserRow | undefined;
    if (!user) {
      res.status(401).json({error: 'المستخدم غير موجود'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const title = String(body.title || '').trim().slice(0, 140);
    const caption = String(body.caption || '').trim().slice(0, 300);
    const gameId = String(body.gameId || 'gta6');
    const category = String(body.category || 'Gameplay').trim().slice(0, 40);
    const videoUrl = sanitizeUrl(String(body.videoUrl || ''));
    const coverUrl = sanitizeUrl(String(body.coverUrl || ''));
    const soundId = String(body.soundId || '').trim().slice(0, 80);
    const isSpoiler = body.isSpoiler ? 1 : 0;
    const rawAllowComments =
      body.allowComments !== undefined ? body.allowComments : body.commentsEnabled;
    const allowComments = rawAllowComments === false || rawAllowComments === 0 ? 0 : 1;
    const allowRepost = body.allowRepost === false ? 0 : 1;
    const storageProvider = String(body.storageProvider || getMediaStorageInfo().provider).slice(0, 40);
    const fileSizeBytes = Math.max(0, Number(body.fileSizeBytes || 0) || 0);
    const mimeType = String(body.mimeType || 'video/mp4').slice(0, 40);

    if (title.length < 3 || !videoUrl) {
      res.status(400).json({error: 'العنوان ورابط الفيديو مطلوبان'});
      return;
    }
    const gameExists = db.prepare('SELECT id FROM games WHERE id = ?').get(gameId);
    if (!gameExists) {
      res.status(400).json({error: 'اللعبة المختارة غير صالحة'});
      return;
    }

    const id = `vid-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO short_videos
        (id, author_id, game_id, country_code, title, caption, category, video_url, cover_url, sound_id, is_spoiler, allow_comments, allow_repost, storage_provider, file_size_bytes, mime_type, likes_count, comments_count, is_trending, moderation_status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, 'active', ?)`
    ).run(
      id,
      user.id,
      gameId,
      user.country_code,
      title,
      caption,
      category,
      videoUrl,
      coverUrl,
      soundId,
      isSpoiler,
      allowComments,
      allowRepost,
      storageProvider,
      fileSizeBytes,
      mimeType,
      now
    );
    if (soundId) {
      db.prepare('UPDATE sounds SET uses_count = uses_count + 1 WHERE id = ?').run(soundId);
    }
    grantXpSafely(user.id, 'upload_video', `vid:${now.slice(0, 10)}:${id}`, 40);
    res.status(201).json({id, createdAt: now});
  });

  app.post('/api/videos/:id/like', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const videoId = req.params.id;
    const video = db
      .prepare('SELECT id, author_id, moderation_status FROM short_videos WHERE id = ?')
      .get(videoId) as {id: string; author_id: string; moderation_status: string} | undefined;
    if (!video) {
      res.status(404).json({error: 'الفيديو غير موجود'});
      return;
    }
    if (
      (video.moderation_status !== 'active' && video.author_id !== session.userId) ||
      !canViewUserContent(session.userId, video.author_id)
    ) {
      res.status(403).json({error: 'غير مصرح لك بالتفاعل مع هذا الفيديو'});
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM video_likes WHERE video_id = ? AND user_id = ?')
      .get(videoId, session.userId);
    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM video_likes WHERE video_id = ? AND user_id = ?').run(
        videoId,
        session.userId
      );
      db.prepare('UPDATE short_videos SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(
        videoId
      );
    } else {
      db.prepare('INSERT INTO video_likes (video_id, user_id, created_at) VALUES (?, ?, ?)').run(
        videoId,
        session.userId,
        new Date().toISOString()
      );
      db.prepare('UPDATE short_videos SET likes_count = likes_count + 1 WHERE id = ?').run(videoId);
      recordCreatorSupport(video.author_id, session.userId, 'like');
      liked = true;
    }
    const updated = db
      .prepare('SELECT likes_count FROM short_videos WHERE id = ?')
      .get(videoId) as {likes_count: number};
    res.json({liked, likesCount: updated.likes_count});
  });

  app.get('/api/videos/:id/comments', (req, res) => {
    const session = extractUserSession(req);
    const blockedIds = getBlockedUserIds(session?.userId);
    const videoId = req.params.id;
    const vidRow = db
      .prepare('SELECT author_id, moderation_status FROM short_videos WHERE id = ?')
      .get(videoId) as {author_id: string; moderation_status: string} | undefined;
    if (!vidRow) {
      res.status(404).json({error: 'الفيديو غير موجود'});
      return;
    }
    if (
      (vidRow.moderation_status !== 'active' && vidRow.author_id !== session?.userId) ||
      !canViewUserContent(session?.userId, vidRow.author_id)
    ) {
      res.status(403).json({error: 'غير مصرح بعرض تعليقات هذا الفيديو'});
      return;
    }
    const rows = db
      .prepare(
        `SELECT c.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.is_vip, u.platforms_json
         FROM video_comments c
         JOIN users u ON u.id = c.author_id
         WHERE c.video_id = ?
         ORDER BY c.created_at ASC`
      )
      .all(videoId) as Record<string, unknown>[];

    res.json({
      comments: rows
        .filter((r) => !blockedIds.has(String(r.author_id)))
        .map((r) => ({
          id: String(r.id),
          videoId: String(r.video_id),
          authorId: String(r.author_id),
          authorUsername: String(r.username),
          authorDisplayName: String(r.display_name),
          authorAvatarColor: String(r.avatar_color),
          authorAvatarUrl: String(r.avatar_url || ''),
          authorIsVip: Boolean(r.is_vip),
          authorIsSpecialFollower: vidRow
            ? isCreatorSpecialFollower(vidRow.author_id, String(r.author_id))
            : false,
          authorPlatforms: parsePlatformsJson(r.platforms_json),
          parentId: r.parent_id ? String(r.parent_id) : null,
          content: String(r.content),
          createdAt: String(r.created_at),
        })),
    });
  });

  app.post('/api/videos/:id/comments', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول للتعليق', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const videoId = req.params.id;
    const video = db
      .prepare('SELECT id, author_id, allow_comments, moderation_status FROM short_videos WHERE id = ?')
      .get(videoId) as
      | {id: string; author_id: string; allow_comments: number; moderation_status: string}
      | undefined;
    if (!video) {
      res.status(404).json({error: 'الفيديو غير موجود'});
      return;
    }
    if (video.moderation_status !== 'active' && video.author_id !== session.userId) {
      res.status(403).json({error: 'الفيديو غير متاح للتعليق'});
      return;
    }
    const commentCheck = canCommentOnAuthorContent(session.userId, video.author_id, video.allow_comments);
    if (commentCheck.ok === false) {
      res.status(commentCheck.status).json({error: commentCheck.error});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const content = String(body.content || '').trim();
    const parentId = body.parentId ? String(body.parentId).trim() : null;
    if (parentId) {
      const parentExists = db
        .prepare('SELECT 1 FROM video_comments WHERE id = ? AND video_id = ?')
        .get(parentId, videoId);
      if (!parentExists) {
        res.status(400).json({error: 'التعليق الأصلي غير موجود'});
        return;
      }
    }
    if (content.length < 1 || content.length > 500) {
      res.status(400).json({error: 'التعليق يجب أن يكون بين 1 و500 حرف'});
      return;
    }
    const id = `vcmt-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO video_comments (id, video_id, author_id, parent_id, content, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, videoId, session.userId, parentId, content, now);
    db.prepare('UPDATE short_videos SET comments_count = comments_count + 1 WHERE id = ?').run(
      videoId
    );
    recordCreatorSupport(video.author_id, session.userId, 'comment');
    grantXpSafely(session.userId, 'comment_video', `vcmt:${now.slice(0, 10)}:${id}`, 8);
    res.status(201).json({id, createdAt: now});
  });

  // Follow Player Toggle (Supports Private Account Follow Requests)
  app.post('/api/users/:id/follow', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const targetId = req.params.id;
    if (targetId === session.userId) {
      res.status(400).json({error: 'لا يمكنك متابعة نفسك'});
      return;
    }
    const target = db.prepare('SELECT id, is_private FROM users WHERE id = ?').get(targetId) as
      | {id: string; is_private: number}
      | undefined;
    if (!target) {
      res.status(404).json({error: 'اللاعب غير موجود'});
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM user_follows WHERE follower_id = ? AND following_id = ?')
      .get(session.userId, targetId);
    if (existing) {
      db.prepare('DELETE FROM user_follows WHERE follower_id = ? AND following_id = ?').run(
        session.userId,
        targetId
      );
      res.json({following: false, pendingRequest: false});
      return;
    }

    if (target.is_private === 1) {
      const existingReq = db
        .prepare("SELECT id FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending'")
        .get(session.userId, targetId) as {id: string} | undefined;
      if (existingReq) {
        db.prepare('DELETE FROM follow_requests WHERE id = ?').run(existingReq.id);
        res.json({following: false, pendingRequest: false});
        return;
      }
      const reqId = `freq-${crypto.randomUUID()}`;
      db.prepare(
        "INSERT OR REPLACE INTO follow_requests (id, requester_id, target_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)"
      ).run(reqId, session.userId, targetId, new Date().toISOString());
      createNotification(
        targetId,
        session.userId,
        'follow_request',
        'طلب متابعة لحسابك الخاص',
        'يرغب لاعب في متابعة حسابك الخاص',
        reqId
      );
      res.json({following: false, pendingRequest: true});
      return;
    }

    db.prepare('INSERT INTO user_follows (follower_id, following_id, created_at) VALUES (?, ?, ?)').run(
      session.userId,
      targetId,
      new Date().toISOString()
    );
    res.json({following: true, pendingRequest: false});
  });

  // Real-time WebSocket Connection Registry & Safety/Anti-Spam Helpers
  const activeUserSockets = new Map<string, Set<WebSocket>>();
  const liveRoomSockets = new Map<string, Set<WebSocket>>();
  const socketSessionMeta = new WeakMap<WebSocket, {userId: string; sid?: string; tv: number}>();
  const userMessageRateWindow = new Map<string, number[]>();
  const userFriendRequestRateWindow = new Map<string, number[]>();
  const userRecentMessageHistory = new Map<string, Array<{norm: string; at: number}>>();

  function revokeUserSockets(
    userId: string,
    opts?: {sid?: string; excludeSid?: string; minTokenVersion?: number}
  ) {
    const sockets = activeUserSockets.get(userId);
    if (!sockets || sockets.size === 0) return;
    const snapshot = [...sockets];
    for (const sock of snapshot) {
      const meta = socketSessionMeta.get(sock);
      let shouldRevoke = true;
      if (opts?.sid) {
        shouldRevoke = meta?.sid === opts.sid;
      } else if (opts?.excludeSid !== undefined) {
        shouldRevoke = meta?.sid !== opts.excludeSid;
      } else if (opts?.minTokenVersion !== undefined) {
        shouldRevoke = (meta?.tv ?? 0) < opts.minTokenVersion;
      }
      if (!shouldRevoke) continue;

      sockets.delete(sock);
      for (const roomSet of liveRoomSockets.values()) {
        roomSet.delete(sock);
      }
      if (sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(
            JSON.stringify({
              type: 'chat:error',
              error: 'انتهت صلاحية الجلسة أو تم إبطالها',
              errorCode: 'ERR_SESSION_REVOKED',
            })
          );
          sock.close(4001, 'Session revoked');
        } catch {
          // Ignore close error
        }
      }
    }
    if (sockets.size === 0) {
      activeUserSockets.delete(userId);
      broadcastPresenceToFriends(userId, false);
    }
  }

  const HARASSMENT_OR_SCAM_PATTERN =
    /((send|give|share)\s+(your\s+)?(password|credit\s*card|bank\s*account|otp))|(free\s+(v-?bucks|robux|cod\s*points|diamonds|uc|nitro)\b.*(http|bit\.ly|tinyurl|claim|click|here|at|on))|(kill\s+yourself|\bkys\b|killyourself)|(كلمة\s*المرور|حسابك\s*البنكي|شحن\s*مجاني)/i;

  function isUserOnline(userId: string): boolean {
    const sockets = activeUserSockets.get(userId);
    if (!sockets || sockets.size === 0) return false;
    for (const s of sockets) {
      if (s.readyState === WebSocket.OPEN) return true;
    }
    return false;
  }

  function sendWsEvent(userId: string, payload: Record<string, unknown>) {
    const sockets = activeUserSockets.get(userId);
    if (!sockets || sockets.size === 0) return;
    const raw = JSON.stringify(payload);
    for (const sock of sockets) {
      if (sock.readyState === WebSocket.OPEN) {
        try {
          sock.send(raw);
        } catch {
          // Ignore send failure
        }
      }
    }
  }

  function createNotification(
    userId: string,
    actorId: string,
    type: string,
    title: string,
    body: string,
    refId = ''
  ) {
    const id = `notif-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO user_notifications (id, user_id, actor_id, type, title, body, ref_id, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(id, userId, actorId, type, title, body, refId, createdAt);
    sendWsEvent(userId, {
      type: 'notification:new',
      notification: {id, actorId, type, title, body, refId, isRead: false, createdAt},
    });
  }

  function getAcceptedFriendIds(userId: string): string[] {
    const rows = db
      .prepare(
        `SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END as peer_id
         FROM friendships
         WHERE (requester_id = ? OR addressee_id = ?) AND status = 'accepted'`
      )
      .all(userId, userId, userId) as Array<{peer_id: string}>;
    return rows.map((r) => String(r.peer_id));
  }

  function broadcastPresenceToFriends(userId: string, online: boolean) {
    const friendIds = getAcceptedFriendIds(userId);
    for (const fid of friendIds) {
      sendWsEvent(fid, {type: 'presence:update', userId, online});
    }
  }

  function markMessagesDeliveredForUser(userId: string) {
    const undelivered = db
      .prepare("SELECT id, sender_id FROM private_messages WHERE receiver_id = ? AND status = 'sent'")
      .all(userId) as Array<{id: string; sender_id: string}>;
    if (undelivered.length === 0) return;
    const now = new Date().toISOString();
    db.prepare(
      "UPDATE private_messages SET status = 'delivered', delivered_at = ? WHERE receiver_id = ? AND status = 'sent'"
    ).run(now, userId);

    const bySender = new Map<string, string[]>();
    for (const row of undelivered) {
      const list = bySender.get(row.sender_id) || [];
      list.push(row.id);
      bySender.set(row.sender_id, list);
    }
    for (const [senderId, messageIds] of bySender.entries()) {
      sendWsEvent(senderId, {
        type: 'chat:status',
        peerId: userId,
        status: 'delivered',
        messageIds,
        timestamp: now,
      });
    }
  }

  function markConversationRead(userId: string, peerId: string) {
    const unread = db
      .prepare(
        "SELECT id FROM private_messages WHERE sender_id = ? AND receiver_id = ? AND status != 'read'"
      )
      .all(peerId, userId) as Array<{id: string}>;
    const now = new Date().toISOString();
    if (unread.length > 0) {
      db.prepare(
        `UPDATE private_messages
         SET status = 'read',
             read_at = ?,
             delivered_at = CASE WHEN delivered_at = '' THEN ? ELSE delivered_at END
         WHERE sender_id = ? AND receiver_id = ? AND status != 'read'`
      ).run(now, now, peerId, userId);

      const messageIds = unread.map((r) => r.id);
      sendWsEvent(peerId, {
        type: 'chat:status',
        peerId: userId,
        status: 'read',
        messageIds,
        timestamp: now,
      });
    }
    // Also mark message notifications from this peer as read
    db.prepare(
      "UPDATE user_notifications SET is_read = 1 WHERE user_id = ? AND actor_id = ? AND type = 'new_message' AND is_read = 0"
    ).run(userId, peerId);
    return {updatedIds: unread.map((r) => r.id), readAt: now};
  }

  function checkRateWindow(map: Map<string, number[]>, key: string, maxCount: number, windowMs: number): boolean {
    const now = Date.now();
    const recent = (map.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxCount) {
      map.set(key, recent);
      return false;
    }
    recent.push(now);
    map.set(key, recent);
    return true;
  }

  function sendPrivateMessage(
    senderId: string,
    peerId: string,
    rawContent: string
  ):
    | {
        ok: true;
        message: {
          id: string;
          senderId: string;
          receiverId: string;
          content: string;
          status: 'sent' | 'delivered' | 'read';
          deliveredAt: string;
          readAt: string;
          createdAt: string;
        };
      }
    | {ok: false; statusCode: number; error: string; errorCode: string} {
    const content = rawContent.trim();
    if (!content || content.length > 1000) {
      return {
        ok: false,
        statusCode: 400,
        error: 'محتوى الرسالة يجب أن يكون بين 1 و1000 حرف',
        errorCode: 'ERR_MESSAGE_LENGTH',
      };
    }
    if (!peerId || peerId === senderId) {
      return {
        ok: false,
        statusCode: 400,
        error: 'المستلم غير صالح',
        errorCode: 'ERR_INVALID_PEER',
      };
    }
    if (HARASSMENT_OR_SCAM_PATTERN.test(content)) {
      return {
        ok: false,
        statusCode: 400,
        error: 'تم حظر الرسالة بواسطة نظام الحماية من التحرش والاحتيال',
        errorCode: 'ERR_CONTENT_MODERATION',
      };
    }
    if (!checkRateWindow(userMessageRateWindow, senderId, 25, 60_000)) {
      return {
        ok: false,
        statusCode: 429,
        error: 'تم إرسال رسائل كثيرة بسرعة، يرجى الانتظار قليلاً',
        errorCode: 'ERR_RATE_LIMITED',
      };
    }
    const norm = content.toLowerCase().replace(/\s+/g, ' ');
    const nowMs = Date.now();
    const recentSame = (userRecentMessageHistory.get(senderId) || []).filter(
      (item) => nowMs - item.at < 20_000
    );
    const duplicateCount = recentSame.filter((item) => item.norm === norm).length;
    if (duplicateCount >= 3) {
      userRecentMessageHistory.set(senderId, recentSame);
      return {
        ok: false,
        statusCode: 429,
        error: 'تم اكتشاف رسائل مكررة متتالية (حماية من السبام)',
        errorCode: 'ERR_SPAM_DETECTED',
      };
    }
    recentSame.push({norm, at: nowMs});
    userRecentMessageHistory.set(senderId, recentSame);

    const peer = db
      .prepare('SELECT id, allow_dm_from FROM users WHERE id = ?')
      .get(peerId) as {id: string; allow_dm_from: string} | undefined;
    if (!peer) {
      return {
        ok: false,
        statusCode: 404,
        error: 'المستخدم غير موجود',
        errorCode: 'ERR_USER_NOT_FOUND',
      };
    }

    const blocked = db
      .prepare(
        'SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)'
      )
      .get(senderId, peerId, peerId, senderId);
    if (blocked) {
      return {
        ok: false,
        statusCode: 403,
        error: 'المراسلة محظورة بين الطرفين',
        errorCode: 'ERR_BLOCKED',
      };
    }

    if (peer.allow_dm_from === 'nobody') {
      return {
        ok: false,
        statusCode: 403,
        error: 'قام هذا اللاعب بإغلاق استقبال الرسائل الخاصة في إعدادات الخصوصية',
        errorCode: 'ERR_DM_DISABLED',
      };
    }

    // Strict accepted-friends-only requirement
    const friendship = db
      .prepare(
        "SELECT 1 FROM friendships WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))"
      )
      .get(senderId, peerId, peerId, senderId);
    if (!friendship) {
      return {
        ok: false,
        statusCode: 403,
        error: 'الرسائل الخاصة مسموحة للأصدقاء المقبولين فقط',
        errorCode: 'ERR_FRIENDS_ONLY',
      };
    }

    const sender = db
      .prepare('SELECT display_name, username FROM users WHERE id = ?')
      .get(senderId) as {display_name: string; username: string} | undefined;
    const online = isUserOnline(peerId);
    const id = `msg-${crypto.randomUUID()}`;
    const createdAt = new Date().toISOString();
    const status: 'sent' | 'delivered' = online ? 'delivered' : 'sent';
    const deliveredAt = online ? createdAt : '';

    db.prepare(
      `INSERT INTO private_messages (id, sender_id, receiver_id, content, status, delivered_at, read_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, '', ?)`
    ).run(id, senderId, peerId, content, status, deliveredAt, createdAt);

    const msgPayload = {
      id,
      senderId,
      receiverId: peerId,
      content,
      status,
      deliveredAt,
      readAt: '',
      createdAt,
    };

    sendWsEvent(peerId, {type: 'chat:message', message: msgPayload});
    sendWsEvent(senderId, {type: 'chat:message', message: msgPayload});

    const senderLabel = sender?.display_name || sender?.username || 'Player';
    createNotification(
      peerId,
      senderId,
      'new_message',
      senderLabel,
      content.slice(0, 90),
      senderId
    );

    return {ok: true, message: msgPayload};
  }

  // Player Search for Friends
  app.get('/api/users/search', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول للبحث عن اللاعبين', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const uid = session.userId;
    const q = String(req.query.q || '').trim().toLowerCase();
    const blockedIds = getBlockedUserIds(uid);

    const rows = (
      q
        ? db
            .prepare(
              `SELECT id, username, display_name, country_code, country_name, platforms_json, is_vip, avatar_color, avatar_url, bio, allow_friend_requests_from, is_minor, account_type, is_private, birth_year
               FROM users
               WHERE id != ? AND is_minor = 0 AND account_type != 'child' AND is_private = 0
                 AND (lower(username) LIKE ? OR lower(display_name) LIKE ?)
               ORDER BY is_vip DESC, created_at DESC
               LIMIT 25`
            )
            .all(uid, `%${q}%`, `%${q}%`)
        : db
            .prepare(
              `SELECT id, username, display_name, country_code, country_name, platforms_json, is_vip, avatar_color, avatar_url, bio, allow_friend_requests_from, is_minor, account_type, is_private, birth_year
               FROM users
               WHERE id != ? AND is_minor = 0 AND account_type != 'child' AND is_private = 0
               ORDER BY created_at DESC
               LIMIT 20`
            )
            .all(uid)
    ) as Record<string, unknown>[];

    const relRows = db
      .prepare(
        'SELECT id, requester_id, addressee_id, status FROM friendships WHERE requester_id = ? OR addressee_id = ?'
      )
      .all(uid, uid) as Array<{
      id: string;
      requester_id: string;
      addressee_id: string;
      status: string;
    }>;

    const relByPeer = new Map<string, {relation: string; requestId: string}>();
    for (const r of relRows) {
      const peerId = r.requester_id === uid ? r.addressee_id : r.requester_id;
      const relation =
        r.status === 'accepted'
          ? 'friends'
          : r.requester_id === uid
            ? 'outgoing_pending'
            : 'incoming_pending';
      relByPeer.set(peerId, {relation, requestId: r.id});
    }

    res.json({
      players: rows
        .filter(
          (r) =>
            !blockedIds.has(String(r.id)) &&
            Number(r.is_private || 0) === 0 &&
            !isRowMinor(r)
        )
        .map((r) => {
          const pid = String(r.id);
          const rel = relByPeer.get(pid);
          return {
            id: pid,
            username: String(r.username),
            displayName: String(r.display_name),
            countryCode: String(r.country_code),
            countryName: String(r.country_name),
            platforms: parsePlatformsJson(r.platforms_json),
            isVip: Boolean(r.is_vip),
            avatarColor: String(r.avatar_color),
            avatarUrl: String(r.avatar_url || ''),
            bio: String(r.bio || ''),
            isOnline: isUserOnline(pid),
            allowFriendRequestsFrom: String(r.allow_friend_requests_from || 'everyone'),
            relation: rel ? rel.relation : 'none',
            requestId: rel ? rel.requestId : null,
          };
        }),
    });
  });

  // Friends & Friend Requests
  app.get('/api/friends', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const uid = session.userId;
    const blockedIds = getBlockedUserIds(uid);
    const acceptedRows = db
      .prepare(
        `SELECT f.id as request_id, u.id, u.username, u.display_name, u.country_code, u.country_name, u.region_state, u.platforms_json, u.is_vip, u.avatar_color, u.avatar_url
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
         WHERE (f.requester_id = ? OR f.addressee_id = ?) AND f.status = 'accepted'
         ORDER BY u.display_name ASC`
      )
      .all(uid, uid, uid) as Record<string, unknown>[];

    const incomingRows = db
      .prepare(
        `SELECT f.id as request_id, f.created_at, u.id, u.username, u.display_name, u.country_code, u.country_name, u.platforms_json, u.is_vip, u.avatar_color, u.avatar_url
         FROM friendships f
         JOIN users u ON u.id = f.requester_id
         WHERE f.addressee_id = ? AND f.status = 'pending'
         ORDER BY f.created_at DESC`
      )
      .all(uid) as Record<string, unknown>[];

    const outgoingRows = db
      .prepare(
        `SELECT f.id as request_id, f.created_at, u.id, u.username, u.display_name, u.country_code, u.country_name, u.platforms_json, u.is_vip, u.avatar_color, u.avatar_url
         FROM friendships f
         JOIN users u ON u.id = f.addressee_id
         WHERE f.requester_id = ? AND f.status = 'pending'
         ORDER BY f.created_at DESC`
      )
      .all(uid) as Record<string, unknown>[];

    res.json({
      friends: acceptedRows
        .filter((r) => !blockedIds.has(String(r.id)))
        .map((r) => {
          const fid = String(r.id);
          return {
            id: fid,
            requestId: String(r.request_id),
            username: String(r.username),
            displayName: String(r.display_name),
            countryCode: String(r.country_code),
            countryName: String(r.country_name),
            regionState: String(r.region_state || ''),
            platforms: parsePlatformsJson(r.platforms_json),
            isVip: Boolean(r.is_vip),
            avatarColor: String(r.avatar_color),
            avatarUrl: String(r.avatar_url || ''),
            isOnline: isUserOnline(fid),
          };
        }),
      incomingRequests: incomingRows
        .filter((r) => !blockedIds.has(String(r.id)))
        .map((r) => ({
          requestId: String(r.request_id),
          id: String(r.id),
          username: String(r.username),
          displayName: String(r.display_name),
          countryCode: String(r.country_code),
          countryName: String(r.country_name),
          platforms: parsePlatformsJson(r.platforms_json),
          isVip: Boolean(r.is_vip),
          avatarColor: String(r.avatar_color),
          avatarUrl: String(r.avatar_url || ''),
          createdAt: String(r.created_at || ''),
        })),
      outgoingRequests: outgoingRows
        .filter((r) => !blockedIds.has(String(r.id)))
        .map((r) => ({
          requestId: String(r.request_id),
          id: String(r.id),
          username: String(r.username),
          displayName: String(r.display_name),
          countryCode: String(r.country_code),
          countryName: String(r.country_name),
          platforms: parsePlatformsJson(r.platforms_json),
          isVip: Boolean(r.is_vip),
          avatarColor: String(r.avatar_color),
          avatarUrl: String(r.avatar_url || ''),
          createdAt: String(r.created_at || ''),
        })),
    });
  });

  app.post('/api/friends/request', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    if (!checkRateWindow(userFriendRequestRateWindow, session.userId, 12, 60_000)) {
      res.status(429).json({
        error: 'تم إرسال طلبات صداقة كثيرة بسرعة، يرجى الانتظار قليلاً',
        errorCode: 'ERR_RATE_LIMITED',
      });
      return;
    }

    const targetId = String((req.body as Record<string, unknown>).targetUserId || '').trim();
    if (!targetId || targetId === session.userId) {
      res.status(400).json({error: 'معرّف المستخدم غير صالح'});
      return;
    }
    const target = db
      .prepare('SELECT id, allow_friend_requests_from FROM users WHERE id = ?')
      .get(targetId) as {id: string; allow_friend_requests_from: string} | undefined;
    if (!target) {
      res.status(404).json({error: 'اللاعب غير موجود', errorCode: 'ERR_USER_NOT_FOUND'});
      return;
    }
    const blocked = getBlockedUserIds(session.userId).has(targetId);
    if (blocked) {
      res.status(403).json({error: 'المستخدم محظور', errorCode: 'ERR_BLOCKED'});
      return;
    }
    if (target.allow_friend_requests_from === 'nobody') {
      res.status(403).json({
        error: 'قام هذا اللاعب بإيقاف استقبال طلبات الصداقة في إعدادات الخصوصية',
        errorCode: 'ERR_FRIEND_REQUESTS_DISABLED',
      });
      return;
    }

    const existing = db
      .prepare(
        'SELECT id, status, requester_id FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)'
      )
      .get(session.userId, targetId, targetId, session.userId) as
      | {id: string; status: string; requester_id: string}
      | undefined;
    if (existing) {
      res.json({requestId: existing.id, status: existing.status});
      return;
    }

    const me = db
      .prepare('SELECT id, username, display_name, avatar_color, avatar_url FROM users WHERE id = ?')
      .get(session.userId) as
      | {id: string; username: string; display_name: string; avatar_color: string; avatar_url: string}
      | undefined;

    const id = `fr-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      "INSERT INTO friendships (id, requester_id, addressee_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)"
    ).run(id, session.userId, targetId, now);

    const senderLabel = me?.display_name || me?.username || 'Player';
    createNotification(
      targetId,
      session.userId,
      'friend_request',
      senderLabel,
      'أرسل لك طلب صداقة جديداً',
      id
    );
    sendWsEvent(targetId, {
      type: 'friend:request',
      requestId: id,
      fromUser: {
        id: session.userId,
        username: me?.username || '',
        displayName: senderLabel,
        avatarColor: me?.avatar_color || '#EC4899',
        avatarUrl: me?.avatar_url || '',
      },
    });

    res.status(201).json({requestId: id, status: 'pending'});
  });

  app.post('/api/friends/respond', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const requestId = String(body.requestId || '');
    const accept = Boolean(body.accept);

    const reqRow = db
      .prepare('SELECT id, requester_id, addressee_id, status FROM friendships WHERE id = ?')
      .get(requestId) as
      | {id: string; requester_id: string; addressee_id: string; status: string}
      | undefined;
    if (
      !reqRow ||
      (reqRow.addressee_id !== session.userId && reqRow.requester_id !== session.userId)
    ) {
      res.status(404).json({error: 'طلب الصداقة غير موجود'});
      return;
    }

    if (accept) {
      if (reqRow.addressee_id !== session.userId) {
        res.status(403).json({error: 'فقط المستلم يمكنه قبول طلب الصداقة'});
        return;
      }
      db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(requestId);
      const acceptor = db
        .prepare('SELECT display_name, username FROM users WHERE id = ?')
        .get(session.userId) as {display_name: string; username: string} | undefined;
      const acceptorLabel = acceptor?.display_name || acceptor?.username || 'Player';
      createNotification(
        reqRow.requester_id,
        session.userId,
        'friend_accepted',
        acceptorLabel,
        'وافق على طلب صداقتك — يمكنكما الدردشة الآن',
        session.userId
      );
      sendWsEvent(reqRow.requester_id, {
        type: 'friend:accepted',
        peerId: session.userId,
        requestId,
      });
      sendWsEvent(session.userId, {
        type: 'friend:accepted',
        peerId: reqRow.requester_id,
        requestId,
      });
    } else {
      db.prepare('DELETE FROM friendships WHERE id = ?').run(requestId);
    }
    db.prepare(
      "UPDATE user_notifications SET is_read = 1 WHERE user_id = ? AND ref_id = ? AND type = 'friend_request'"
    ).run(session.userId, requestId);

    res.json({ok: true, status: accept ? 'accepted' : 'declined'});
  });

  app.delete('/api/friends/:friendId', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const uid = session.userId;
    const friendId = req.params.friendId;
    const result = db
      .prepare(
        'DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)'
      )
      .run(uid, friendId, friendId, uid);
    if (result.changes > 0) {
      sendWsEvent(friendId, {type: 'friend:removed', peerId: uid});
      sendWsEvent(uid, {type: 'friend:removed', peerId: friendId});
    }
    res.json({ok: true, removed: result.changes > 0});
  });

  // Chat Conversations Overview (Accepted Friends with Latest Message + Unread Counts)
  app.get('/api/chat/conversations', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const uid = session.userId;
    const blockedIds = getBlockedUserIds(uid);

    const friendsRows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar_color, u.avatar_url, u.is_vip, u.platforms_json, f.created_at as friend_since
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
         WHERE (f.requester_id = ? OR f.addressee_id = ?) AND f.status = 'accepted'`
      )
      .all(uid, uid, uid) as Record<string, unknown>[];

    const lastMsgStmt = db.prepare(
      `SELECT id, sender_id, content, status, created_at
       FROM private_messages
       WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
       ORDER BY created_at DESC
       LIMIT 1`
    );
    const unreadStmt = db.prepare(
      "SELECT COUNT(*) as c FROM private_messages WHERE sender_id = ? AND receiver_id = ? AND status != 'read'"
    );

    const conversations = friendsRows
      .filter((r) => !blockedIds.has(String(r.id)))
      .map((r) => {
        const peerId = String(r.id);
        const last = lastMsgStmt.get(uid, peerId, peerId, uid) as
          | {
              id: string;
              sender_id: string;
              content: string;
              status: string;
              created_at: string;
            }
          | undefined;
        const unread = (unreadStmt.get(peerId, uid) as {c: number}).c;

        return {
          peerId,
          peerUsername: String(r.username),
          peerDisplayName: String(r.display_name),
          peerAvatarColor: String(r.avatar_color),
          peerAvatarUrl: String(r.avatar_url || ''),
          peerIsVip: Boolean(r.is_vip),
          peerPlatforms: parsePlatformsJson(r.platforms_json),
          peerIsOnline: isUserOnline(peerId),
          lastMessageId: last ? last.id : null,
          lastMessage: last ? last.content : '',
          lastMessageSenderId: last ? last.sender_id : null,
          lastMessageStatus: last ? last.status : null,
          lastMessageAt: last ? last.created_at : String(r.friend_since || ''),
          unreadCount: unread,
        };
      })
      .sort((a, b) => b.lastMessageAt.localeCompare(a.lastMessageAt));

    res.json({conversations});
  });

  // Private Chat (Accepted Friends Only + Delivery/Read Receipts + Persistence)
  app.get('/api/messages/:peerId', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const uid = session.userId;
    const peerId = req.params.peerId;
    const blocked = getBlockedUserIds(uid).has(peerId);
    if (blocked) {
      res.status(403).json({error: 'المراسلة محظورة بين الطرفين', errorCode: 'ERR_BLOCKED'});
      return;
    }
    const friendship = db
      .prepare(
        "SELECT 1 FROM friendships WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))"
      )
      .get(uid, peerId, peerId, uid);
    if (!friendship) {
      res.status(403).json({
        error: 'الرسائل الخاصة مسموحة للأصدقاء المقبولين فقط',
        errorCode: 'ERR_FRIENDS_ONLY',
      });
      return;
    }

    // Mark incoming messages as delivered when fetched
    markMessagesDeliveredForUser(uid);

    const rows = db
      .prepare(
        `SELECT * FROM private_messages
         WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
         ORDER BY created_at ASC
         LIMIT 200`
      )
      .all(uid, peerId, peerId, uid) as Record<string, unknown>[];

    res.json({
      messages: rows.map((r) => ({
        id: String(r.id),
        senderId: String(r.sender_id),
        receiverId: String(r.receiver_id),
        content: String(r.content),
        status: String(r.status || 'sent'),
        deliveredAt: String(r.delivered_at || ''),
        readAt: String(r.read_at || ''),
        createdAt: String(r.created_at),
      })),
    });
  });

  app.post('/api/messages/:peerId', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const uid = session.userId;
    const peerId = req.params.peerId;
    const content = String((req.body as Record<string, unknown>).content || '');
    const result = sendPrivateMessage(uid, peerId, content);
    if (result.ok === false) {
      res.status(result.statusCode).json({error: result.error, errorCode: result.errorCode});
      return;
    }
    res.status(201).json(result.message);
  });

  app.post('/api/messages/:peerId/read', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const {updatedIds, readAt} = markConversationRead(session.userId, req.params.peerId);
    res.json({ok: true, updatedIds, readAt});
  });

  // Notifications API
  app.get('/api/notifications', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const uid = session.userId;
    const rows = db
      .prepare(
        `SELECT * FROM user_notifications
         WHERE user_id = ?
         ORDER BY created_at DESC
         LIMIT 40`
      )
      .all(uid) as Record<string, unknown>[];

    const unreadNotifications = (
      db
        .prepare('SELECT COUNT(*) as c FROM user_notifications WHERE user_id = ? AND is_read = 0')
        .get(uid) as {c: number}
    ).c;

    const unreadMessages = (
      db
        .prepare(
          `SELECT COUNT(*) as c
           FROM private_messages m
           JOIN friendships f
             ON f.status = 'accepted'
            AND ((f.requester_id = m.sender_id AND f.addressee_id = m.receiver_id)
              OR (f.requester_id = m.receiver_id AND f.addressee_id = m.sender_id))
           WHERE m.receiver_id = ? AND m.status != 'read'`
        )
        .get(uid) as {c: number}
    ).c;

    const pendingFriendRequests = (
      db
        .prepare("SELECT COUNT(*) as c FROM friendships WHERE addressee_id = ? AND status = 'pending'")
        .get(uid) as {c: number}
    ).c;

    res.json({
      notifications: rows.map((r) => ({
        id: String(r.id),
        actorId: String(r.actor_id || ''),
        type: String(r.type),
        title: String(r.title),
        body: String(r.body),
        refId: String(r.ref_id || ''),
        isRead: Boolean(r.is_read),
        createdAt: String(r.created_at),
      })),
      unreadNotifications,
      unreadMessages,
      pendingFriendRequests,
    });
  });

  app.post('/api/notifications/read', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const notificationId = String((req.body as Record<string, unknown>)?.notificationId || '');
    if (notificationId) {
      db.prepare('UPDATE user_notifications SET is_read = 1 WHERE id = ? AND user_id = ?').run(
        notificationId,
        session.userId
      );
    } else {
      db.prepare('UPDATE user_notifications SET is_read = 1 WHERE user_id = ?').run(session.userId);
    }
    res.json({ok: true});
  });

  // Safety: Block, Unblock & Content Reports
  app.get('/api/blocks', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar_color, u.avatar_url, b.created_at
         FROM user_blocks b
         JOIN users u ON u.id = b.blocked_id
         WHERE b.blocker_id = ?
         ORDER BY b.created_at DESC`
      )
      .all(session.userId) as Record<string, unknown>[];

    res.json({
      blockedUsers: rows.map((r) => ({
        id: String(r.id),
        username: String(r.username),
        displayName: String(r.display_name),
        avatarColor: String(r.avatar_color),
        avatarUrl: String(r.avatar_url || ''),
        blockedAt: String(r.created_at),
      })),
    });
  });

  app.post('/api/users/:id/block', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const targetId = req.params.id;
    if (targetId === session.userId) {
      res.status(400).json({error: 'لا يمكنك حظر نفسك'});
      return;
    }
    db.prepare(
      'INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)'
    ).run(session.userId, targetId, new Date().toISOString());
    db.prepare(
      'DELETE FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)'
    ).run(session.userId, targetId, targetId, session.userId);
    sendWsEvent(targetId, {type: 'friend:removed', peerId: session.userId});
    sendWsEvent(session.userId, {type: 'friend:removed', peerId: targetId});
    res.json({ok: true, blocked: true});
  });

  app.delete('/api/users/:id/block', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    db.prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').run(
      session.userId,
      req.params.id
    );
    res.json({ok: true, blocked: false});
  });

  app.post('/api/reports', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const targetType = String(body.targetType || 'post');
    const targetId = String(body.targetId || '');
    const reason = String(body.reason || 'محتوى مخالف').trim().slice(0, 300);
    if (!targetId) {
      res.status(400).json({error: 'الهدف غير محدد'});
      return;
    }
    const id = `rep-${crypto.randomUUID()}`;
    db.prepare(
      "INSERT INTO content_reports (id, reporter_id, target_type, target_id, reason, status, created_at) VALUES (?, ?, ?, ?, ?, 'open', ?)"
    ).run(id, session.userId, targetType, targetId, reason, new Date().toISOString());
    res.status(201).json({id, ok: true});
  });

  const TRANSLATION_LANGUAGE_NAMES: Record<string, string> = {
    ar: 'Arabic',
    en: 'English',
    fr: 'French',
    es: 'Spanish',
    de: 'German',
    pt: 'Portuguese',
    tr: 'Turkish',
    ja: 'Japanese',
    zh: 'Chinese (Simplified)',
  };

  function detectTextSourceLanguage(text: string): string | null {
    const clean = text
      .replace(/https?:\/\/\S+/gi, ' ')
      .replace(/[@#][A-Za-z0-9_.\-]+/g, ' ')
      .trim();
    const arabicMatches = clean.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || [];
    const kanaMatches = clean.match(/[\u3040-\u30FF]/g) || [];
    const cjkMatches = clean.match(/[\u4E00-\u9FFF]/g) || [];
    const latinMatches = clean.match(/[A-Za-zÀ-ÖØ-öø-ÿğüşöçıİĞÜŞÖÇ]/g) || [];
    const totalLetters =
      arabicMatches.length + kanaMatches.length + cjkMatches.length + latinMatches.length;
    if (totalLetters === 0) return null;

    if (arabicMatches.length >= 2 && arabicMatches.length / totalLetters >= 0.25) {
      return 'ar';
    }
    if (kanaMatches.length >= 2 && kanaMatches.length / totalLetters >= 0.2) {
      return 'ja';
    }
    if (cjkMatches.length >= 2 && cjkMatches.length / totalLetters >= 0.25) {
      return 'zh';
    }
    if (latinMatches.length >= 3) {
      if (/[ğüşöçıİĞÜŞÖÇ]/.test(clean)) return 'tr';
      if (/[ñ¿¡]/.test(clean)) return 'es';
      if (/[ãõ]/.test(clean)) return 'pt';
      if (/[ßä]/.test(clean)) return 'de';
      const lower = ` ${clean.toLowerCase()} `;
      if (
        /[éèêëàâùûîïôœç]/.test(clean) ||
        /\b(avec|pour|dans|chez|qui|est|pas|vous|nous|ce soir|équipe|bonjour|merci)\b/.test(lower)
      ) {
        return 'fr';
      }
      if (
        /\b(the|and|with|for|this|that|anyone|tonight|update|just|looking|thanks|please|game|hello)\b/.test(
          lower
        )
      ) {
        return 'en';
      }
    }
    return null;
  }

  function isValidTranslatedOutput(
    sourceText: string,
    translatedText: string,
    sourceLang: string | null,
    targetLang: string
  ): boolean {
    const trimmed = translatedText.trim();
    if (!trimmed) return false;
    if (/^\[[A-Z]{2,12}\]\s*/.test(trimmed)) {
      const stripped = trimmed.replace(/^\[[A-Z]{2,12}\]\s*/, '').trim();
      if (stripped === sourceText.trim()) return false;
    }
    const arabicCount = (trimmed.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/g) || []).length;
    const latinCount = (trimmed.match(/[A-Za-zÀ-ÖØ-öø-ÿ]/g) || []).length;
    const kanaCount = (trimmed.match(/[\u3040-\u30FF]/g) || []).length;
    const cjkCount = (trimmed.match(/[\u4E00-\u9FFF]/g) || []).length;
    const totalLetters = arabicCount + latinCount + kanaCount + cjkCount;

    if (sourceLang && sourceLang !== targetLang) {
      if (trimmed.toLowerCase() === sourceText.trim().toLowerCase() && totalLetters >= 6) {
        return false;
      }
      if (targetLang === 'ar' && arabicCount === 0 && totalLetters > 0) {
        return false;
      }
      if (sourceLang === 'ar' && targetLang !== 'ar' && totalLetters > 0 && arabicCount / totalLetters > 0.3) {
        return false;
      }
      if (targetLang === 'ja' && kanaCount + cjkCount === 0 && totalLetters > 0) {
        return false;
      }
      if (targetLang === 'zh' && cjkCount === 0 && totalLetters > 0) {
        return false;
      }
    }
    return true;
  }

  // Server-side Translation Proxy (zero API keys shipped inside Android app; strict privacy: only text + targetLang)
  app.post('/api/translate', async (req, res) => {
    const body = (req.body || {}) as Record<string, unknown>;
    const text = String(body.text || '').trim();
    const rawTargetLang = body.targetLang !== undefined ? String(body.targetLang).trim().toLowerCase() : 'ar';
    if (!VALID_LANGUAGES.has(rawTargetLang)) {
      res.status(400).json({
        error: 'لغة الترجمة المطلوبة غير مدعومة',
        errorCode: 'ERR_UNSUPPORTED_LANGUAGE',
      });
      return;
    }
    const targetLang = rawTargetLang;
    if (!text || text.length > 2000) {
      res.status(400).json({
        error: 'النص غير صالح للترجمة',
        errorCode: 'ERR_TRANSLATION_INVALID_TEXT',
      });
      return;
    }

    const hintSourceLang = detectTextSourceLanguage(text);
    if (hintSourceLang && hintSourceLang === targetLang && ['ar', 'ja', 'zh'].includes(targetLang)) {
      res.json({
        translatedText: text,
        originalText: text,
        detectedSourceLang: hintSourceLang,
        targetLang,
        alreadyInTargetLang: true,
      });
      return;
    }

    const targetLanguageLabel = TRANSLATION_LANGUAGE_NAMES[targetLang] || targetLang;
    const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (geminiKey) {
      try {
        const ai = new GoogleGenAI({
          apiKey: geminiKey,
          httpOptions: {
            headers: {
              'User-Agent': 'aistudio-build',
            },
          },
        });
        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents: `Auto-detect the source language of the following text and translate it accurately into ${targetLanguageLabel} (language code: "${targetLang}"). Keep player handles (@username), game titles, and cheat codes untouched. If the text is already written in ${targetLanguageLabel}, return it unchanged and set detectedSourceLang to "${targetLang}". Text:\n\n${text}`,
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                detectedSourceLang: {
                  type: Type.STRING,
                  description: 'ISO 639-1 two-letter language code of the original text, e.g. ar, en, fr, es, de, pt, tr, ja, zh.',
                },
                translatedText: {
                  type: Type.STRING,
                  description: 'The translated text in the requested target language.',
                },
              },
              required: ['detectedSourceLang', 'translatedText'],
            },
          },
        });
        const rawJson = (response.text || '').trim();
        if (rawJson) {
          const parsed = JSON.parse(rawJson) as {
            detectedSourceLang?: unknown;
            translatedText?: unknown;
          };
          const detected = String(parsed.detectedSourceLang || hintSourceLang || '').trim().toLowerCase().slice(0, 8) || null;
          const translated = String(parsed.translatedText || '').trim();
          const hasArabicScript = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
          if (
            detected &&
            detected === targetLang &&
            (!hintSourceLang || hintSourceLang === targetLang) &&
            !(hasArabicScript && targetLang !== 'ar')
          ) {
            res.json({
              translatedText: text,
              originalText: text,
              detectedSourceLang: detected,
              targetLang,
              alreadyInTargetLang: true,
            });
            return;
          }
          if (isValidTranslatedOutput(text, translated, detected || hintSourceLang, targetLang)) {
            res.json({
              translatedText: translated,
              originalText: text,
              detectedSourceLang: detected || hintSourceLang || 'auto',
              targetLang,
              alreadyInTargetLang: false,
            });
            return;
          }
        }
      } catch {
        // Fall through to secondary translation provider or explicit 503 failure
      }
    }

    // Secondary server-side translation upstream (no user/post metadata transmitted)
    const upstreamBase = (
      process.env.FICG_TRANSLATE_UPSTREAM_URL ||
      'https://translate.googleapis.com/translate_a/single'
    ).trim();
    if (upstreamBase) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const isGoogleGtx = upstreamBase.includes('translate_a/single');
        const upstreamRes = isGoogleGtx
          ? await fetch(
              `${upstreamBase}?client=gtx&sl=auto&tl=${encodeURIComponent(targetLang)}&dt=t&q=${encodeURIComponent(text)}`,
              {method: 'GET', signal: controller.signal}
            )
          : await fetch(upstreamBase, {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({text, targetLang}),
              signal: controller.signal,
            });

        if (upstreamRes.ok) {
          const contentType = (upstreamRes.headers.get('content-type') || '').toLowerCase();
          if (contentType.includes('application/json') || contentType.includes('text/javascript')) {
            const data = (await upstreamRes.json()) as unknown;
            let detected: string | null = hintSourceLang;
            let translated = '';

            if (Array.isArray(data)) {
              const segments = Array.isArray(data[0]) ? data[0] : [];
              translated = segments
                .map((seg) => (Array.isArray(seg) && typeof seg[0] === 'string' ? seg[0] : ''))
                .join('')
                .trim();
              if (typeof data[2] === 'string' && data[2].trim()) {
                detected = data[2].trim().toLowerCase().slice(0, 8);
              }
            } else if (data && typeof data === 'object') {
              const obj = data as Record<string, unknown>;
              translated = String(obj.translatedText || '').trim();
              if (typeof obj.detectedSourceLang === 'string' && obj.detectedSourceLang.trim()) {
                detected = obj.detectedSourceLang.trim().toLowerCase().slice(0, 8);
              }
            }

            const effectiveSource = detected || hintSourceLang;
            const hasArabicScript = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(text);
            if (
              effectiveSource &&
              effectiveSource === targetLang &&
              !(hasArabicScript && targetLang !== 'ar')
            ) {
              res.json({
                translatedText: text,
                originalText: text,
                detectedSourceLang: effectiveSource,
                targetLang,
                alreadyInTargetLang: true,
              });
              return;
            }
            if (isValidTranslatedOutput(text, translated, effectiveSource, targetLang)) {
              res.json({
                translatedText: translated,
                originalText: text,
                detectedSourceLang: effectiveSource || 'auto',
                targetLang,
                alreadyInTargetLang: false,
              });
              return;
            }
          }
        }
      } catch {
        // Explicit error returned below; never return untranslated source text as translated
      } finally {
        clearTimeout(timer);
      }
    }

    res.status(503).json({
      error: 'تعذّر إتمام الترجمة حالياً. يرجى المحاولة لاحقاً.',
      errorCode: 'ERR_TRANSLATION_FAILED',
    });
  });

  // Offline News & Game Codes Sync API
  app.get('/api/sync/manifest', (_req, res) => {
    const manifest = db
      .prepare('SELECT * FROM sync_manifest WHERE id = 1')
      .get() as Record<string, unknown>;
    const newsCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM news_articles').get() as {cnt: number}
    ).cnt;
    const codesCount = (
      db.prepare('SELECT COUNT(*) as cnt FROM game_codes').get() as {cnt: number}
    ).cnt;

    res.json({
      releaseVersion: Number(manifest.release_version),
      releaseLabel: String(manifest.release_label),
      lastWeeklyPublishedAt: String(manifest.last_weekly_published_at),
      newsCount,
      codesCount,
    });
  });

  app.get('/api/sync/bundle', (req, res) => {
    const session = extractUserSession(req);
    const followedSet = getFollowedGamesSet(session?.userId);
    const manifest = db
      .prepare('SELECT * FROM sync_manifest WHERE id = 1')
      .get() as Record<string, unknown>;
    const games = (
      db.prepare('SELECT * FROM games ORDER BY sort_order ASC').all() as Record<
        string,
        unknown
      >[]
    ).map((g) => mapGameRow(g, followedSet));
    const news = (
      db
        .prepare('SELECT * FROM news_articles ORDER BY published_at DESC, updated_at DESC')
        .all() as Record<string, unknown>[]
    ).map(mapNewsRow);
    const codes = (
      db.prepare('SELECT * FROM game_codes ORDER BY updated_at DESC').all() as Record<
        string,
        unknown
      >[]
    ).map(mapCodeRow);

    res.json({
      manifest: {
        releaseVersion: Number(manifest.release_version),
        releaseLabel: String(manifest.release_label),
        lastWeeklyPublishedAt: String(manifest.last_weekly_published_at),
      },
      games,
      news,
      codes,
    });
  });

  // Admin First-Run Claim & Verification
  app.get('/api/admin/status', (req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const adminConfig = db
      .prepare('SELECT claimed_passcode_hash FROM admin_config WHERE id = 1')
      .get() as {claimed_passcode_hash: string} | undefined;
    const hasClaimed = Boolean(adminConfig?.claimed_passcode_hash);
    res.json({
      isConfigured: IS_PRODUCTION ? true : Boolean(envPasscode) || hasClaimed,
      isEnvOverride: Boolean(envPasscode),
      isAdminAuthenticated: extractAdminSession(req),
    });
  });

  app.post('/api/admin/claim', (req, res) => {
    if (IS_PRODUCTION) {
      res.status(403).json({
        error: 'تم تعطيل التفعيل الأولي التلقائي للوحة الإدارة في الإنتاج؛ يجب ضبط ADMIN_PASSCODE في إعدادات الخادم',
        errorCode: 'ERR_ADMIN_CLAIM_DISABLED',
      });
      return;
    }

    const clientIp = getClientIp(req);
    const claimRl = consumeRateLimit('admin_claim_ip', clientIp, 5, 15 * 60_000);
    if (!claimRl.allowed) {
      res.setHeader('Retry-After', String(claimRl.retryAfterSec));
      res.status(429).json({
        error: 'تم تجاوز الحد المسموح لمحاولات تفعيل الإدارة',
        errorCode: 'ERR_RATE_LIMITED',
      });
      return;
    }

    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    if (envPasscode) {
      res.status(409).json({error: 'تم ضبط رمز المدير مسبقاً في إعدادات البيئة'});
      return;
    }
    const adminConfig = db
      .prepare('SELECT claimed_passcode_hash FROM admin_config WHERE id = 1')
      .get() as {claimed_passcode_hash: string} | undefined;
    if (adminConfig?.claimed_passcode_hash) {
      res.status(409).json({error: 'تم إعداد رمز المدير مسبقاً'});
      return;
    }

    const bootstrapSecret = (process.env.ADMIN_BOOTSTRAP_SECRET || '').trim();
    if (bootstrapSecret) {
      const providedBootstrap = String(
        req.get('X-Admin-Bootstrap') || (req.body as Record<string, unknown>).bootstrapSecret || ''
      );
      const a = Buffer.from(providedBootstrap);
      const b = Buffer.from(bootstrapSecret);
      if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
        res.status(403).json({error: 'رمز التأسيس السري غير صالح'});
        return;
      }
    }

    const passcode = String((req.body as Record<string, unknown>).passcode || '');
    if (passcode.length < 8 || passcode.length > 100) {
      res.status(400).json({error: 'رمز المدير يجب أن يكون 8 أحرف على الأقل'});
      return;
    }

    const hash = hashSecret(passcode);
    db.prepare('UPDATE admin_config SET claimed_passcode_hash = ?, claimed_at = ? WHERE id = 1').run(
      hash,
      new Date().toISOString()
    );

    const token = signToken({
      userId: 'admin',
      role: 'admin',
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    setSessionCookie(res, 'ficg_admin', token, 24 * 60 * 60);
    res.json({ok: true, adminToken: token});
  });

  app.post('/api/admin/verify', (req, res) => {
    const clientIp = getClientIp(req);
    const totalRl = consumeRateLimit('admin_verify_total_ip', clientIp, 15, 15 * 60_000);
    if (!totalRl.allowed) {
      res.setHeader('Retry-After', String(totalRl.retryAfterSec));
      res.status(429).json({
        error: 'تم إرسال محاولات تحقق كثيرة جداً، يرجى الانتظار قليلاً',
        errorCode: 'ERR_RATE_LIMITED',
      });
      return;
    }

    const failRl = inspectRateLimit('admin_verify_fail_ip', clientIp, 5, 15 * 60_000);
    if (!failRl.allowed) {
      res.setHeader('Retry-After', String(failRl.retryAfterSec));
      res.status(429).json({
        error: 'تم إيقاف محاولات التحقق الإداري مؤقتاً بسبب كثرة المحاولات الخاطئة',
        errorCode: 'ERR_RATE_LIMITED',
      });
      return;
    }

    const passcode = String((req.body as Record<string, unknown>).passcode || '');
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

    let authorized = false;
    if (envPasscode) {
      if (passcode.length > 0) {
        const a = Buffer.from(passcode);
        const b = Buffer.from(envPasscode);
        authorized = a.length === b.length && crypto.timingSafeEqual(a, b);
      }
    } else if (!IS_PRODUCTION) {
      const adminConfig = db
        .prepare('SELECT claimed_passcode_hash FROM admin_config WHERE id = 1')
        .get() as {claimed_passcode_hash: string} | undefined;
      if (adminConfig?.claimed_passcode_hash) {
        authorized = verifySecret(passcode, adminConfig.claimed_passcode_hash);
      }
    }

    if (!authorized) {
      recordRateHit('admin_verify_fail_ip', clientIp, 15 * 60_000);
      res.status(401).json({error: 'رمز المدير غير صحيح'});
      return;
    }

    clearRateLimit('admin_verify_fail_ip', clientIp);

    const token = signToken({
      userId: 'admin',
      role: 'admin',
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    setSessionCookie(res, 'ficg_admin', token, 24 * 60 * 60);
    res.json({ok: true, adminToken: token});
  });

  app.post('/api/admin/logout', (_req, res) => {
    clearSessionCookie(res, 'ficg_admin');
    res.json({ok: true});
  });

  function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
    if (!extractAdminSession(req)) {
      res.status(403).json({error: 'صلاحيات المدير مطلوبة لتنفيذ هذا الإجراء'});
      return;
    }
    next();
  }

  // Admin: Extensible Games Catalog Creation
  app.post('/api/admin/games', requireAdmin, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const name = String(body.name || '').trim().slice(0, 60);
    const rawSlug = String(body.slug || name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9-]+/g, '-')
      .replace(/^-+|-+$/g, '');
    const id = String(body.id || rawSlug.replace(/-/g, '')).slice(0, 32);
    const genre = String(body.genre || 'أكشن').trim().slice(0, 50);
    const category = String(body.category || 'Action').trim().slice(0, 30);
    const description = String(body.description || '').trim().slice(0, 300);
    const developer = String(body.developer || '').trim().slice(0, 60);
    const latestUpdateNote = String(body.latestUpdateNote || '').trim().slice(0, 140);
    const coverImage =
      sanitizeUrl(String(body.coverImage || '')) ||
      '/src/assets/images/game_royale_dropzone_1795906642893.jpg';

    if (name.length < 2 || !rawSlug || !id) {
      res.status(400).json({error: 'اسم اللعبة ومعرّف القسم مطلوبان'});
      return;
    }

    const exists = db.prepare('SELECT id FROM games WHERE id = ? OR slug = ?').get(id, rawSlug);
    if (exists) {
      res.status(409).json({error: 'قسم اللعبة موجود مسبقاً'});
      return;
    }

    const maxOrder = (
      db.prepare('SELECT COALESCE(MAX(sort_order), 0) as m FROM games').get() as {m: number}
    ).m;
    db.prepare(
      `INSERT INTO games
        (id, slug, name, genre, category, description, developer, latest_update_note, followers_count, cover_image, is_popular, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, 1, ?)`
    ).run(id, rawSlug, name, genre, category, description, developer, latestUpdateNote, coverImage, maxOrder + 1);

    const manifest = bumpManifest();
    res.status(201).json({id, slug: rawSlug, manifest});
  });

  // Admin: Moderation Reports Queue & Actions
  app.get('/api/admin/reports', requireAdmin, (_req, res) => {
    const rows = db
      .prepare(
        `SELECT r.*, u.username as reporter_username
         FROM content_reports r
         LEFT JOIN users u ON u.id = r.reporter_id
         ORDER BY r.created_at DESC
         LIMIT 50`
      )
      .all() as Record<string, unknown>[];

    const reports = rows.map((r) => {
      const targetType = String(r.target_type);
      const targetId = String(r.target_id);
      let targetPreview = '';
      if (targetType === 'post') {
        const p = db
          .prepare('SELECT content, moderation_status FROM community_posts WHERE id = ?')
          .get(targetId) as {content: string; moderation_status: string} | undefined;
        targetPreview = p ? `[${p.moderation_status}] ${p.content.slice(0, 90)}` : '(removed)';
      } else if (targetType === 'video') {
        const v = db
          .prepare('SELECT title, moderation_status FROM short_videos WHERE id = ?')
          .get(targetId) as {title: string; moderation_status: string} | undefined;
        targetPreview = v ? `[${v.moderation_status}] ${v.title.slice(0, 90)}` : '(removed)';
      } else if (targetType === 'message') {
        const m = db
          .prepare('SELECT content, sender_id FROM private_messages WHERE id = ?')
          .get(targetId) as {content: string; sender_id: string} | undefined;
        targetPreview = m ? `[DM from ${m.sender_id}] ${m.content.slice(0, 90)}` : '(removed)';
      } else if (targetType === 'user') {
        const u = db
          .prepare('SELECT username, display_name FROM users WHERE id = ?')
          .get(targetId) as {username: string; display_name: string} | undefined;
        targetPreview = u ? `@${u.username} (${u.display_name})` : '(removed)';
      }
      return {
        id: String(r.id),
        reporterUsername: String(r.reporter_username || r.reporter_id),
        targetType,
        targetId,
        targetPreview,
        reason: String(r.reason),
        status: String(r.status || 'open'),
        createdAt: String(r.created_at),
      };
    });
    res.json({reports});
  });

  app.post('/api/admin/moderate', requireAdmin, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const reportId = String(body.reportId || '');
    const targetType = String(body.targetType || '');
    const targetId = String(body.targetId || '');
    const action = String(body.action || 'hide'); // 'hide' | 'restore' | 'dismiss'

    if (action === 'hide' || action === 'restore') {
      const nextStatus = action === 'hide' ? 'hidden' : 'active';
      if (targetType === 'post' && targetId) {
        db.prepare('UPDATE community_posts SET moderation_status = ? WHERE id = ?').run(
          nextStatus,
          targetId
        );
      } else if (targetType === 'video' && targetId) {
        db.prepare('UPDATE short_videos SET moderation_status = ? WHERE id = ?').run(
          nextStatus,
          targetId
        );
      }
    }

    if (reportId) {
      db.prepare('UPDATE content_reports SET status = ? WHERE id = ?').run(
        action === 'dismiss' ? 'dismissed' : 'resolved',
        reportId
      );
    }

    res.json({ok: true});
  });

  // Admin: Server-Side VIP Verification / Grant Hook (no client-side bypass possible)
  app.post('/api/admin/vip/grant', requireAdmin, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const identifier = String(body.username || body.userId || '').trim().toLowerCase();
    const planCode = String(body.planCode || 'vip_monthly');
    const revoke = Boolean(body.revoke);
    const plan = VIP_PLANS.find((p) => p.code === planCode) || VIP_PLANS[0];

    const userRow = db
      .prepare('SELECT id, username FROM users WHERE id = ? OR lower(username) = ? OR lower(email) = ?')
      .get(identifier, identifier, identifier) as {id: string; username: string} | undefined;
    if (!userRow) {
      res.status(404).json({error: 'اللاعب غير موجود'});
      return;
    }

    if (revoke) {
      db.prepare("UPDATE vip_subscriptions SET status = 'revoked' WHERE user_id = ?").run(
        userRow.id
      );
    } else {
      const now = new Date();
      const expires = new Date(now.getTime() + plan.durationDays * 24 * 60 * 60 * 1000);
      db.prepare("UPDATE vip_subscriptions SET status = 'superseded' WHERE user_id = ? AND status = 'active'").run(
        userRow.id
      );
      db.prepare(
        `INSERT INTO vip_subscriptions
          (id, user_id, plan_code, status, provider, starts_at, expires_at, verified_at, created_at)
         VALUES (?, ?, ?, 'active', 'admin_verified', ?, ?, ?, ?)`
      ).run(
        `sub-${crypto.randomUUID()}`,
        userRow.id,
        plan.code,
        now.toISOString(),
        expires.toISOString(),
        now.toISOString(),
        now.toISOString()
      );
    }

    const verified = resolveServerVerifiedVip(userRow.id);
    res.json({ok: true, userId: userRow.id, username: userRow.username, ...verified});
  });

  app.post('/api/admin/news', requireAdmin, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const title = String(body.title || '').trim();
    const summary = String(body.summary || '').trim();
    const gameId = String(body.gameId || 'gta6').trim();
    const category = String(body.category || 'أخبار رسمية').trim();
    const credibility = String(body.credibility || 'مؤكد رسمياً').trim();
    const source = String(body.source || 'إدارة FICG').trim();
    const imageUrl =
      sanitizeUrl(String(body.imageUrl || '')) ||
      '/src/assets/images/hero_vice_sunset_1795272301879.jpg';
    const fullText = String(body.fullText || summary).trim();

    if (title.length < 4 || summary.length < 10) {
      res.status(400).json({error: 'يرجى كتابة عنوان وملخص مناسبين للخبر'});
      return;
    }

    const id = `news-${crypto.randomUUID()}`;
    const today = new Date().toISOString().slice(0, 10);
    db.prepare(
      `INSERT INTO news_articles
        (id, game_id, title, summary, category, credibility, image_url, source, published_at, updated_at, is_trending, key_facts_json, full_content_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      gameId,
      title,
      summary,
      category,
      credibility,
      imageUrl,
      source,
      today,
      today,
      body.isTrending ? 1 : 0,
      JSON.stringify([summary]),
      JSON.stringify(fullText.split('\n').filter(Boolean))
    );

    const manifest = bumpManifest();
    res.status(201).json({id, manifest});
  });

  app.put('/api/admin/news/:id', requireAdmin, (req, res) => {
    const {id} = req.params;
    const existing = db.prepare('SELECT id FROM news_articles WHERE id = ?').get(id);
    if (!existing) {
      res.status(404).json({error: 'الخبر غير موجود'});
      return;
    }

    const body = req.body as Record<string, unknown>;
    const title = String(body.title || '').trim();
    const summary = String(body.summary || '').trim();
    const gameId = String(body.gameId || 'gta6').trim();
    const category = String(body.category || 'أخبار رسمية').trim();
    const today = new Date().toISOString().slice(0, 10);

    if (title.length < 4 || summary.length < 10) {
      res.status(400).json({error: 'العنوان والملخص مطلوبان'});
      return;
    }

    db.prepare(
      `UPDATE news_articles
       SET game_id = ?, title = ?, summary = ?, category = ?, updated_at = ?, is_trending = ?
       WHERE id = ?`
    ).run(gameId, title, summary, category, today, body.isTrending ? 1 : 0, id);

    const manifest = bumpManifest();
    res.json({ok: true, manifest});
  });

  app.delete('/api/admin/news/:id', requireAdmin, (req, res) => {
    const {id} = req.params;
    db.prepare('DELETE FROM news_articles WHERE id = ?').run(id);
    const manifest = bumpManifest();
    res.json({ok: true, manifest});
  });

  app.post('/api/admin/codes', requireAdmin, (req, res) => {
    const body = req.body as Record<string, unknown>;
    const gameId = String(body.gameId || 'gta6').trim();
    const title = String(body.title || '').trim();
    const effect = String(body.effect || '').trim();
    const category = String(body.category || 'القدرات والصحة').trim();
    const status = String(body.status || 'مؤكد').trim();
    const pcCode = String(body.pcCode || '').trim();
    const mobileCode = String(body.mobileCode || pcCode).trim();
    const ps5 = Array.isArray(body.ps5)
      ? body.ps5.map(String)
      : String(body.ps5 || pcCode).split(/\s+/).filter(Boolean);
    const xbox = Array.isArray(body.xbox)
      ? body.xbox.map(String)
      : String(body.xbox || pcCode).split(/\s+/).filter(Boolean);
    const note = body.note ? String(body.note).trim() : null;

    if (title.length < 3 || effect.length < 5 || !pcCode) {
      res.status(400).json({error: 'يرجى إدخال اسم الكود والتأثير وقيمة الكود'});
      return;
    }

    const id = `code-${crypto.randomUUID()}`;
    const today = new Date().toISOString().slice(0, 10);
    db.prepare(
      `INSERT INTO game_codes
        (id, game_id, title, effect, category, status, ps5_json, xbox_json, pc_code, mobile_code, note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      gameId,
      title,
      effect,
      category,
      status,
      JSON.stringify(ps5),
      JSON.stringify(xbox),
      pcCode,
      mobileCode,
      note,
      today
    );

    const manifest = bumpManifest();
    res.status(201).json({id, manifest});
  });

  app.delete('/api/admin/codes/:id', requireAdmin, (req, res) => {
    const {id} = req.params;
    db.prepare('DELETE FROM game_codes WHERE id = ?').run(id);
    const manifest = bumpManifest();
    res.json({ok: true, manifest});
  });

  app.post('/api/admin/publish-weekly', requireAdmin, (req, res) => {
    const label = String((req.body as Record<string, unknown>).releaseLabel || '').trim();
    const manifest = bumpManifest(label || undefined);
    res.json({ok: true, manifest});
  });

  // Register extended platform APIs (Stories, Business Marketplace, Gamification, Communities, Live Rooms, Knowledge Hub, FICG AI, Security)
  registerExtendedRoutes(app, {
    extractUserSession,
    extractAdminSession,
    sendWsEvent,
    createNotification,
    getBlockedUserIds,
    canViewUserContent,
    sanitizeUrl,
    parsePlatformsJson,
    hashSecret,
    verifySecret,
    signToken,
    setSessionCookie,
    revokeUserSockets,
    sanitizeUser,
    isRowMinor,
    getClientIp,
    checkPasswordChangeRateLimit,
  });

  // Return explicit JSON 404 for unknown API paths instead of falling through to SPA HTML
  app.all('/api/*', (req, res) => {
    res.status(404).json({
      error: `نقطة النهاية غير متوفرة: ${req.method} ${req.path}`,
      errorCode: 'ERR_ENDPOINT_NOT_FOUND',
      path: req.path,
    });
  });

  // Frontend Vite / Static Production Serving
  if (process.env.NODE_ENV !== 'production') {
    const {createServer: createViteServer} = await import('vite');
    const vite = await createViteServer({
      server: {middlewareMode: true},
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexFile = path.join(distDir, 'index.html');
      if (fs.existsSync(indexFile)) {
        res.sendFile(indexFile);
      } else {
        res.status(404).send('Build not found');
      }
    });
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({server: httpServer, path: '/ws/chat'});

  wss.on('connection', (ws, req) => {
    let authedUserId: string | null = null;
    let authedSession: SessionPayload | null = null;
    let joinedLiveRoomId: string | null = null;

    const detachSocketState = () => {
      if (joinedLiveRoomId && liveRoomSockets.has(joinedLiveRoomId)) {
        liveRoomSockets.get(joinedLiveRoomId)?.delete(ws);
      }
      joinedLiveRoomId = null;
      if (!authedUserId) return;
      const uid = authedUserId;
      authedUserId = null;
      authedSession = null;
      const sockets = activeUserSockets.get(uid);
      if (sockets && sockets.delete(ws)) {
        if (sockets.size === 0) {
          activeUserSockets.delete(uid);
          broadcastPresenceToFriends(uid, false);
        }
      }
    };

    const rejectRevokedSocket = (errorCode = 'ERR_SESSION_REVOKED') => {
      detachSocketState();
      if (ws.readyState === WebSocket.OPEN) {
        try {
          ws.send(
            JSON.stringify({
              type: 'chat:error',
              error: 'انتهت صلاحية الجلسة أو تم إبطالها',
              errorCode,
            })
          );
          ws.close(4001, 'Session revoked or unauthorized');
        } catch {
          // Ignore close error
        }
      }
    };

    const registerAuthenticatedUser = (session: SessionPayload) => {
      const userId = session.userId;
      const tv = typeof session.tv === 'number' ? session.tv : 1;
      socketSessionMeta.set(ws, {userId, sid: session.sid, tv});
      authedSession = session;
      if (authedUserId === userId) return;
      authedUserId = userId;
      let sockets = activeUserSockets.get(userId);
      const wasOffline = !sockets || sockets.size === 0;
      if (!sockets) {
        sockets = new Set<WebSocket>();
        activeUserSockets.set(userId, sockets);
      }
      sockets.add(ws);
      ws.send(JSON.stringify({type: 'ws:connected', userId}));
      markMessagesDeliveredForUser(userId);
      if (wasOffline) {
        broadcastPresenceToFriends(userId, true);
      }
    };

    try {
      const authHeader = req.headers.authorization;
      const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
      const cookies = parseCookies(req.headers.cookie);
      // Never accept ?token= from WebSocket URL query string to avoid leaking tokens in proxy/access logs.
      const tokenToVerify = bearerToken || cookies.ficg_session || '';
      if (tokenToVerify) {
        const session = validateSessionPayload(verifyToken(tokenToVerify));
        if (!session?.userId) {
          rejectRevokedSocket('ERR_INVALID_LOGIN');
          return;
        }
        registerAuthenticatedUser(session);
      }
    } catch {
      // Wait for explicit auth frame
    }

    ws.on('message', (rawData) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(String(rawData)) as Record<string, unknown>;
      } catch {
        return;
      }
      const type = String(msg.type || '');

      if (type === 'auth') {
        const session = validateSessionPayload(verifyToken(String(msg.token || '')));
        if (!session?.userId) {
          rejectRevokedSocket('ERR_INVALID_LOGIN');
          return;
        }
        registerAuthenticatedUser(session);
        return;
      }

      if (authedSession) {
        const stillValid = validateSessionPayload(authedSession);
        if (!stillValid) {
          rejectRevokedSocket('ERR_SESSION_REVOKED');
          return;
        }
      }

      if (type === 'ping') {
        ws.send(JSON.stringify({type: 'pong'}));
        return;
      }

      if (!authedUserId) {
        ws.send(JSON.stringify({type: 'chat:error', error: 'Authentication required', errorCode: 'ERR_INVALID_LOGIN'}));
        return;
      }

      if (type === 'live:join') {
        const roomId = String(msg.roomId || '').trim();
        if (!roomId) return;
        const u = db.prepare('SELECT is_minor, account_type FROM users WHERE id = ?').get(authedUserId) as
          | {is_minor: number; account_type: string}
          | undefined;
        if (u && (u.is_minor === 1 || u.account_type === 'child')) {
          ws.send(JSON.stringify({type: 'live:error', error: 'الغرف المباشرة مقيدة لحسابات الأطفال'}));
          return;
        }
        if (joinedLiveRoomId && liveRoomSockets.has(joinedLiveRoomId)) {
          liveRoomSockets.get(joinedLiveRoomId)?.delete(ws);
        }
        joinedLiveRoomId = roomId;
        let roomSet = liveRoomSockets.get(roomId);
        if (!roomSet) {
          roomSet = new Set<WebSocket>();
          liveRoomSockets.set(roomId, roomSet);
        }
        roomSet.add(ws);
        ws.send(JSON.stringify({type: 'live:joined', roomId}));
        return;
      }

      if (type === 'live:message') {
        const roomId = String(msg.roomId || joinedLiveRoomId || '').trim();
        const content = String(msg.content || '').trim().slice(0, 300);
        if (!roomId || !content) return;
        const part = db
          .prepare('SELECT is_muted, is_banned FROM live_room_participants WHERE room_id = ? AND user_id = ?')
          .get(roomId, authedUserId) as {is_muted: number; is_banned: number} | undefined;
        if (!part || part.is_banned || part.is_muted) {
          ws.send(JSON.stringify({type: 'live:error', error: 'لا يمكنك الإرسال في هذه الغرفة'}));
          return;
        }
        const sender = db
          .prepare('SELECT username, display_name FROM users WHERE id = ?')
          .get(authedUserId) as {username: string; display_name: string} | undefined;
        const mid = `rmsg-${crypto.randomUUID()}`;
        const createdAt = new Date().toISOString();
        db.prepare('INSERT INTO live_room_messages (id, room_id, sender_id, content, created_at) VALUES (?, ?, ?, ?, ?)').run(
          mid,
          roomId,
          authedUserId,
          content,
          createdAt
        );
        const senderName = sender?.display_name || sender?.username || 'Player';
        const out = JSON.stringify({
          type: 'live:message',
          roomId,
          message: {
            id: mid,
            roomId,
            room_id: roomId,
            sender_id: authedUserId,
            senderId: authedUserId,
            username: sender?.username || '',
            display_name: sender?.display_name || senderName,
            senderName,
            content,
            created_at: createdAt,
            createdAt,
          },
        });
        for (const s of liveRoomSockets.get(roomId) || []) {
          if (s.readyState === WebSocket.OPEN) s.send(out);
        }
        return;
      }

      if (type === 'chat:send') {
        const peerId = String(msg.peerId || '').trim();
        const content = String(msg.content || '');
        const clientTempId = msg.clientTempId ? String(msg.clientTempId) : undefined;
        const result = sendPrivateMessage(authedUserId, peerId, content);
        if (result.ok === false) {
          ws.send(
            JSON.stringify({
              type: 'chat:error',
              error: result.error,
              errorCode: result.errorCode,
              clientTempId,
            })
          );
        }
        return;
      }

      if (type === 'chat:read') {
        const peerId = String(msg.peerId || '').trim();
        if (peerId) {
          markConversationRead(authedUserId, peerId);
        }
        return;
      }

      if (type === 'chat:typing') {
        const peerId = String(msg.peerId || '').trim();
        const isTyping = Boolean(msg.isTyping);
        if (!peerId) return;
        if (getBlockedUserIds(authedUserId).has(peerId)) return;
        const friendship = db
          .prepare(
            "SELECT 1 FROM friendships WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))"
          )
          .get(authedUserId, peerId, peerId, authedUserId);
        if (friendship) {
          sendWsEvent(peerId, {
            type: 'chat:typing',
            fromUserId: authedUserId,
            isTyping,
          });
        }
      }
    });

    ws.on('close', () => {
      detachSocketState();
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`FICG server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
