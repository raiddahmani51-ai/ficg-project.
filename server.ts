import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import {GoogleGenAI} from '@google/genai';
import {db, releasesDir, uploadsDir} from './server/db.ts';
import {COUNTRIES} from './server/seedData.ts';

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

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

function extractUserSession(req: express.Request): SessionPayload | null {
  const authHeader = req.get('Authorization');
  if (authHeader?.startsWith('Bearer ')) {
    const payload = verifyToken(authHeader.slice(7).trim());
    if (payload) return payload;
  }
  const cookies = parseCookies(req.headers.cookie);
  if (cookies.ficg_session) {
    return verifyToken(cookies.ficg_session);
  }
  return null;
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
  created_at: string;
}

function sanitizeUser(row: DbUserRow) {
  let platforms: string[] = [];
  try {
    platforms = JSON.parse(row.platforms_json);
  } catch {
    platforms = ['Mobile'];
  }
  return {
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    email: row.email,
    role: row.role,
    countryCode: row.country_code,
    countryName: row.country_name,
    regionState: row.region_state,
    language: row.language,
    platforms,
    isMinor: Boolean(row.is_minor),
    isVip: Boolean(row.is_vip),
    avatarColor: row.avatar_color,
    bio: row.bio,
    allowDmFrom: row.allow_dm_from,
    createdAt: row.created_at,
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
  app.use(express.json({limit: '18mb'}));

  // Safe static serving for user-uploaded images & videos (strict nosniff)
  app.use('/uploads', (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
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
      versionName: '2.0.0',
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

  // CSRF check for mutating requests
  app.use('/api', (req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      if (!checkOriginOrCustomHeader(req)) {
        res.status(403).json({error: 'Forbidden origin'});
        return;
      }
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({status: 'ok', app: 'Face Intel Community Gaming (FICG)'});
  });

  // Countries metadata
  app.get('/api/countries', (_req, res) => {
    res.json({countries: COUNTRIES});
  });

  // Auth Routes
  app.post('/api/auth/register', (req, res) => {
    const body = req.body as Record<string, unknown>;
    const username = String(body.username || '').trim();
    const displayName = String(body.displayName || username).trim();
    const email = String(body.email || '').trim().toLowerCase();
    const password = String(body.password || '');
    const countryCode = String(body.countryCode || 'DZ').toUpperCase();
    const regionState = String(body.regionState || '').trim().slice(0, 60);
    const language = VALID_LANGUAGES.has(String(body.language))
      ? String(body.language)
      : 'ar';
    const isMinor = Boolean(body.isMinor);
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

    try {
      db.prepare(
        `INSERT INTO users
          (id, username, display_name, email, password_hash, role, country_code, country_name, region_state, language, platforms_json, is_minor, is_vip, avatar_color, bio, allow_dm_from, created_at)
         VALUES (?, ?, ?, ?, ?, 'user', ?, ?, ?, ?, ?, ?, 0, ?, '', 'friends', ?)`
      ).run(
        id,
        username,
        displayName || username,
        email,
        passwordHash,
        country.code,
        country.nameAr,
        regionState,
        language,
        JSON.stringify(finalPlatforms),
        isMinor ? 1 : 0,
        avatarColor,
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
    const body = req.body as Record<string, unknown>;
    const identifier = String(body.identifier || body.email || '').trim().toLowerCase();
    const password = String(body.password || '');

    if (!identifier || !password) {
      res.status(400).json({
        error: 'يرجى إدخال البريد/اسم المستخدم وكلمة المرور',
        errorCode: 'ERR_MISSING_CREDENTIALS',
      });
      return;
    }

    const userRow = db
      .prepare('SELECT * FROM users WHERE lower(email) = ? OR lower(username) = ?')
      .get(identifier, identifier) as unknown as DbUserRow | undefined;

    if (!userRow || !verifySecret(password, userRow.password_hash)) {
      res.status(401).json({
        error: 'بيانات الدخول غير صحيحة',
        errorCode: 'ERR_INVALID_LOGIN',
      });
      return;
    }

    const token = signToken({
      userId: userRow.id,
      role: userRow.role,
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
    });
    setSessionCookie(res, 'ficg_session', token, 7 * 24 * 60 * 60);
    res.json({user: sanitizeUser(userRow), token});
  });

  app.post('/api/auth/logout', (_req, res) => {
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
      .get(session.userId) as unknown as DbUserRow | undefined;
    if (!existing) {
      res.status(404).json({
        error: 'الحساب غير موجود',
        errorCode: 'ERR_SERVER_SAVE_FAILED',
      });
      return;
    }

    const displayName = String(body.displayName || existing.display_name).trim().slice(0, 40);
    const countryCode = String(body.countryCode || existing.country_code).toUpperCase();
    const country = COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0];
    const regionState = String(
      body.regionState !== undefined ? body.regionState : existing.region_state
    )
      .trim()
      .slice(0, 60);
    const language = VALID_LANGUAGES.has(String(body.language))
      ? String(body.language)
      : existing.language;
    const bio = String(body.bio !== undefined ? body.bio : existing.bio)
      .trim()
      .slice(0, 200);
    const allowDmFrom =
      body.allowDmFrom === 'everyone' && !existing.is_minor ? 'everyone' : 'friends';

    let platformsJson = existing.platforms_json;
    if (Array.isArray(body.platforms)) {
      const valid = body.platforms.map(String).filter((p) => VALID_PLATFORMS.has(p));
      if (valid.length > 0) platformsJson = JSON.stringify(valid);
    }

    db.prepare(
      `UPDATE users
       SET display_name = ?, country_code = ?, country_name = ?, region_state = ?, language = ?, platforms_json = ?, bio = ?, allow_dm_from = ?
       WHERE id = ?`
    ).run(
      displayName || existing.username,
      country.code,
      country.nameAr,
      regionState,
      language,
      platformsJson,
      bio,
      allowDmFrom,
      session.userId
    );

    const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as unknown as DbUserRow;
    res.json({user: sanitizeUser(updated)});
  });

  // Home Discovery Feed (Country, Neighbors, World, Popular Games, Trending, Friend Suggestions)
  app.get('/api/home', (req, res) => {
    const countryCode = String(req.query.country || 'DZ').toUpperCase();
    const country = COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0];
    const session = extractUserSession(req);

    const games = db
      .prepare('SELECT * FROM games ORDER BY sort_order ASC')
      .all() as Record<string, unknown>[];

    const trendingNews = (
      db
        .prepare('SELECT * FROM news_articles WHERE is_trending = 1 ORDER BY updated_at DESC LIMIT 4')
        .all() as Record<string, unknown>[]
    ).map(mapNewsRow);

    // Friend suggestions strictly by country or neighboring countries (NO exact location/coordinates exposed)
    const allowedCodes = [country.code, ...country.neighbors];
    const placeholders = allowedCodes.map(() => '?').join(',');
    const excludeId = session?.userId || '';
    const suggestedRows = db
      .prepare(
        `SELECT id, username, display_name, country_code, country_name, region_state, platforms_json, is_vip, avatar_color, bio
         FROM users
         WHERE country_code IN (${placeholders}) AND id != ?
         ORDER BY CASE WHEN country_code = ? THEN 0 ELSE 1 END, created_at DESC
         LIMIT 8`
      )
      .all(...allowedCodes, excludeId, country.code) as Record<string, unknown>[];

    const friendSuggestions = suggestedRows.map((r) => ({
      id: String(r.id),
      username: String(r.username),
      displayName: String(r.display_name),
      countryCode: String(r.country_code),
      countryName: String(r.country_name),
      regionState: String(r.region_state || ''),
      platforms: JSON.parse(String(r.platforms_json || '[]')) as string[],
      isVip: Boolean(r.is_vip),
      avatarColor: String(r.avatar_color),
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
      games: games.map((g) => ({
        id: String(g.id),
        slug: String(g.slug),
        name: String(g.name),
        genre: String(g.genre),
        coverImage: String(g.cover_image),
        isPopular: Boolean(g.is_popular),
      })),
      trendingNews,
      friendSuggestions,
      communities: countryCounts.map((c) => ({
        countryCode: String(c.country_code),
        countryName: String(c.country_name),
        membersCount: Number(c.members_count),
      })),
    });
  });

  // Community Posts with Country / Neighboring Countries / World Scope
  app.get('/api/posts', (req, res) => {
    const scope = String(req.query.scope || 'world');
    const countryCode = String(req.query.country || 'DZ').toUpperCase();
    const gameId = String(req.query.gameId || 'all');
    const trendingOnly = req.query.trending === '1';

    const country = COUNTRIES.find((c) => c.code === countryCode) || COUNTRIES[0];
    const whereClauses: string[] = [];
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

    const whereSql = whereClauses.length > 0 ? `WHERE ${whereClauses.join(' AND ')}` : '';
    const rows = db
      .prepare(
        `SELECT p.*, u.username, u.display_name, u.avatar_color, u.is_vip, u.platforms_json, u.country_name, g.name as game_name
         FROM community_posts p
         JOIN users u ON u.id = p.author_id
         LEFT JOIN games g ON g.id = p.game_id
         ${whereSql}
         ORDER BY p.created_at DESC
         LIMIT 50`
      )
      .all(...params) as Record<string, unknown>[];

    res.json({
      posts: rows.map((r) => ({
        id: String(r.id),
        authorId: String(r.author_id),
        authorUsername: String(r.username),
        authorDisplayName: String(r.display_name),
        authorAvatarColor: String(r.avatar_color),
        authorIsVip: Boolean(r.is_vip),
        authorPlatforms: JSON.parse(String(r.platforms_json || '[]')) as string[],
        gameId: String(r.game_id),
        gameName: String(r.game_name || r.game_id),
        countryCode: String(r.country_code),
        countryName: String(r.country_name || ''),
        regionState: String(r.region_state || ''),
        content: String(r.content),
        mediaUrl: String(r.media_url || ''),
        mediaType: String(r.media_type || 'none'),
        isTrending: Boolean(r.is_trending),
        likesCount: Number(r.likes_count),
        commentsCount: Number(r.comments_count),
        createdAt: String(r.created_at),
      })),
    });
  });

  app.post('/api/posts', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول لنشر منشور في المجتمع'});
      return;
    }

    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as
      | DbUserRow
      | undefined;
    if (!user) {
      res.status(401).json({error: 'المستخدم غير موجود'});
      return;
    }

    const body = req.body as Record<string, unknown>;
    const content = String(body.content || '').trim();
    const gameId = String(body.gameId || 'gta6');
    const mediaUrl = sanitizeUrl(String(body.mediaUrl || ''));

    if (content.length < 3 || content.length > 1000) {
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

    db.prepare(
      `INSERT INTO community_posts
        (id, author_id, game_id, country_code, region_state, content, media_url, media_type, is_trending, likes_count, comments_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)`
    ).run(
      id,
      user.id,
      gameId,
      user.country_code,
      user.region_state,
      content,
      mediaUrl,
      mediaUrl ? (/\.(mp4|webm)$/i.test(mediaUrl) ? 'video' : 'image') : 'none',
      now
    );

    res.status(201).json({id, createdAt: now});
  });

  // Media Upload (Images & Videos for Android / Web without exposing secrets)
  app.post('/api/media/upload', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول لرفع الوسائط', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const mimeType = String(body.mimeType || '').toLowerCase();
    const base64Data = String(body.base64 || '');

    const extMap: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/jpg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
      'video/mp4': 'mp4',
      'video/webm': 'webm',
    };
    const ext = extMap[mimeType];
    if (!ext || !base64Data) {
      res.status(400).json({error: 'صيغة الملف غير مدعومة'});
      return;
    }

    const cleanBase64 = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(cleanBase64, 'base64');
    if (buffer.length === 0 || buffer.length > 15 * 1024 * 1024) {
      res.status(400).json({error: 'حجم الملف غير صالح (الحد الأقصى 15 ميجابايت)'});
      return;
    }

    const filename = `${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(uploadsDir, filename), buffer);
    res.status(201).json({
      url: `/uploads/${filename}`,
      mediaType: mimeType.startsWith('video/') ? 'video' : 'image',
    });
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
      .prepare('SELECT id, likes_count FROM community_posts WHERE id = ?')
      .get(postId) as {id: string; likes_count: number} | undefined;
    if (!post) {
      res.status(404).json({error: 'المنشور غير موجود'});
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
      liked = true;
    }
    const updated = db
      .prepare('SELECT likes_count FROM community_posts WHERE id = ?')
      .get(postId) as {likes_count: number};
    res.json({liked, likesCount: updated.likes_count});
  });

  // Post Comments & Replies
  app.get('/api/posts/:id/comments', (req, res) => {
    const postId = req.params.id;
    const rows = db
      .prepare(
        `SELECT c.*, u.username, u.display_name, u.avatar_color, u.is_vip
         FROM post_comments c
         JOIN users u ON u.id = c.author_id
         WHERE c.post_id = ?
         ORDER BY c.created_at ASC`
      )
      .all(postId) as Record<string, unknown>[];
    res.json({
      comments: rows.map((r) => ({
        id: String(r.id),
        postId: String(r.post_id),
        authorId: String(r.author_id),
        authorUsername: String(r.username),
        authorDisplayName: String(r.display_name),
        authorAvatarColor: String(r.avatar_color),
        authorIsVip: Boolean(r.is_vip),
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
    const post = db.prepare('SELECT id FROM community_posts WHERE id = ?').get(postId);
    if (!post) {
      res.status(404).json({error: 'المنشور غير موجود'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const content = String(body.content || '').trim();
    const parentId = body.parentId ? String(body.parentId) : null;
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
    res.status(201).json({id, createdAt: now});
  });

  // Short Videos (Reels / TikTok-style)
  app.get('/api/videos', (req, res) => {
    const trendingOnly = req.query.trending === '1';
    const whereSql = trendingOnly ? 'WHERE v.is_trending = 1' : '';
    const rows = db
      .prepare(
        `SELECT v.*, u.username, u.display_name, u.avatar_color, u.is_vip, g.name as game_name
         FROM short_videos v
         JOIN users u ON u.id = v.author_id
         LEFT JOIN games g ON g.id = v.game_id
         ${whereSql}
         ORDER BY v.created_at DESC
         LIMIT 30`
      )
      .all() as Record<string, unknown>[];
    res.json({
      videos: rows.map((r) => ({
        id: String(r.id),
        authorId: String(r.author_id),
        authorUsername: String(r.username),
        authorDisplayName: String(r.display_name),
        authorAvatarColor: String(r.avatar_color),
        authorIsVip: Boolean(r.is_vip),
        gameId: String(r.game_id),
        gameName: String(r.game_name || r.game_id),
        countryCode: String(r.country_code),
        title: String(r.title),
        videoUrl: String(r.video_url),
        coverUrl: String(r.cover_url || ''),
        likesCount: Number(r.likes_count),
        commentsCount: Number(r.comments_count),
        isTrending: Boolean(r.is_trending),
        createdAt: String(r.created_at),
      })),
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
    const title = String(body.title || '').trim();
    const gameId = String(body.gameId || 'gta6');
    const videoUrl = sanitizeUrl(String(body.videoUrl || ''));
    const coverUrl = sanitizeUrl(String(body.coverUrl || ''));
    if (title.length < 3 || !videoUrl) {
      res.status(400).json({error: 'العنوان ورابط الفيديو مطلوبان'});
      return;
    }
    const id = `vid-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      `INSERT INTO short_videos
        (id, author_id, game_id, country_code, title, video_url, cover_url, likes_count, comments_count, is_trending, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, 0, 0, ?)`
    ).run(id, user.id, gameId, user.country_code, title, videoUrl, coverUrl, now);
    res.status(201).json({id, createdAt: now});
  });

  app.post('/api/videos/:id/like', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const videoId = req.params.id;
    const video = db.prepare('SELECT id FROM short_videos WHERE id = ?').get(videoId);
    if (!video) {
      res.status(404).json({error: 'الفيديو غير موجود'});
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM video_likes WHERE video_id = ? AND user_id = ?')
      .get(videoId, session.userId);
    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM video_likes WHERE video_id = ? AND user_id = ?').run(videoId, session.userId);
      db.prepare('UPDATE short_videos SET likes_count = MAX(0, likes_count - 1) WHERE id = ?').run(videoId);
    } else {
      db.prepare('INSERT INTO video_likes (video_id, user_id, created_at) VALUES (?, ?, ?)').run(
        videoId,
        session.userId,
        new Date().toISOString()
      );
      db.prepare('UPDATE short_videos SET likes_count = likes_count + 1 WHERE id = ?').run(videoId);
      liked = true;
    }
    const updated = db
      .prepare('SELECT likes_count FROM short_videos WHERE id = ?')
      .get(videoId) as {likes_count: number};
    res.json({liked, likesCount: updated.likes_count});
  });

  // Follow Player Toggle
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
    const existing = db
      .prepare('SELECT 1 FROM user_follows WHERE follower_id = ? AND following_id = ?')
      .get(session.userId, targetId);
    let following = false;
    if (existing) {
      db.prepare('DELETE FROM user_follows WHERE follower_id = ? AND following_id = ?').run(
        session.userId,
        targetId
      );
    } else {
      db.prepare('INSERT INTO user_follows (follower_id, following_id, created_at) VALUES (?, ?, ?)').run(
        session.userId,
        targetId,
        new Date().toISOString()
      );
      following = true;
    }
    res.json({following});
  });

  // Friends & Friend Requests
  app.get('/api/friends', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const uid = session.userId;
    const acceptedRows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.country_code, u.country_name, u.region_state, u.platforms_json, u.is_vip, u.avatar_color
         FROM friendships f
         JOIN users u ON u.id = CASE WHEN f.requester_id = ? THEN f.addressee_id ELSE f.requester_id END
         WHERE (f.requester_id = ? OR f.addressee_id = ?) AND f.status = 'accepted'`
      )
      .all(uid, uid, uid) as Record<string, unknown>[];

    const incomingRows = db
      .prepare(
        `SELECT f.id as request_id, u.id, u.username, u.display_name, u.country_code, u.country_name, u.avatar_color
         FROM friendships f
         JOIN users u ON u.id = f.requester_id
         WHERE f.addressee_id = ? AND f.status = 'pending'`
      )
      .all(uid) as Record<string, unknown>[];

    res.json({
      friends: acceptedRows.map((r) => ({
        id: String(r.id),
        username: String(r.username),
        displayName: String(r.display_name),
        countryCode: String(r.country_code),
        countryName: String(r.country_name),
        regionState: String(r.region_state || ''),
        platforms: JSON.parse(String(r.platforms_json || '[]')) as string[],
        isVip: Boolean(r.is_vip),
        avatarColor: String(r.avatar_color),
      })),
      incomingRequests: incomingRows.map((r) => ({
        requestId: String(r.request_id),
        id: String(r.id),
        username: String(r.username),
        displayName: String(r.display_name),
        countryCode: String(r.country_code),
        countryName: String(r.country_name),
        avatarColor: String(r.avatar_color),
      })),
    });
  });

  app.post('/api/friends/request', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const targetId = String((req.body as Record<string, unknown>).targetUserId || '').trim();
    if (!targetId || targetId === session.userId) {
      res.status(400).json({error: 'معرّف المستخدم غير صالح'});
      return;
    }
    const target = db.prepare('SELECT id FROM users WHERE id = ?').get(targetId);
    if (!target) {
      res.status(404).json({error: 'اللاعب غير موجود'});
      return;
    }
    const existing = db
      .prepare(
        'SELECT id, status FROM friendships WHERE (requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?)'
      )
      .get(session.userId, targetId, targetId, session.userId) as {id: string; status: string} | undefined;
    if (existing) {
      res.json({requestId: existing.id, status: existing.status});
      return;
    }
    const id = `fr-${crypto.randomUUID()}`;
    db.prepare(
      "INSERT INTO friendships (id, requester_id, addressee_id, status, created_at) VALUES (?, ?, ?, 'pending', ?)"
    ).run(id, session.userId, targetId, new Date().toISOString());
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
      .prepare('SELECT * FROM friendships WHERE id = ? AND addressee_id = ?')
      .get(requestId, session.userId);
    if (!reqRow) {
      res.status(404).json({error: 'طلب الصداقة غير موجود'});
      return;
    }
    if (accept) {
      db.prepare("UPDATE friendships SET status = 'accepted' WHERE id = ?").run(requestId);
    } else {
      db.prepare('DELETE FROM friendships WHERE id = ?').run(requestId);
    }
    res.json({ok: true, status: accept ? 'accepted' : 'declined'});
  });

  // Private Chat (Friends-Only by Default & Privacy Enforced)
  app.get('/api/messages/:peerId', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const uid = session.userId;
    const peerId = req.params.peerId;
    const rows = db
      .prepare(
        `SELECT * FROM private_messages
         WHERE (sender_id = ? AND receiver_id = ?) OR (sender_id = ? AND receiver_id = ?)
         ORDER BY created_at ASC
         LIMIT 100`
      )
      .all(uid, peerId, peerId, uid) as Record<string, unknown>[];
    res.json({
      messages: rows.map((r) => ({
        id: String(r.id),
        senderId: String(r.sender_id),
        receiverId: String(r.receiver_id),
        content: String(r.content),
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
    const content = String((req.body as Record<string, unknown>).content || '').trim();
    if (!content || content.length > 1000) {
      res.status(400).json({error: 'محتوى الرسالة غير صالح'});
      return;
    }

    const peer = db
      .prepare('SELECT id, is_minor, allow_dm_from FROM users WHERE id = ?')
      .get(peerId) as {id: string; is_minor: number; allow_dm_from: string} | undefined;
    if (!peer) {
      res.status(404).json({error: 'المستخدم غير موجود'});
      return;
    }

    const blocked = db
      .prepare(
        'SELECT 1 FROM user_blocks WHERE (blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)'
      )
      .get(uid, peerId, peerId, uid);
    if (blocked) {
      res.status(403).json({error: 'المراسلة محظورة بين الطرفين'});
      return;
    }

    const requiresFriendship = peer.is_minor === 1 || peer.allow_dm_from === 'friends';
    if (requiresFriendship) {
      const friendship = db
        .prepare(
          "SELECT 1 FROM friendships WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))"
        )
        .get(uid, peerId, peerId, uid);
      if (!friendship) {
        res.status(403).json({error: 'الرسائل الخاصة مسموحة للأصدقاء فقط'});
        return;
      }
    }

    const id = `msg-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO private_messages (id, sender_id, receiver_id, content, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, uid, peerId, content, now);
    res.status(201).json({id, senderId: uid, receiverId: peerId, content, createdAt: now});
  });

  // Safety: Block & Report
  app.post('/api/users/:id/block', (req, res) => {
    const session = extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول', errorCode: 'ERR_INVALID_LOGIN'});
      return;
    }
    const targetId = req.params.id;
    db.prepare(
      'INSERT OR IGNORE INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)'
    ).run(session.userId, targetId, new Date().toISOString());
    res.json({ok: true});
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
      'INSERT INTO content_reports (id, reporter_id, target_type, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(id, session.userId, targetType, targetId, reason, new Date().toISOString());
    res.status(201).json({id, ok: true});
  });

  // Server-side Translation Proxy (zero API keys shipped inside Android app)
  app.post('/api/translate', async (req, res) => {
    const body = req.body as Record<string, unknown>;
    const text = String(body.text || '').trim();
    const targetLang = VALID_LANGUAGES.has(String(body.targetLang))
      ? String(body.targetLang)
      : 'ar';
    if (!text || text.length > 2000) {
      res.status(400).json({error: 'النص غير صالح'});
      return;
    }

    const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (geminiKey) {
      try {
        const ai = new GoogleGenAI({apiKey: geminiKey});
        const response = await ai.models.generateContent({
          model: 'gemini-2.5-flash',
          contents: `Translate only the following gaming community text into language code "${targetLang}". Keep player names, game titles, and codes untouched. Return only the translated text:\n\n${text}`,
        });
        const translated = (response.text || '').trim();
        if (translated) {
          res.json({translatedText: translated, originalText: text, targetLang});
          return;
        }
      } catch {
        // Fallback below if quota/network unavailable
      }
    }

    res.json({
      translatedText: `[${targetLang.toUpperCase()}] ${text}`,
      originalText: text,
      targetLang,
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

  app.get('/api/sync/bundle', (_req, res) => {
    const manifest = db
      .prepare('SELECT * FROM sync_manifest WHERE id = 1')
      .get() as Record<string, unknown>;
    const games = (
      db.prepare('SELECT * FROM games ORDER BY sort_order ASC').all() as Record<
        string,
        unknown
      >[]
    ).map((g) => ({
      id: String(g.id),
      slug: String(g.slug),
      name: String(g.name),
      genre: String(g.genre),
      coverImage: String(g.cover_image),
      isPopular: Boolean(g.is_popular),
    }));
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
      isConfigured: Boolean(envPasscode) || hasClaimed,
      isEnvOverride: Boolean(envPasscode),
      isAdminAuthenticated: extractAdminSession(req),
    });
  });

  app.post('/api/admin/claim', (req, res) => {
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
    const passcode = String((req.body as Record<string, unknown>).passcode || '');
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();

    let authorized = false;
    if (envPasscode) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPasscode);
      authorized = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      const adminConfig = db
        .prepare('SELECT claimed_passcode_hash FROM admin_config WHERE id = 1')
        .get() as {claimed_passcode_hash: string} | undefined;
      if (adminConfig?.claimed_passcode_hash) {
        authorized = verifySecret(passcode, adminConfig.claimed_passcode_hash);
      }
    }

    if (!authorized) {
      res.status(401).json({error: 'رمز المدير غير صحيح'});
      return;
    }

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

  // Protected Admin CRUD for News, Game Codes & Weekly Release
  function requireAdmin(req: express.Request, res: express.Response, next: express.NextFunction) {
    if (!extractAdminSession(req)) {
      res.status(403).json({error: 'صلاحيات المدير مطلوبة لتنفيذ هذا الإجراء'});
      return;
    }
    next();
  }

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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FICG server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
