import crypto from 'node:crypto';
import type express from 'express';
import {GoogleGenAI} from '@google/genai';
import {deleteUploadedMedia, getMediaStorageInfo, getUploadedMedia, saveUploadedMedia} from './storage.ts';
import {
  computeLevelFromXp,
  db,
  grantXpSafely,
  recordCreatorSupport,
} from './db.ts';

export interface RouteContextHelpers {
  extractUserSession: (req: express.Request) => {userId: string; role: string; sid?: string} | null;
  extractAdminSession: (req: express.Request) => boolean;
  sendWsEvent: (userId: string, payload: Record<string, unknown>) => void;
  createNotification: (
    userId: string,
    actorId: string,
    type: string,
    title: string,
    body: string,
    refId?: string
  ) => void;
  getBlockedUserIds: (userId: string | undefined) => Set<string>;
  canViewUserContent: (viewerId: string | undefined, ownerId: string) => boolean;
  sanitizeUrl: (url: string) => string;
  parsePlatformsJson: (raw: unknown) => string[];
  hashSecret: (secret: string) => string;
  verifySecret: (secret: string, stored: string) => boolean;
  signToken: (payload: {
    userId: string;
    role: string;
    exp: number;
    sid?: string;
    tv?: number;
  }) => string;
  setSessionCookie: (
    res: express.Response,
    name: string,
    value: string,
    maxAgeSeconds: number
  ) => void;
  revokeUserSockets: (
    userId: string,
    opts?: {sid?: string; excludeSid?: string; minTokenVersion?: number}
  ) => void;
  sanitizeUser: (row: Record<string, unknown>) => Record<string, unknown>;
  isRowMinor: (row: Record<string, unknown>) => boolean;
  getClientIp: (req: express.Request) => string;
  checkPasswordChangeRateLimit: (
    userId: string,
    ip: string,
    recordFailure?: boolean,
    clear?: boolean
  ) => {allowed: boolean; retryAfterSec: number};
  safeCleanupUnusedMedia: (url: string, ownerUserId: string) => void;
}

const FORBIDDEN_STORE_TERMS = [
  'account for sale',
  'gaming account',
  'steam account',
  'psn account',
  'xbox account',
  'free fire account',
  'pubg account',
  'بيع حساب',
  'حساب ببجي',
  'حساب فري فاير',
  'حساب ستيم',
  'حساب بلايستيشن',
  'cheat tool',
  'hack',
  'aimbot',
  'wallhack',
  'stolen',
];

const VALID_ACCOUNT_TYPES = new Set(['personal', 'business', 'child']);

export function registerExtendedRoutes(app: express.Express, h: RouteContextHelpers) {
  function requireAuth(
    req: express.Request,
    res: express.Response
  ): {userId: string; role: string; sid?: string} | null {
    const session = h.extractUserSession(req);
    if (!session) {
      res.status(401).json({error: 'يجب تسجيل الدخول أولاً', errorCode: 'ERR_INVALID_LOGIN'});
      return null;
    }
    return session;
  }

  function isExcludedByOwner(viewerId: string | undefined, ownerId: string): boolean {
    if (!viewerId || viewerId === ownerId) return false;
    const row = db
      .prepare('SELECT 1 FROM content_exclusions WHERE owner_id = ? AND hidden_from_user_id = ?')
      .get(ownerId, viewerId);
    return Boolean(row);
  }

  function areFriends(a: string, b: string): boolean {
    if (a === b) return true;
    return Boolean(
      db
        .prepare(
          "SELECT 1 FROM friendships WHERE status = 'accepted' AND ((requester_id = ? AND addressee_id = ?) OR (requester_id = ? AND addressee_id = ?))"
        )
        .get(a, b, b, a)
    );
  }

  function isFollower(followerId: string, targetId: string): boolean {
    if (followerId === targetId) return true;
    return Boolean(
      db
        .prepare('SELECT 1 FROM user_follows WHERE follower_id = ? AND following_id = ?')
        .get(followerId, targetId)
    );
  }

  function safeParseStringArray(raw: unknown): string[] {
    try {
      const parsed = JSON.parse(String(raw || '[]'));
      return Array.isArray(parsed) ? parsed.map(String) : [];
    } catch {
      return [];
    }
  }

  function canViewStoryRow(viewerId: string | undefined, row: Record<string, unknown>): boolean {
    const authorId = String(row.author_id);
    if (viewerId && viewerId === authorId) return true;
    if (h.getBlockedUserIds(viewerId).has(authorId)) return false;
    if (isExcludedByOwner(viewerId, authorId)) return false;

    const hiddenUsers = safeParseStringArray(row.hidden_users_json);
    if (viewerId && hiddenUsers.includes(viewerId)) return false;

    if (!h.canViewUserContent(viewerId, authorId)) return false;

    const rawPrivacy = String(row.privacy || 'public');
    const privacy = rawPrivacy === 'everyone' ? 'public' : rawPrivacy;
    if (privacy === 'public') return true;
    if (!viewerId) return false;
    if (privacy === 'followers') return isFollower(viewerId, authorId) || areFriends(viewerId, authorId);
    if (privacy === 'friends') return areFriends(viewerId, authorId);
    if (privacy === 'custom') {
      const allowed = safeParseStringArray(row.allowed_users_json);
      return allowed.includes(viewerId);
    }
    return false;
  }

  app.post('/api/posts/:id/reaction', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const allowed = new Set(['❤️', '🔥', '😂', '😮']);
    const reaction = String((req.body as Record<string, unknown>)?.reaction || '');
    if (!allowed.has(reaction)) { res.status(400).json({error:'تفاعل غير صالح'}); return; }
    const post = db.prepare('SELECT id, author_id, moderation_status FROM community_posts WHERE id = ?').get(req.params.id) as {id:string;author_id:string;moderation_status:string}|undefined;
    if (!post || (post.moderation_status !== 'active' && post.author_id !== session.userId) || !h.canViewUserContent(session.userId, post.author_id)) { res.status(404).json({error:'المنشور غير متاح'}); return; }
    const current = db.prepare('SELECT reaction FROM post_reactions WHERE post_id = ? AND user_id = ?').get(post.id, session.userId) as {reaction:string}|undefined;
    let selected = '';
    if (current?.reaction === reaction) db.prepare('DELETE FROM post_reactions WHERE post_id = ? AND user_id = ?').run(post.id, session.userId);
    else { db.prepare('INSERT INTO post_reactions (post_id,user_id,reaction,created_at) VALUES (?,?,?,?) ON CONFLICT(post_id,user_id) DO UPDATE SET reaction=excluded.reaction,created_at=excluded.created_at').run(post.id,session.userId,reaction,new Date().toISOString()); selected = reaction; }
    const counts = db.prepare('SELECT reaction, COUNT(*) AS count FROM post_reactions WHERE post_id = ? GROUP BY reaction').all(post.id) as Array<{reaction:string;count:number}>;
    res.json({reaction:selected, counts:Object.fromEntries(counts.map((r)=>[r.reaction,Number(r.count)]))});
  });

  // ==================== 1. PROFILES, FOLLOW REQUESTS, PINNING, REPOSTS ====================

  app.get('/api/profiles/:usernameOrId', (req, res) => {
    const session = h.extractUserSession(req);
    const key = req.params.usernameOrId;
    const row = db
      .prepare('SELECT * FROM users WHERE id = ? OR lower(username) = ?')
      .get(key, key.toLowerCase()) as Record<string, unknown> | undefined;

    if (!row) {
      res.status(404).json({error: 'الملف الشخصي غير موجود'});
      return;
    }
    const ownerId = String(row.id);
    if (h.getBlockedUserIds(session?.userId).has(ownerId)) {
      res.status(403).json({error: 'لا يمكن عرض هذا الحساب'});
      return;
    }

    const canView = h.canViewUserContent(session?.userId, ownerId);
    const minorOwner = h.isRowMinor(row);
    const followersCount = canView
      ? (db.prepare('SELECT COUNT(*) as c FROM user_follows WHERE following_id = ?').get(ownerId) as {c: number}).c
      : 0;
    const followingCount = canView
      ? (db.prepare('SELECT COUNT(*) as c FROM user_follows WHERE follower_id = ?').get(ownerId) as {c: number}).c
      : 0;
    const isFollowing = session?.userId ? isFollower(session.userId, ownerId) : false;
    const pendingFollowRequest = session?.userId
      ? Boolean(
          db
            .prepare(
              "SELECT 1 FROM follow_requests WHERE requester_id = ? AND target_id = ? AND status = 'pending'"
            )
            .get(session.userId, ownerId)
        )
      : false;

    const store =
      canView && !minorOwner && row.account_type === 'business'
        ? db.prepare('SELECT * FROM business_stores WHERE owner_id = ?').get(ownerId)
        : null;

    let posts: Record<string, unknown>[] = [];
    let videos: Record<string, unknown>[] = [];
    let reposts: Record<string, unknown>[] = [];
    let highlights: Record<string, unknown>[] = [];
    let achievements: Record<string, unknown>[] = [];

    if (canView) {
      posts = db
        .prepare(
          `SELECT p.*, g.name as game_name FROM community_posts p
           LEFT JOIN games g ON g.id = p.game_id
           WHERE p.author_id = ? AND p.moderation_status = 'active'
           ORDER BY p.is_pinned DESC, p.created_at DESC LIMIT 30`
        )
        .all(ownerId) as Record<string, unknown>[];

      videos = db
        .prepare(
          `SELECT v.*, g.name as game_name FROM short_videos v
           LEFT JOIN games g ON g.id = v.game_id
           WHERE v.author_id = ? AND v.moderation_status = 'active'
           ORDER BY v.is_pinned DESC, v.created_at DESC LIMIT 30`
        )
        .all(ownerId) as Record<string, unknown>[];

      const repostRows = db
        .prepare(
          `SELECT
             r.id, r.target_type, r.target_id, r.created_at,
             COALESCE(v.author_id, p.author_id, '') AS original_author_id,
             COALESCE(v.title, p.content, '') AS content_title,
             COALESCE(v.caption, '') AS caption,
             COALESCE(v.video_url, p.media_url, '') AS media_url,
             COALESCE(v.cover_url, '') AS cover_url,
             COALESCE(v.game_id, p.game_id, '') AS game_id,
             COALESCE(g.name, '') AS game_name,
             COALESCE(u.username, '') AS original_username,
             COALESCE(u.display_name, '') AS original_display_name,
             COALESCE(u.avatar_url, '') AS original_avatar_url
           FROM reposts r
           LEFT JOIN short_videos v ON r.target_type = 'video' AND v.id = r.target_id AND v.moderation_status = 'active'
           LEFT JOIN community_posts p ON r.target_type = 'post' AND p.id = r.target_id AND p.moderation_status = 'active'
           LEFT JOIN games g ON g.id = COALESCE(v.game_id, p.game_id)
           LEFT JOIN users u ON u.id = COALESCE(v.author_id, p.author_id)
           WHERE r.user_id = ?
           ORDER BY r.created_at DESC LIMIT 20`
        )
        .all(ownerId) as Record<string, unknown>[];
      reposts = repostRows
        .filter((r) => Boolean(r.original_author_id) && h.canViewUserContent(session?.userId, String(r.original_author_id)))
        .map((r) => ({
          id: String(r.id),
          target_type: String(r.target_type),
          target_id: String(r.target_id),
          created_at: String(r.created_at),
          title: String(r.content_title || ''),
          caption: String(r.caption || ''),
          media_url: String(r.media_url || ''),
          cover_url: String(r.cover_url || ''),
          game_name: String(r.game_name || ''),
          original_username: String(r.original_username || ''),
          original_display_name: String(r.original_display_name || ''),
          original_avatar_url: String(r.original_avatar_url || ''),
        }));

      highlights = (
        db
          .prepare(
            `SELECT * FROM stories WHERE author_id = ? AND is_highlight = 1 ORDER BY created_at DESC LIMIT 12`
          )
          .all(ownerId) as Record<string, unknown>[]
      ).filter((s) => canViewStoryRow(session?.userId, s));

      achievements = db
        .prepare('SELECT * FROM user_achievements WHERE user_id = ? ORDER BY unlocked_at DESC')
        .all(ownerId) as Record<string, unknown>[];
    }

    const sanitized = h.sanitizeUser(row);
    // Child & private accounts never expose sensitive details publicly
    const profilePayload = canView
      ? {
          ...sanitized,
          email: session?.userId === ownerId ? sanitized.email : '',
          regionState: minorOwner ? '' : sanitized.regionState,
          followersCount,
          followingCount,
          isFollowing,
          pendingFollowRequest,
          canViewContent: true,
          store,
        }
      : {
          id: sanitized.id,
          username: sanitized.username,
          displayName: sanitized.displayName,
          email: '',
          accountType: sanitized.accountType,
          isMinor: minorOwner,
          isPrivate: true,
          isVip: Boolean(sanitized.isVip),
          avatarColor: sanitized.avatarColor,
          avatarUrl: '',
          coverUrl: '',
          bio: '',
          regionState: '',
          platforms: [],
          socialLinks: {},
          profileTheme: {},
          featuredAchievements: [],
          xp: 0,
          level: 1,
          dailyStreak: 0,
          allowFriendRequestsFrom: sanitized.allowFriendRequestsFrom || 'everyone',
          followersCount: 0,
          followingCount: 0,
          isFollowing,
          pendingFollowRequest,
          canViewContent: false,
          store: null,
        };
    res.json({
      profile: profilePayload,
      posts: posts.map((p) => {
        const allowComments = p.allow_comments === undefined ? true : Boolean(p.allow_comments);
        const isPinned = Boolean(p.is_pinned);
        return {
          id: String(p.id),
          authorId: ownerId,
          gameId: String(p.game_id),
          gameName: String(p.game_name || p.game_id),
          content: String(p.content),
          mediaUrl: String(p.media_url || ''),
          mediaType: String(p.media_type || 'none'),
          isPinned,
          pinned: isPinned,
          isSpoiler: Boolean(p.is_spoiler),
          allowComments,
          commentsEnabled: allowComments,
          likesCount: Number(p.likes_count),
          commentsCount: Number(p.comments_count),
          repostsCount: Number(p.reposts_count || 0),
          createdAt: String(p.created_at),
        };
      }),
      videos: videos.map((v) => {
        const allowComments = v.allow_comments === undefined ? true : Boolean(v.allow_comments);
        const isPinned = Boolean(v.is_pinned);
        return {
          id: String(v.id),
          authorId: ownerId,
          gameId: String(v.game_id),
          gameName: String(v.game_name || v.game_id),
          title: String(v.title),
          caption: String(v.caption || ''),
          videoUrl: String(v.video_url),
          coverUrl: String(v.cover_url || ''),
          isPinned,
          pinned: isPinned,
          allowComments,
          commentsEnabled: allowComments,
          viewsCount: canView ? Number(v.views_count || 0) : 0,
          likesCount: Number(v.likes_count),
          commentsCount: Number(v.comments_count),
          createdAt: String(v.created_at),
        };
      }),
      reposts,
      highlights,
      achievements,
    });
  });

  app.get('/api/follow-requests', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const incoming = db
      .prepare(
        `SELECT fr.id as request_id, fr.created_at, u.id, u.username, u.display_name, u.avatar_color, u.avatar_url, u.is_vip, u.platforms_json
         FROM follow_requests fr
         JOIN users u ON u.id = fr.requester_id
         WHERE fr.target_id = ? AND fr.status = 'pending'
         ORDER BY fr.created_at DESC`
      )
      .all(session.userId) as Record<string, unknown>[];

    const followers = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar_color, u.avatar_url, u.is_vip, u.platforms_json, f.created_at
         FROM user_follows f
         JOIN users u ON u.id = f.follower_id
         WHERE f.following_id = ?
         ORDER BY f.created_at DESC`
      )
      .all(session.userId) as Record<string, unknown>[];

    const mappedRequests = incoming.map((r) => ({
      id: String(r.request_id),
      requestId: String(r.request_id),
      requesterId: String(r.id),
      userId: String(r.id),
      username: String(r.username),
      displayName: String(r.display_name),
      avatarColor: String(r.avatar_color),
      avatarUrl: String(r.avatar_url || ''),
      isVip: Boolean(r.is_vip),
      platforms: h.parsePlatformsJson(r.platforms_json),
      createdAt: String(r.created_at),
    }));

    res.json({
      incomingRequests: mappedRequests,
      requests: mappedRequests,
      followers: followers.map((r) => ({
        id: String(r.id),
        username: String(r.username),
        displayName: String(r.display_name),
        avatarColor: String(r.avatar_color),
        avatarUrl: String(r.avatar_url || ''),
        isVip: Boolean(r.is_vip),
        platforms: h.parsePlatformsJson(r.platforms_json),
      })),
    });
  });

  app.post('/api/follow-requests/:id/respond', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const action =
      body.action === 'accept' ||
      (body.action === undefined && (body.accept === true || body.accept === 'true'))
        ? 'accept'
        : 'reject';
    const fr = db
      .prepare('SELECT * FROM follow_requests WHERE id = ? AND target_id = ?')
      .get(req.params.id, session.userId) as
      | {id: string; requester_id: string; target_id: string}
      | undefined;
    if (!fr) {
      res.status(404).json({error: 'الطلب غير موجود'});
      return;
    }
    const now = new Date().toISOString();
    if (action === 'accept') {
      db.prepare("UPDATE follow_requests SET status = 'accepted' WHERE id = ?").run(fr.id);
      db.prepare(
        'INSERT OR IGNORE INTO user_follows (follower_id, following_id, created_at) VALUES (?, ?, ?)'
      ).run(fr.requester_id, session.userId, now);
      h.createNotification(
        fr.requester_id,
        session.userId,
        'follow_accepted',
        'تم قبول طلب المتابعة',
        'وافق صاحب الحساب على طلب متابعتك',
        session.userId
      );
    } else {
      db.prepare("UPDATE follow_requests SET status = 'rejected' WHERE id = ?").run(fr.id);
    }
    res.json({ok: true, action, accepted: action === 'accept'});
  });

  app.delete('/api/followers/:followerId', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    db.prepare('DELETE FROM user_follows WHERE follower_id = ? AND following_id = ?').run(
      req.params.followerId,
      session.userId
    );
    res.json({ok: true});
  });

  app.post('/api/exclusions', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const targetUserId = String((req.body as Record<string, unknown>).targetUserId || '');
    if (!targetUserId || targetUserId === session.userId) {
      res.status(400).json({error: 'معرّف غير صالح'});
      return;
    }
    const exists = db
      .prepare('SELECT 1 FROM content_exclusions WHERE owner_id = ? AND hidden_from_user_id = ?')
      .get(session.userId, targetUserId);
    if (exists) {
      db.prepare('DELETE FROM content_exclusions WHERE owner_id = ? AND hidden_from_user_id = ?').run(
        session.userId,
        targetUserId
      );
      res.json({hidden: false});
    } else {
      db.prepare(
        'INSERT INTO content_exclusions (owner_id, hidden_from_user_id, created_at) VALUES (?, ?, ?)'
      ).run(session.userId, targetUserId, new Date().toISOString());
      res.json({hidden: true});
    }
  });

  app.post('/api/posts/:id/pin', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const post = db
      .prepare('SELECT id, author_id, is_pinned FROM community_posts WHERE id = ?')
      .get(req.params.id) as {id: string; author_id: string; is_pinned: number} | undefined;
    if (!post || post.author_id !== session.userId) {
      res.status(403).json({error: 'غير مصرح لك بتثبيت هذا المنشور'});
      return;
    }
    const nextPin = post.is_pinned ? 0 : 1;
    db.prepare('UPDATE community_posts SET is_pinned = ? WHERE id = ?').run(nextPin, post.id);
    res.json({isPinned: Boolean(nextPin), pinned: Boolean(nextPin)});
  });

  app.post('/api/videos/:id/pin', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const video = db
      .prepare('SELECT id, author_id, is_pinned FROM short_videos WHERE id = ?')
      .get(req.params.id) as {id: string; author_id: string; is_pinned: number} | undefined;
    if (!video || video.author_id !== session.userId) {
      res.status(403).json({error: 'غير مصرح لك بتثبيت هذا الفيديو'});
      return;
    }
    const nextPin = video.is_pinned ? 0 : 1;
    db.prepare('UPDATE short_videos SET is_pinned = ? WHERE id = ?').run(nextPin, video.id);
    res.json({isPinned: Boolean(nextPin), pinned: Boolean(nextPin)});
  });

  app.post('/api/videos/:id/view', (req, res) => {
    const session = h.extractUserSession(req);
    const vid = db
      .prepare('SELECT id, author_id, views_count FROM short_videos WHERE id = ?')
      .get(req.params.id) as {id: string; author_id: string; views_count: number} | undefined;
    if (!vid) {
      res.status(404).json({error: 'الفيديو غير موجود'});
      return;
    }
    if (!h.canViewUserContent(session?.userId, vid.author_id)) {
      res.status(403).json({error: 'محتوى خاص'});
      return;
    }
    db.prepare('UPDATE short_videos SET views_count = views_count + 1 WHERE id = ?').run(vid.id);
    res.json({viewsCount: vid.views_count + 1});
  });

  app.delete('/api/posts/:id', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const post = db
      .prepare('SELECT author_id, media_url FROM community_posts WHERE id = ?')
      .get(req.params.id) as {author_id: string; media_url: string} | undefined;
    if (!post || (post.author_id !== session.userId && session.role !== 'admin')) {
      res.status(403).json({error: 'غير مصرح لك بحذف هذا المنشور'});
      return;
    }
    db.prepare('DELETE FROM community_posts WHERE id = ?').run(req.params.id);
    if (post.media_url) h.safeCleanupUnusedMedia(post.media_url, post.author_id);
    res.json({ok: true});
  });

  app.delete('/api/videos/:id', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const vid = db
      .prepare('SELECT author_id, video_url, cover_url FROM short_videos WHERE id = ?')
      .get(req.params.id) as {author_id: string; video_url: string; cover_url: string} | undefined;
    if (!vid || (vid.author_id !== session.userId && session.role !== 'admin')) {
      res.status(403).json({error: 'غير مصرح لك بحذف هذا الفيديو'});
      return;
    }
    db.prepare('DELETE FROM short_videos WHERE id = ?').run(req.params.id);
    if (vid.video_url) h.safeCleanupUnusedMedia(vid.video_url, vid.author_id);
    if (vid.cover_url && vid.cover_url !== vid.video_url) h.safeCleanupUnusedMedia(vid.cover_url, vid.author_id);
    res.json({ok: true});
  });

  app.post('/api/reposts', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = req.body as Record<string, unknown>;
    const targetType = body.targetType === 'video' ? 'video' : 'post';
    const targetId = String(body.targetId || '');
    if (!targetId) {
      res.status(400).json({error: 'الهدف غير محدد'});
      return;
    }

    const row =
      targetType === 'video'
        ? (db
            .prepare('SELECT id, author_id, allow_repost FROM short_videos WHERE id = ?')
            .get(targetId) as {id: string; author_id: string; allow_repost: number} | undefined)
        : (db
            .prepare('SELECT id, author_id, allow_repost FROM community_posts WHERE id = ?')
            .get(targetId) as {id: string; author_id: string; allow_repost: number} | undefined);

    if (!row) {
      res.status(404).json({error: 'المحتوى غير موجود'});
      return;
    }
    const owner = db
      .prepare('SELECT is_private, is_minor, account_type, birth_year, allow_reposts FROM users WHERE id = ?')
      .get(row.author_id) as Record<string, unknown> | undefined;
    if (!owner) {
      res.status(404).json({error: 'صاحب المحتوى غير موجود'});
      return;
    }
    if (!h.canViewUserContent(session.userId, row.author_id)) {
      res.status(403).json({error: 'لا يمكنك إعادة نشر محتوى هذا الحساب'});
      return;
    }
    if (
      Number(owner.is_private || 0) === 1 ||
      h.isRowMinor(owner) ||
      Number(owner.allow_reposts ?? 1) === 0 ||
      row.allow_repost === 0
    ) {
      res.status(403).json({error: 'صاحب المحتوى قام بتعطيل إعادة النشر أو الحساب خاص'});
      return;
    }

    const existing = db
      .prepare('SELECT id FROM reposts WHERE user_id = ? AND target_type = ? AND target_id = ?')
      .get(session.userId, targetType, targetId) as {id: string} | undefined;

    if (existing) {
      db.prepare('DELETE FROM reposts WHERE id = ?').run(existing.id);
      if (targetType === 'video') {
        db.prepare('UPDATE short_videos SET reposts_count = MAX(0, reposts_count - 1) WHERE id = ?').run(targetId);
      } else {
        db.prepare('UPDATE community_posts SET reposts_count = MAX(0, reposts_count - 1) WHERE id = ?').run(targetId);
      }
      res.json({reposted: false});
      return;
    }

    db.prepare(
      'INSERT INTO reposts (id, user_id, target_type, target_id, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(`rep-${crypto.randomUUID()}`, session.userId, targetType, targetId, new Date().toISOString());
    if (targetType === 'video') {
      db.prepare('UPDATE short_videos SET reposts_count = reposts_count + 1 WHERE id = ?').run(targetId);
    } else {
      db.prepare('UPDATE community_posts SET reposts_count = reposts_count + 1 WHERE id = ?').run(targetId);
    }
    recordCreatorSupport(row.author_id, session.userId, 'share');
    res.json({reposted: true});
  });

  // ==================== 2. STORIES, POLLS, ARCHIVE & HIGHLIGHTS ====================

  app.get('/api/stories', (req, res) => {
    const session = h.extractUserSession(req);
    const scope = String(req.query.scope || '').trim().toLowerCase();
    const friendsOnly = scope === 'friends' || req.query.friendsOnly === '1';
    if (friendsOnly && !session?.userId) {
      res.json({stories: []});
      return;
    }

    const now = new Date().toISOString();
    const rows = db
      .prepare(
        `SELECT s.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.is_vip, u.account_type
         FROM stories s
         JOIN users u ON u.id = s.author_id
         WHERE s.expires_at > ?
         ORDER BY s.created_at DESC
         LIMIT 80`
      )
      .all(now) as Record<string, unknown>[];

    const friendSet = new Set<string>();
    const viewedSet = new Set<string>();
    if (session?.userId) {
      const fRows = db
        .prepare(
          "SELECT CASE WHEN requester_id = ? THEN addressee_id ELSE requester_id END as peer_id FROM friendships WHERE (requester_id = ? OR addressee_id = ?) AND status = 'accepted'"
        )
        .all(session.userId, session.userId, session.userId) as Array<{peer_id: string}>;
      for (const f of fRows) {
        friendSet.add(String(f.peer_id));
      }

      const vRows = db
        .prepare('SELECT story_id FROM story_views WHERE viewer_id = ?')
        .all(session.userId) as Array<{story_id: string}>;
      for (const v of vRows) {
        viewedSet.add(String(v.story_id));
      }
    }

    const visible = rows.filter((r) => {
      if (!canViewStoryRow(session?.userId, r)) return false;
      if (friendsOnly) {
        const aid = String(r.author_id);
        return aid === session?.userId || friendSet.has(aid);
      }
      return true;
    });

    const out = visible.map((r) => {
      const storyId = String(r.id);
      const authorId = String(r.author_id);
      const isOwner = session?.userId === authorId;
      const viewedByMe = session?.userId ? viewedSet.has(storyId) : false;
      const isFriend = session?.userId ? authorId === session.userId || friendSet.has(authorId) : false;
      const likesCount = (
        db.prepare('SELECT COUNT(*) as c FROM story_likes WHERE story_id = ?').get(storyId) as {c: number}
      ).c;
      const likedByMe = session?.userId
        ? Boolean(
            db
              .prepare('SELECT 1 FROM story_likes WHERE story_id = ? AND user_id = ?')
              .get(storyId, session.userId)
          )
        : false;
      const viewsCount = isOwner
        ? (db.prepare('SELECT COUNT(*) as c FROM story_views WHERE story_id = ?').get(storyId) as {c: number}).c
        : 0;
      const poll = db.prepare('SELECT * FROM story_polls WHERE story_id = ?').get(storyId) as
        | {id: string; question: string; options_json: string; expires_at: string}
        | undefined;
      let pollPayload: Record<string, unknown> | null = null;
      let formattedPollOptions: Array<Record<string, unknown>> = [];
      if (poll) {
        let opts: string[] = [];
        try {
          const parsed = JSON.parse(poll.options_json);
          if (Array.isArray(parsed)) opts = parsed.map((o) => String(o));
        } catch {
          opts = [];
        }
        const votes = db
          .prepare('SELECT option_index, COUNT(*) as cnt FROM story_poll_votes WHERE poll_id = ? GROUP BY option_index')
          .all(poll.id) as Array<{option_index: number; cnt: number}>;
        const myVoteRow = session?.userId
          ? (db
              .prepare('SELECT option_index FROM story_poll_votes WHERE poll_id = ? AND user_id = ?')
              .get(poll.id, session.userId) as {option_index: number} | undefined)
          : undefined;
        const totalVotes = votes.reduce((acc, v) => acc + v.cnt, 0);
        formattedPollOptions = opts.map((label, idx) => {
          const cnt = votes.find((v) => v.option_index === idx)?.cnt || 0;
          return {
            index: idx,
            label,
            count: cnt,
            votes: cnt,
            pct: totalVotes > 0 ? Math.round((cnt * 100) / totalVotes) : 0,
          };
        });
        pollPayload = {
          id: poll.id,
          question: poll.question,
          myVoteIndex: myVoteRow ? myVoteRow.option_index : null,
          totalVotes,
          options: formattedPollOptions,
        };
      }

      const storyTypeVal = String(r.story_type);
      const bgStyleVal = String(r.bg_style || '#7C3AED');

      return {
        id: storyId,
        authorId,
        authorUsername: String(r.username),
        authorDisplayName: String(r.display_name),
        authorAvatarColor: String(r.avatar_color),
        authorAvatarUrl: String(r.avatar_url || ''),
        authorIsVip: Boolean(r.is_vip),
        isFriend,
        viewedByMe,
        storyType: storyTypeVal,
        type: storyTypeVal,
        textContent: String(r.text_content || ''),
        mediaUrl: String(r.media_url || ''),
        bgStyle: bgStyleVal,
        bgGradient: bgStyleVal,
        gameId: String(r.game_id || 'all'),
        gameName: String(r.game_name || ''),
        sharedVideoId: String(r.shared_video_id || ''),
        achievementTitle: String(r.achievement_title || ''),
        stickers: safeParseStringArray(r.stickers_json),
        musicLabel: String(r.music_label || ''),
        privacy: String(r.privacy || 'public'),
        allowRepliesFrom: String(r.allow_replies_from || 'everyone'),
        isHighlight: Boolean(r.is_highlight),
        highlightTitle: String(r.highlight_title || ''),
        likesCount,
        likedByMe,
        viewsCount,
        poll: pollPayload,
        pollQuestion: poll ? String(poll.question) : '',
        myVoteIndex: pollPayload ? pollPayload.myVoteIndex : null,
        pollOptions: formattedPollOptions,
        expiresAt: String(r.expires_at),
        createdAt: String(r.created_at),
      };
    });

    res.json({stories: out});
  });

  app.get('/api/stories/archive', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const rows = db
      .prepare('SELECT * FROM stories WHERE author_id = ? AND save_to_archive = 1 ORDER BY created_at DESC LIMIT 50')
      .all(session.userId);
    res.json({stories: rows});
  });

  app.post('/api/stories', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const user = db.prepare('SELECT * FROM users WHERE id = ?').get(session.userId) as
      | {id: string; is_minor: number; account_type: string; is_private: number}
      | undefined;
    if (!user) return;

    const body = (req.body || {}) as Record<string, unknown>;
    const storyType = String(body.storyType || body.type || 'text').trim() || 'text';
    const textContent = String(body.textContent || '').trim().slice(0, 300);
    const mediaUrl = h.sanitizeUrl(String(body.mediaUrl || ''));
    const bgStyle = String(body.bgStyle || body.bgGradient || '#7C3AED').slice(0, 30);
    const gameId = String(body.gameId || 'all');
    const gameName = String(body.gameName || '').slice(0, 50);
    const sharedVideoId = String(body.sharedVideoId || '');
    const achievementTitle = String(body.achievementTitle || '').slice(0, 100);
    const musicLabel = String(body.musicLabel || '').slice(0, 80);
    const stickers = Array.isArray(body.stickers) ? body.stickers.slice(0, 8).map(String) : [];

    // Enforce child/private safety defaults; normalize Android 'everyone' -> 'public' first
    let privacy = String(body.privacy || 'public').trim();
    if (privacy === 'everyone') privacy = 'public';
    if (user.is_minor === 1 || user.account_type === 'child') {
      if (privacy === 'public') privacy = 'friends';
    }
    if (user.is_private === 1 && privacy === 'public') {
      privacy = 'followers';
    }

    const allowRepliesFrom =
      user.is_minor === 1 || user.account_type === 'child'
        ? 'friends'
        : String(body.allowRepliesFrom || 'everyone');
    const saveToArchive = body.saveToArchive === false ? 0 : 1;

    if (storyType === 'shared_video' && sharedVideoId) {
      const orig = db
        .prepare('SELECT id, author_id FROM short_videos WHERE id = ?')
        .get(sharedVideoId) as {id: string; author_id: string} | undefined;
      if (!orig || !h.canViewUserContent(session.userId, orig.author_id)) {
        res.status(403).json({error: 'لا يمكن مشاركة فيديو غير متاح أو من حساب خاص'});
        return;
      }
    }

    const id = `story-${crypto.randomUUID()}`;
    const now = new Date();
    const expiresAt = new Date(now.getTime() + 24 * 60 * 60 * 1000).toISOString();
    const rawPollHours = body.pollDurationHours !== undefined ? Number(body.pollDurationHours) : 24;
    const pollHours = Number.isFinite(rawPollHours) ? Math.min(24, Math.max(1, rawPollHours)) : 24;
    const pollExpiresAt = new Date(now.getTime() + pollHours * 60 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO stories
        (id, author_id, story_type, text_content, media_url, bg_style, game_id, game_name, shared_video_id, achievement_title, stickers_json, music_label, privacy, allow_replies_from, save_to_archive, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      session.userId,
      storyType,
      textContent,
      mediaUrl,
      bgStyle,
      gameId,
      gameName,
      sharedVideoId,
      achievementTitle,
      JSON.stringify(stickers),
      musicLabel,
      privacy,
      allowRepliesFrom,
      saveToArchive,
      expiresAt,
      now.toISOString()
    );

    if (storyType === 'poll' && body.pollQuestion && Array.isArray(body.pollOptions)) {
      const opts = body.pollOptions
        .map((o) => {
          if (typeof o === 'string') return o.trim();
          if (o && typeof o === 'object') {
            const obj = o as Record<string, unknown>;
            return String(obj.label ?? obj.text ?? '').trim();
          }
          return '';
        })
        .filter(Boolean)
        .slice(0, 4);
      if (opts.length >= 2) {
        db.prepare(
          'INSERT INTO story_polls (id, story_id, question, options_json, expires_at) VALUES (?, ?, ?, ?, ?)'
        ).run(
          `poll-${crypto.randomUUID()}`,
          id,
          String(body.pollQuestion).trim().slice(0, 140),
          JSON.stringify(opts),
          pollExpiresAt
        );
      }
    }

    res.status(201).json({id, expiresAt});
  });

  app.post('/api/stories/:id/view', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const story = db.prepare('SELECT * FROM stories WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!story || !canViewStoryRow(session.userId, story)) {
      res.status(403).json({error: 'غير مصرح'});
      return;
    }
    db.prepare('INSERT OR IGNORE INTO story_views (story_id, viewer_id, viewed_at) VALUES (?, ?, ?)').run(
      req.params.id,
      session.userId,
      new Date().toISOString()
    );
    const viewsCount =
      String(story.author_id) === session.userId
        ? (db.prepare('SELECT COUNT(*) as c FROM story_views WHERE story_id = ?').get(req.params.id) as {c: number}).c
        : 0;
    res.json({ok: true, viewsCount, viewedByMe: true});
  });

  app.get('/api/stories/:id/viewers', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const story = db.prepare('SELECT author_id FROM stories WHERE id = ?').get(req.params.id) as
      | {author_id: string}
      | undefined;
    if (!story || story.author_id !== session.userId) {
      res.status(403).json({error: 'قائمة المشاهدين تظهر لصاحب الستوري فقط'});
      return;
    }
    const viewerRows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.avatar_color, u.avatar_url, sv.viewed_at
         FROM story_views sv JOIN users u ON u.id = sv.viewer_id
         WHERE sv.story_id = ? ORDER BY sv.viewed_at DESC`
      )
      .all(req.params.id) as Record<string, unknown>[];
    const viewers = viewerRows.map((v) => ({
      id: String(v.id),
      viewerId: String(v.id),
      username: String(v.username),
      display_name: String(v.display_name),
      displayName: String(v.display_name),
      avatar_color: String(v.avatar_color),
      avatarColor: String(v.avatar_color),
      avatar_url: String(v.avatar_url || ''),
      avatarUrl: String(v.avatar_url || ''),
      viewed_at: String(v.viewed_at),
      viewedAt: String(v.viewed_at),
    }));
    res.json({viewers});
  });

  app.post('/api/stories/:id/like', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const story = db.prepare('SELECT * FROM stories WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!story) {
      res.status(404).json({error: 'القصة غير موجودة'});
      return;
    }
    const isActiveOrHighlight =
      String(story.expires_at) > new Date().toISOString() ||
      Number(story.is_highlight || 0) === 1 ||
      String(story.author_id) === session.userId;
    if (!isActiveOrHighlight || !canViewStoryRow(session.userId, story)) {
      res.status(403).json({error: 'غير مصرح'});
      return;
    }
    const exists = db
      .prepare('SELECT 1 FROM story_likes WHERE story_id = ? AND user_id = ?')
      .get(req.params.id, session.userId);
    let liked = false;
    if (exists) {
      db.prepare('DELETE FROM story_likes WHERE story_id = ? AND user_id = ?').run(
        req.params.id,
        session.userId
      );
    } else {
      db.prepare('INSERT INTO story_likes (story_id, user_id, created_at) VALUES (?, ?, ?)').run(
        req.params.id,
        session.userId,
        new Date().toISOString()
      );
      liked = true;
    }
    const likesCount = (
      db.prepare('SELECT COUNT(*) as c FROM story_likes WHERE story_id = ?').get(req.params.id) as {c: number}
    ).c;
    res.json({liked, likesCount});
  });

  app.post('/api/stories/:id/reply', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const story = db.prepare('SELECT * FROM stories WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!story) {
      res.status(404).json({error: 'القصة غير موجودة'});
      return;
    }
    const isActiveStory =
      String(story.expires_at) > new Date().toISOString() || String(story.author_id) === session.userId;
    if (!isActiveStory || !canViewStoryRow(session.userId, story)) {
      res.status(403).json({error: 'غير مصرح'});
      return;
    }
    const authorId = String(story.author_id);
    const authorRow = db
      .prepare('SELECT id, is_minor, account_type, birth_year FROM users WHERE id = ?')
      .get(authorId) as Record<string, unknown> | undefined;
    if (authorRow && h.isRowMinor(authorRow) && session.userId !== authorId && !areFriends(session.userId, authorId)) {
      res.status(403).json({error: 'الردود على قصص القُصّر مسموحة للأصدقاء فقط'});
      return;
    }
    const allowRepliesFrom = String(story.allow_replies_from || 'everyone');
    if (allowRepliesFrom === 'off') {
      res.status(403).json({error: 'الردود مغلقة على هذه القصة'});
      return;
    }
    if (allowRepliesFrom === 'friends' && !areFriends(session.userId, authorId)) {
      res.status(403).json({error: 'الردود مسموحة للأصدقاء فقط'});
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const content = String(body.content ?? body.message ?? '').trim().slice(0, 300);
    if (!content) {
      res.status(400).json({error: 'الرد فارغ'});
      return;
    }
    const id = `srep-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO story_replies (id, story_id, sender_id, content, created_at) VALUES (?, ?, ?, ?, ?)'
    ).run(id, req.params.id, session.userId, content, now);
    if (authorId !== session.userId) {
      h.createNotification(authorId, session.userId, 'story_reply', 'رد على قصتك', content, req.params.id);
    }
    res.status(201).json({id, createdAt: now});
  });

  app.post('/api/stories/:id/poll/vote', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const story = db.prepare('SELECT * FROM stories WHERE id = ?').get(req.params.id) as
      | Record<string, unknown>
      | undefined;
    if (!story) {
      res.status(404).json({error: 'القصة غير موجودة'});
      return;
    }
    if (!canViewStoryRow(session.userId, story)) {
      res.status(403).json({error: 'غير مصرح بالتصويت في هذا الاستطلاع'});
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const rawIdx = body.optionIndex !== undefined ? body.optionIndex : body.chosenIndex;
    const optionIndex = rawIdx === undefined || rawIdx === null || rawIdx === '' ? NaN : Number(rawIdx);
    const poll = db
      .prepare('SELECT * FROM story_polls WHERE story_id = ?')
      .get(req.params.id) as {id: string; options_json: string; expires_at: string} | undefined;
    if (!poll || poll.expires_at <= new Date().toISOString()) {
      res.status(400).json({error: 'انتهى وقت التصويت'});
      return;
    }
    const opts = safeParseStringArray(poll.options_json);
    if (!Number.isInteger(optionIndex) || optionIndex < 0 || optionIndex >= opts.length) {
      res.status(400).json({error: 'خيار غير صالح'});
      return;
    }
    try {
      db.prepare(
        'INSERT INTO story_poll_votes (poll_id, user_id, option_index, created_at) VALUES (?, ?, ?, ?)'
      ).run(poll.id, session.userId, optionIndex, new Date().toISOString());
    } catch {
      res.status(409).json({error: 'لقد صوّت مسبقاً في هذا الاستطلاع'});
      return;
    }
    const votes = db
      .prepare('SELECT option_index, COUNT(*) as cnt FROM story_poll_votes WHERE poll_id = ? GROUP BY option_index')
      .all(poll.id) as Array<{option_index: number; cnt: number}>;
    const totalVotes = votes.reduce((a, b) => a + b.cnt, 0);
    const formattedOptions = opts.map((label, idx) => {
      const cnt = votes.find((v) => v.option_index === idx)?.cnt || 0;
      return {
        index: idx,
        label,
        count: cnt,
        votes: cnt,
        pct: totalVotes > 0 ? Math.round((cnt * 100) / totalVotes) : 0,
      };
    });
    res.json({
      totalVotes,
      myVoteIndex: optionIndex,
      options: formattedOptions,
      pollOptions: formattedOptions,
    });
  });

  app.post('/api/stories/:id/highlight', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const story = db.prepare('SELECT author_id, is_highlight FROM stories WHERE id = ?').get(req.params.id) as
      | {author_id: string; is_highlight: number}
      | undefined;
    if (!story || story.author_id !== session.userId) {
      res.status(403).json({error: 'غير مصرح'});
      return;
    }
    const title = String((req.body as Record<string, unknown>).highlightTitle || 'مميزة').slice(0, 40);
    const next = story.is_highlight ? 0 : 1;
    db.prepare('UPDATE stories SET is_highlight = ?, highlight_title = ? WHERE id = ?').run(
      next,
      title,
      req.params.id
    );
    res.json({isHighlight: Boolean(next)});
  });

  app.delete('/api/stories/:id', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const story = db.prepare('SELECT author_id, media_url FROM stories WHERE id = ?').get(req.params.id) as
      | {author_id: string; media_url: string}
      | undefined;
    if (!story || story.author_id !== session.userId) {
      res.status(403).json({error: 'غير مصرح'});
      return;
    }
    db.prepare('DELETE FROM stories WHERE id = ?').run(req.params.id);
    if (story.media_url) h.safeCleanupUnusedMedia(story.media_url, story.author_id);
    res.json({ok: true});
  });

  // ==================== 3. BUSINESS MARKETPLACE & TRUSTED STORES ====================

  function parsePriceUsdValue(priceDisplay: unknown): number {
    const match = String(priceDisplay || '')
      .replace(/,/g, '')
      .match(/[\d]+(?:\.[\d]+)?/);
    return match ? Number(match[0]) || 0 : 0;
  }

  function mapStoreRow(s: Record<string, unknown>) {
    const verified = Boolean(s.is_trusted_verified);
    const verifiedInt = verified ? 1 : 0;
    const ratingAvg = Number(s.rating_avg || 0);
    const ratingsCount = Number(s.ratings_count || 0);
    return {
      id: String(s.id),
      owner_id: String(s.owner_id),
      ownerId: String(s.owner_id),
      owner_username: String(s.owner_username || ''),
      ownerUsername: String(s.owner_username || ''),
      ownerDisplayName: String(s.owner_display_name || s.owner_username || ''),
      store_name: String(s.store_name),
      storeName: String(s.store_name),
      logo_url: String(s.logo_url || ''),
      logoUrl: String(s.logo_url || ''),
      description: String(s.description || ''),
      country_code: String(s.country_code || ''),
      countryCode: String(s.country_code || ''),
      is_trusted_verified: verifiedInt,
      is_verified: verifiedInt,
      isTrustedVerified: verified,
      isVerified: verified,
      rating_avg: ratingAvg,
      ratingAvg,
      rating_count: ratingsCount,
      ratingsCount,
      ratingCount: ratingsCount,
    };
  }

  function mapStoreProductRow(p: Record<string, unknown>, fallbackStore?: {storeName?: string; ownerId?: string; isVerified?: boolean}) {
    const priceDisplay = String(p.price_display || '');
    const priceUsd = parsePriceUsdValue(priceDisplay);
    const verified =
      p.is_trusted_verified !== undefined
        ? Boolean(p.is_trusted_verified)
        : Boolean(fallbackStore?.isVerified ?? true);
    const verifiedInt = verified ? 1 : 0;
    return {
      id: String(p.id),
      store_id: String(p.store_id),
      storeId: String(p.store_id),
      store_name: String(p.store_name || fallbackStore?.storeName || ''),
      storeName: String(p.store_name || fallbackStore?.storeName || ''),
      owner_id: String(p.owner_id || fallbackStore?.ownerId || ''),
      ownerId: String(p.owner_id || fallbackStore?.ownerId || ''),
      isTrustedVerified: verified,
      isVerified: verified,
      storeVerified: verifiedInt,
      title: String(p.title),
      category: String(p.category),
      description: String(p.description),
      price_display: priceDisplay,
      priceDisplay,
      price_usd: priceUsd,
      priceUsd,
      currency: String(p.currency || 'USD'),
      stock_status: String(p.stock_status),
      stockStatus: String(p.stock_status),
      image_url: String(p.image_url || ''),
      imageUrl: String(p.image_url || ''),
      is_active: p.is_active !== undefined ? Number(p.is_active) : 1,
      viewsCount: Number(p.views_count || 0),
      interactionsCount: Number(p.interactions_count || 0),
    };
  }

  app.get('/api/stores', (req, res) => {
    const q = String(req.query.q || '').trim().toLowerCase();
    const category = String(req.query.category || 'all');

    const stores = db
      .prepare(
        `SELECT s.*, u.username as owner_username, u.display_name as owner_display_name, u.avatar_color as owner_color
         FROM business_stores s
         JOIN users u ON u.id = s.owner_id
         ORDER BY s.is_trusted_verified DESC, s.rating_avg DESC, s.created_at DESC`
      )
      .all() as Record<string, unknown>[];

    const products = db
      .prepare(
        `SELECT p.*, s.store_name, s.is_trusted_verified, s.owner_id
         FROM store_products p
         JOIN business_stores s ON s.id = p.store_id
         WHERE p.is_active = 1 AND p.moderation_status = 'active'
         ORDER BY p.created_at DESC LIMIT 80`
      )
      .all() as Record<string, unknown>[];

    const filteredProducts = products.filter((p) => {
      const catOk = category === 'all' || String(p.category) === category;
      const qOk =
        !q ||
        String(p.title).toLowerCase().includes(q) ||
        String(p.description).toLowerCase().includes(q) ||
        String(p.store_name).toLowerCase().includes(q);
      return catOk && qOk;
    });

    res.json({
      stores: stores.map(mapStoreRow),
      products: filteredProducts.map((p) => mapStoreProductRow(p)),
      paymentNotice:
        'لا توجد بوابة دفع إلكتروني مفعّلة داخل المتجر؛ التواصل المباشر يتم بأمان عبر FICG دون تخزين أي بطاقات بنكية.',
    });
  });

  app.get('/api/stores/me', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const store = db
      .prepare(
        `SELECT s.*, u.username as owner_username, u.display_name as owner_display_name
         FROM business_stores s
         JOIN users u ON u.id = s.owner_id
         WHERE s.owner_id = ?`
      )
      .get(session.userId) as Record<string, unknown> | undefined;
    if (!store) {
      res.json({store: null, products: []});
      return;
    }
    const products = db
      .prepare('SELECT * FROM store_products WHERE store_id = ? ORDER BY created_at DESC')
      .all(String(store.id)) as Record<string, unknown>[];
    const mappedStore = mapStoreRow(store);
    res.json({
      store: mappedStore,
      products: products.map((p) =>
        mapStoreProductRow(p, {
          storeName: mappedStore.storeName,
          ownerId: mappedStore.ownerId,
          isVerified: mappedStore.isVerified,
        })
      ),
    });
  });

  app.post('/api/stores/products', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const user = db.prepare('SELECT account_type, is_minor, country_code FROM users WHERE id = ?').get(session.userId) as
      | {account_type: string; is_minor: number; country_code: string}
      | undefined;
    if (!user || user.is_minor === 1 || user.account_type !== 'business') {
      res.status(403).json({error: 'إضافة المنتجات متاحة للحسابات التجارية البالغة فقط'});
      return;
    }
    let store = db
      .prepare('SELECT id FROM business_stores WHERE owner_id = ?')
      .get(session.userId) as {id: string} | undefined;
    if (!store) {
      const sid = `store-${crypto.randomUUID()}`;
      db.prepare(
        'INSERT INTO business_stores (id, owner_id, store_name, country_code, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(sid, session.userId, 'متجر ألعاب FICG', user.country_code, new Date().toISOString());
      store = {id: sid};
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const title = String(body.title || '').trim().slice(0, 120);
    const category = String(body.category || 'أجهزة كونسول').trim().slice(0, 40);
    const description = String(body.description || '').trim().slice(0, 500);
    const currency = String(body.currency || 'USD').trim().slice(0, 8) || 'USD';
    let priceDisplay = String(body.priceDisplay || '').trim().slice(0, 40);
    const rawPriceUsd = body.priceUsd !== undefined && body.priceUsd !== null ? Number(body.priceUsd) : NaN;
    if (!priceDisplay && Number.isFinite(rawPriceUsd) && rawPriceUsd > 0) {
      priceDisplay = `${Number.isInteger(rawPriceUsd) ? rawPriceUsd : rawPriceUsd.toFixed(2)} ${currency}`;
    }
    const stockStatus = ['in_stock', 'limited', 'out_of_stock'].includes(String(body.stockStatus))
      ? String(body.stockStatus)
      : 'in_stock';
    const imageUrl = h.sanitizeUrl(String(body.imageUrl || ''));

    const combined = `${title} ${description}`.toLowerCase();
    if (FORBIDDEN_STORE_TERMS.some((term) => combined.includes(term))) {
      res.status(400).json({
        error: 'يمنع بيع حسابات الألعاب أو الأدوات المخالفة لشروط المنصات داخل FICG',
        errorCode: 'ERR_FORBIDDEN_PRODUCT',
      });
      return;
    }

    if (title.length < 3 || !priceDisplay) {
      res.status(400).json({error: 'اسم المنتج والسعر مطلوبان'});
      return;
    }

    const id = `prod-${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO store_products
        (id, store_id, title, category, description, price_display, currency, stock_status, image_url, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      store.id,
      title,
      category,
      description,
      priceDisplay,
      currency,
      stockStatus,
      imageUrl,
      new Date().toISOString()
    );
    res.status(201).json({id, priceDisplay, priceUsd: parsePriceUsdValue(priceDisplay)});
  });

  app.patch('/api/stores/products/:productId', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const prod = db
      .prepare(
        `SELECT p.id, s.owner_id, p.stock_status, p.is_active, p.price_display, p.currency
         FROM store_products p JOIN business_stores s ON s.id = p.store_id
         WHERE p.id = ?`
      )
      .get(req.params.productId) as
      | {id: string; owner_id: string; stock_status: string; is_active: number; price_display: string; currency: string}
      | undefined;
    if (!prod || prod.owner_id !== session.userId) {
      res.status(403).json({error: 'غير مصرح'});
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    const stockStatus = body.stockStatus ? String(body.stockStatus) : prod.stock_status;
    const isActive = body.isActive !== undefined ? (body.isActive ? 1 : 0) : prod.is_active;
    let priceDisplay = body.priceDisplay ? String(body.priceDisplay).slice(0, 40) : prod.price_display;
    const rawPriceUsd = body.priceUsd !== undefined && body.priceUsd !== null ? Number(body.priceUsd) : NaN;
    if (!body.priceDisplay && Number.isFinite(rawPriceUsd) && rawPriceUsd > 0) {
      const cur = String(body.currency || prod.currency || 'USD').trim().slice(0, 8) || 'USD';
      priceDisplay = `${Number.isInteger(rawPriceUsd) ? rawPriceUsd : rawPriceUsd.toFixed(2)} ${cur}`;
    }
    db.prepare('UPDATE store_products SET stock_status = ?, is_active = ?, price_display = ? WHERE id = ?').run(
      stockStatus,
      isActive,
      priceDisplay,
      prod.id
    );
    res.json({ok: true, priceDisplay, priceUsd: parsePriceUsdValue(priceDisplay)});
  });

  app.delete('/api/stores/products/:productId', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const prod = db
      .prepare(
        'SELECT p.id, s.owner_id FROM store_products p JOIN business_stores s ON s.id = p.store_id WHERE p.id = ?'
      )
      .get(req.params.productId) as {id: string; owner_id: string} | undefined;
    if (!prod || prod.owner_id !== session.userId) {
      res.status(403).json({error: 'غير مصرح'});
      return;
    }
    db.prepare('DELETE FROM store_products WHERE id = ?').run(prod.id);
    res.json({ok: true});
  });

  app.post('/api/stores/products/:productId/track', (req, res) => {
    const kind = (req.body as Record<string, unknown>).kind === 'interaction' ? 'interaction' : 'view';
    if (kind === 'interaction') {
      db.prepare('UPDATE store_products SET interactions_count = interactions_count + 1 WHERE id = ?').run(
        req.params.productId
      );
    } else {
      db.prepare('UPDATE store_products SET views_count = views_count + 1 WHERE id = ?').run(
        req.params.productId
      );
    }
    res.json({ok: true});
  });

  app.post('/api/stores/:id/reviews', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const rating = Number((req.body as Record<string, unknown>).rating);
    const comment = String((req.body as Record<string, unknown>).comment || '').trim().slice(0, 300);
    if (!Number.isInteger(rating) || rating < 1 || rating > 5) {
      res.status(400).json({error: 'التقييم يجب أن يكون من 1 إلى 5'});
      return;
    }
    const store = db.prepare('SELECT id, owner_id FROM business_stores WHERE id = ?').get(req.params.id) as
      | {id: string; owner_id: string}
      | undefined;
    if (!store || store.owner_id === session.userId) {
      res.status(400).json({error: 'لا يمكنك تقييم متجرك الخاص'});
      return;
    }
    db.prepare(
      `INSERT OR REPLACE INTO store_reviews (id, store_id, reviewer_id, rating, comment, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(`srev-${crypto.randomUUID()}`, store.id, session.userId, rating, comment, new Date().toISOString());
    const agg = db
      .prepare('SELECT AVG(rating) as avgR, COUNT(*) as cnt FROM store_reviews WHERE store_id = ?')
      .get(store.id) as {avgR: number; cnt: number};
    db.prepare('UPDATE business_stores SET rating_avg = ?, ratings_count = ? WHERE id = ?').run(
      Math.round((agg.avgR || 0) * 10) / 10,
      agg.cnt,
      store.id
    );
    res.json({ok: true, ratingAvg: Math.round((agg.avgR || 0) * 10) / 10, ratingsCount: agg.cnt});
  });

  // ==================== 4. CREATOR STUDIO, DRAFTS, SAVED, SOUNDS ====================

  app.get('/api/creator/studio', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const videos = db
      .prepare(
        `SELECT id, title, game_id, views_count, likes_count, comments_count, reposts_count, created_at, moderation_status
         FROM short_videos WHERE author_id = ? ORDER BY created_at DESC`
      )
      .all(session.userId) as Record<string, unknown>[];
    const posts = db
      .prepare(
        `SELECT id, content, game_id, likes_count, comments_count, reposts_count, created_at, moderation_status
         FROM community_posts WHERE author_id = ? ORDER BY created_at DESC`
      )
      .all(session.userId) as Record<string, unknown>[];
    const drafts = db
      .prepare('SELECT * FROM video_drafts WHERE user_id = ? ORDER BY updated_at DESC')
      .all(session.userId);

    const totals = {
      totalViews: videos.reduce((a, v) => a + Number(v.views_count || 0), 0),
      totalLikes:
        videos.reduce((a, v) => a + Number(v.likes_count || 0), 0) +
        posts.reduce((a, p) => a + Number(p.likes_count || 0), 0),
      totalComments:
        videos.reduce((a, v) => a + Number(v.comments_count || 0), 0) +
        posts.reduce((a, p) => a + Number(p.comments_count || 0), 0),
      totalReposts:
        videos.reduce((a, v) => a + Number(v.reposts_count || 0), 0) +
        posts.reduce((a, p) => a + Number(p.reposts_count || 0), 0),
      videosCount: videos.length,
      postsCount: posts.length,
    };

    res.json({
      totals,
      videos,
      posts,
      drafts,
      topVideo: [...videos].sort((a, b) => Number(b.likes_count) - Number(a.likes_count))[0] || null,
    });
  });

  app.post('/api/drafts', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const requestedId = typeof body.id === 'string' ? body.id.trim() : '';
    const now = new Date().toISOString();

    const title = String(body.title || '').slice(0, 140);
    const caption = String(body.caption || body.content || '').slice(0, 300);
    const gameId = String(body.gameId || 'gta6');
    const category = String(body.category || 'Gameplay');
    const hashtagsJson = JSON.stringify(Array.isArray(body.hashtags) ? body.hashtags : []);
    const trimStartMs = Number(body.trimStartMs || 0);
    const trimEndMs = Number(body.trimEndMs || 0);
    const overlayText = String(body.overlayText || '').slice(0, 120);
    const filterName = String(body.filterName || 'none');
    const volumePct = Math.min(200, Math.max(0, Number(body.volumePct ?? 100)));
    const localUri = String(body.localUri || '').slice(0, 250);
    const serverMediaUrl = h.sanitizeUrl(String(body.serverMediaUrl || body.mediaUrl || ''));
    const storageLocation = String(body.storageLocation || 'server');

    if (serverMediaUrl) {
      let uploadPath = '';
      if (serverMediaUrl.startsWith('/uploads/')) {
        uploadPath = `/uploads/${serverMediaUrl.slice('/uploads/'.length).split(/[?#]/)[0]}`;
      } else {
        try {
          const parsedUrl = new URL(serverMediaUrl);
          if (parsedUrl.pathname.startsWith('/uploads/')) {
            uploadPath = `/uploads/${parsedUrl.pathname.slice('/uploads/'.length)}`;
          }
        } catch {
          // ignore non-URL
        }
      }
      if (uploadPath) {
        const assetOwner = db
          .prepare('SELECT owner_id FROM media_assets WHERE url = ? LIMIT 1')
          .get(uploadPath) as {owner_id: string} | undefined;
        if (assetOwner && assetOwner.owner_id !== session.userId) {
          res.status(403).json({error: 'غير مصرح لك بربط ملف وسائط لا تملكه بمسودتك'});
          return;
        }
        const existingDraftOwner = db
          .prepare('SELECT user_id FROM video_drafts WHERE server_media_url = ? LIMIT 1')
          .get(uploadPath) as {user_id: string} | undefined;
        if (existingDraftOwner && existingDraftOwner.user_id !== session.userId) {
          res.status(403).json({error: 'غير مصرح لك بربط ملف وسائط مرتبط بمسودة مستخدم آخر'});
          return;
        }
      }
    }

    if (requestedId) {
      const existing = db
        .prepare('SELECT id, user_id FROM video_drafts WHERE id = ?')
        .get(requestedId) as {id: string; user_id: string} | undefined;
      if (!existing) {
        res.status(404).json({error: 'المسودة غير موجودة'});
        return;
      }
      if (existing.user_id !== session.userId) {
        res.status(403).json({error: 'غير مصرح لك بتعديل أو استبدال مسودة لا تملكها'});
        return;
      }
      db.prepare(
        `UPDATE video_drafts
         SET title = ?, caption = ?, game_id = ?, category = ?, hashtags_json = ?,
             trim_start_ms = ?, trim_end_ms = ?, overlay_text = ?, filter_name = ?,
             volume_pct = ?, local_uri = ?, server_media_url = ?, storage_location = ?, updated_at = ?
         WHERE id = ? AND user_id = ?`
      ).run(
        title,
        caption,
        gameId,
        category,
        hashtagsJson,
        trimStartMs,
        trimEndMs,
        overlayText,
        filterName,
        volumePct,
        localUri,
        serverMediaUrl,
        storageLocation,
        now,
        existing.id,
        session.userId
      );
      res.status(200).json({id: existing.id, updatedAt: now});
      return;
    }

    const id = `draft-${crypto.randomUUID()}`;
    db.prepare(
      `INSERT INTO video_drafts
        (id, user_id, title, caption, game_id, category, hashtags_json, trim_start_ms, trim_end_ms, overlay_text, filter_name, volume_pct, local_uri, server_media_url, storage_location, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      session.userId,
      title,
      caption,
      gameId,
      category,
      hashtagsJson,
      trimStartMs,
      trimEndMs,
      overlayText,
      filterName,
      volumePct,
      localUri,
      serverMediaUrl,
      storageLocation,
      now
    );
    res.status(201).json({id, updatedAt: now});
  });

  app.delete('/api/drafts/:id', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const existing = db
      .prepare('SELECT id, user_id, server_media_url FROM video_drafts WHERE id = ?')
      .get(req.params.id) as {id: string; user_id: string; server_media_url: string} | undefined;
    if (!existing) {
      res.status(404).json({error: 'المسودة غير موجودة'});
      return;
    }
    if (existing.user_id !== session.userId) {
      res.status(403).json({error: 'غير مصرح لك بحذف مسودة لا تملكها'});
      return;
    }
    db.prepare('DELETE FROM video_drafts WHERE id = ? AND user_id = ?').run(existing.id, session.userId);
    if (existing.server_media_url) h.safeCleanupUnusedMedia(existing.server_media_url, existing.user_id);
    res.json({ok: true});
  });

  app.get('/api/saved/videos', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const collections = db
      .prepare('SELECT * FROM saved_collections WHERE user_id = ? ORDER BY created_at DESC')
      .all(session.userId);
    const videos = db
      .prepare(
        `SELECT sv.collection_id, sv.created_at as saved_at, v.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.is_vip, g.name as game_name
         FROM saved_videos sv
         JOIN short_videos v ON v.id = sv.video_id
         JOIN users u ON u.id = v.author_id
         LEFT JOIN games g ON g.id = v.game_id
         WHERE sv.user_id = ? ORDER BY sv.created_at DESC`
      )
      .all(session.userId);
    const sounds = db
      .prepare(
        `SELECT s.* FROM saved_sounds ss JOIN sounds s ON s.id = ss.sound_id WHERE ss.user_id = ? ORDER BY ss.created_at DESC`
      )
      .all(session.userId);
    res.json({collections, videos, sounds});
  });

  app.post('/api/saved/videos', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const videoId = String((req.body as Record<string, unknown>).videoId || '');
    const collectionId = String((req.body as Record<string, unknown>).collectionId || 'default');
    const exists = db
      .prepare('SELECT 1 FROM saved_videos WHERE user_id = ? AND video_id = ?')
      .get(session.userId, videoId);
    if (exists) {
      db.prepare('DELETE FROM saved_videos WHERE user_id = ? AND video_id = ?').run(session.userId, videoId);
      res.json({saved: false});
    } else {
      const vid = db
        .prepare('SELECT id, author_id FROM short_videos WHERE id = ?')
        .get(videoId) as {id: string; author_id: string} | undefined;
      if (!vid) {
        res.status(404).json({error: 'الفيديو غير موجود'});
        return;
      }
      if (!h.canViewUserContent(session.userId, vid.author_id)) {
        res.status(403).json({error: 'غير مصرح بحفظ هذا الفيديو'});
        return;
      }
      db.prepare(
        'INSERT INTO saved_videos (user_id, video_id, collection_id, created_at) VALUES (?, ?, ?, ?)'
      ).run(session.userId, videoId, collectionId, new Date().toISOString());
      res.json({saved: true});
    }
  });

  app.get('/api/saved/posts', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const savedRows = db.prepare(
      `SELECT sp.created_at AS saved_at, p.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.account_type, u.is_minor, u.is_vip, u.is_celebrity_verified,
              (EXISTS (SELECT 1 FROM community_posts cp WHERE cp.author_id = u.id AND cp.moderation_status = 'active') OR EXISTS (SELECT 1 FROM short_videos cv WHERE cv.author_id = u.id AND cv.moderation_status = 'active')) AS author_is_creator,
              u.level, u.platforms_json, u.country_name, g.name AS game_name
       FROM saved_posts sp JOIN community_posts p ON p.id = sp.post_id
       JOIN users u ON u.id = p.author_id LEFT JOIN games g ON g.id = p.game_id
       WHERE sp.user_id = ? AND p.moderation_status = 'active' ORDER BY sp.created_at DESC LIMIT 100`
    ).all(session.userId) as Array<Record<string, unknown>>;
    const posts = savedRows
      .filter((post) => h.canViewUserContent(session.userId, String(post.author_id || '')))
      .map((post) => ({
        ...post,
        authorId: String(post.author_id || ''),
        authorUsername: String(post.username || ''),
        authorDisplayName: String(post.display_name || ''),
        authorAvatarColor: String(post.avatar_color || '#EC4899'),
        authorAvatarUrl: String(post.avatar_url || ''),
        authorAccountType: String(post.account_type || 'personal'),
        authorIsVip: Boolean(post.is_vip),
        authorIsCelebrityVerified: Boolean(post.is_celebrity_verified),
        authorIsCreator: Boolean(post.author_is_creator),
        authorLevel: Number(post.level || 1),
        authorPlatforms: h.parsePlatformsJson(post.platforms_json),
        gameId: String(post.game_id || ''),
        gameName: String(post.game_name || post.game_id || ''),
        countryCode: String(post.country_code || ''),
        countryName: String(post.country_name || ''),
        regionState: String(post.region_state || ''),
        content: String(post.content || ''),
        mediaUrl: String(post.media_url || ''),
        mediaType: String(post.media_type || 'none'),
        isTrending: Boolean(post.is_trending),
        isPinned: Boolean(post.is_pinned),
        isSpoiler: Boolean(post.is_spoiler),
        commentsEnabled: post.allow_comments === undefined ? true : Boolean(post.allow_comments),
        likesCount: Number(post.likes_count || 0),
        commentsCount: Number(post.comments_count || 0),
        repostsCount: Number(post.reposts_count || 0),
        likedByMe: false,
        createdAt: String(post.created_at || ''),
      }));
    res.json({posts});
  });

  app.post('/api/saved/posts', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const postId = String((req.body as Record<string, unknown>)?.postId || '').trim();
    if (!postId || postId.length > 128) { res.status(400).json({error: 'معرّف المنشور غير صالح'}); return; }
    const post = db.prepare('SELECT id, author_id FROM community_posts WHERE id = ?').get(postId) as {id:string;author_id:string}|undefined;
    if (!post) { res.status(404).json({error: 'المنشور غير موجود'}); return; }
    if (!h.canViewUserContent(session.userId, post.author_id)) { res.status(403).json({error: 'غير مصرح بحفظ هذا المنشور'}); return; }
    const exists = db.prepare('SELECT 1 FROM saved_posts WHERE user_id = ? AND post_id = ?').get(session.userId, postId);
    if (exists) {
      db.prepare('DELETE FROM saved_posts WHERE user_id = ? AND post_id = ?').run(session.userId, postId);
      res.json({saved: false});
    } else {
      db.prepare('INSERT INTO saved_posts (user_id, post_id, created_at) VALUES (?, ?, ?)').run(session.userId, postId, new Date().toISOString());
      res.json({saved: true});
    }
  });

  app.get('/api/sounds', (_req, res) => {
    const sounds = db.prepare('SELECT * FROM sounds WHERE is_licensed = 1 ORDER BY uses_count DESC').all();
    res.json({sounds});
  });

  app.post('/api/sounds/:id/save', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const exists = db
      .prepare('SELECT 1 FROM saved_sounds WHERE user_id = ? AND sound_id = ?')
      .get(session.userId, req.params.id);
    if (exists) {
      db.prepare('DELETE FROM saved_sounds WHERE user_id = ? AND sound_id = ?').run(session.userId, req.params.id);
      res.json({saved: false});
    } else {
      db.prepare('INSERT INTO saved_sounds (user_id, sound_id, created_at) VALUES (?, ?, ?)').run(
        session.userId,
        req.params.id,
        new Date().toISOString()
      );
      res.json({saved: true});
    }
  });

  // End-to-end object storage probe: upload, read-back, byte-compare, delete, and confirm absence.
  app.post('/api/admin/storage/self-test', async (req, res) => {
    if (!h.extractAdminSession(req)) {
      res.status(403).json({error: 'هذه العملية متاحة للإدارة فقط'});
      return;
    }
    const storageInfo = getMediaStorageInfo();
    let filename = '';
    try {
      const sample = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pWQAAAAASUVORK5CYII=', 'base64');
      const uploaded = await saveUploadedMedia(sample, 'image/png');
      filename = uploaded.url.split('/').pop() || '';
      if (!filename) throw new Error('STORAGE_TEST_FILENAME_MISSING');
      const downloaded = await getUploadedMedia(filename);
      const readBackMatches = Boolean(downloaded && downloaded.buffer.equals(sample));
      if (!readBackMatches) throw new Error('STORAGE_TEST_READBACK_MISMATCH');
      await deleteUploadedMedia(filename);
      const deleteConfirmed = (await getUploadedMedia(filename)) === null;
      if (!deleteConfirmed) throw new Error('STORAGE_TEST_DELETE_FAILED');
      res.json({ok: true, provider: storageInfo.provider, upload: true, readBackMatches, deleteConfirmed, persistentConfigured: storageInfo.persistentConfigured});
    } catch (error) {
      if (filename) {
        try { await deleteUploadedMedia(filename); } catch { /* best-effort cleanup */ }
      }
      res.status(500).json({ok: false, provider: storageInfo.provider, persistentConfigured: storageInfo.persistentConfigured, error: error instanceof Error ? error.message : 'STORAGE_SELF_TEST_FAILED'});
    }
  });

  // Official celebrity verification is admin-controlled; users cannot award this badge to themselves.
  app.post('/api/admin/users/:id/celebrity-verification', (req, res) => {
    if (!h.extractAdminSession(req)) {
      res.status(403).json({error: 'هذه العملية متاحة للإدارة فقط'});
      return;
    }
    const verified = (req.body as Record<string, unknown>)?.verified === true ? 1 : 0;
    const target = db.prepare('SELECT id FROM users WHERE id = ? OR lower(username) = ?').get(req.params.id, req.params.id.toLowerCase()) as {id: string} | undefined;
    if (!target) {
      res.status(404).json({error: 'الحساب غير موجود'});
      return;
    }
    db.prepare('UPDATE users SET is_celebrity_verified = ? WHERE id = ?').run(verified, target.id);
    db.prepare('INSERT INTO moderation_audit_logs (id, admin_label, action, target_type, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').run(
      `mod-${crypto.randomUUID()}`, 'admin-session', verified ? 'verify_celebrity' : 'revoke_celebrity_verification', 'user', target.id,
      String((req.body as Record<string, unknown>)?.reason || '').slice(0, 240), new Date().toISOString()
    );
    res.json({ok: true, isCelebrityVerified: Boolean(verified)});
  });

  // ==================== 5. XP, QUESTS, CHALLENGES, SEASONS, COSMETICS ====================

  app.get('/api/gamification/overview', (req, res) => {
    const session = h.extractUserSession(req);
    const seasonRow = db.prepare('SELECT * FROM seasons WHERE is_active = 1 LIMIT 1').get() as
      | Record<string, unknown>
      | undefined;
    const questRows = db.prepare('SELECT * FROM daily_quests').all() as Record<string, unknown>[];
    const challengeRows = db.prepare('SELECT * FROM weekly_challenges').all() as Record<string, unknown>[];
    const cosmeticRows = db.prepare('SELECT * FROM cosmetics_catalog ORDER BY min_level ASC').all() as Record<string, unknown>[];

    let userStats: Record<string, unknown> | null = null;
    let unlockedCosmeticIds: string[] = [];
    let achievements: Record<string, unknown>[] = [];
    let completedQuestIds: string[] = [];
    let profileTheme: Record<string, unknown> = {};

    if (session?.userId) {
      const u = db
        .prepare('SELECT xp, level, daily_streak, last_daily_claim_at, profile_theme_json, is_celebrity_verified FROM users WHERE id = ?')
        .get(session.userId) as Record<string, unknown> | undefined;
      if (u) {
        try {
          profileTheme = JSON.parse(String(u.profile_theme_json || '{}')) as Record<string, unknown>;
        } catch {
          profileTheme = {};
        }
        userStats = {
          xp: Number(u.xp || 0),
          level: Number(u.level || 1),
          dailyStreak: Number(u.daily_streak || 0),
          isCelebrityVerified: Boolean(u.is_celebrity_verified),
          lastDailyClaimAt: String(u.last_daily_claim_at || ''),
          profileTheme,
          xpNotice: 'نقاط XP تفتح مكافآت تجميلية داخل المنصة فقط ولا تُحوّل إلى أموال.',
        };
        // Repair historical accounts too: unlock every non-seasonal item already earned by level.
      // Previously this happened only when XP was granted, so users whose level predated the catalog
      // (or whose catalog was seeded later) could see an empty cosmetics shelf forever.
      const eligibleCosmetics = db
        .prepare('SELECT id FROM cosmetics_catalog WHERE is_seasonal = 0 AND min_level <= ? AND (celebrity_only = 0 OR ? = 1)')
        .all(Number(u.level || 1), Number(u.is_celebrity_verified || 0)) as {id: string}[];
      const unlockCosmetic = db.prepare(
        'INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, unlocked_at) VALUES (?, ?, ?)'
      );
      const unlockedAt = new Date().toISOString();
      for (const cosmetic of eligibleCosmetics) unlockCosmetic.run(session.userId, cosmetic.id, unlockedAt);

      unlockedCosmeticIds = (
        db.prepare('SELECT cosmetic_id FROM user_cosmetics WHERE user_id = ?').all(session.userId) as {
          cosmetic_id: string;
        }[]
      ).map((r) => r.cosmetic_id);
      achievements = db
        .prepare('SELECT * FROM user_achievements WHERE user_id = ? ORDER BY unlocked_at DESC')
        .all(session.userId) as Record<string, unknown>[];
      const todayPrefix = new Date().toISOString().slice(0, 10);
      completedQuestIds = (
        db
          .prepare('SELECT action_key FROM xp_ledger WHERE user_id = ? AND created_at LIKE ?')
          .all(session.userId, `${todayPrefix}%`) as {action_key: string}[]
      ).map((r) => r.action_key);
      }
    }

    const joinedChallengeIds = new Set<string>(
      session?.userId
        ? (
            db
              .prepare('SELECT challenge_id FROM challenge_entries WHERE user_id = ?')
              .all(session.userId) as {challenge_id: string}[]
          ).map((r) => r.challenge_id)
        : []
    );

    const today = new Date().toISOString().slice(0, 10);
    const userLevel = userStats ? Number(userStats.level || 1) : 1;
    const isCelebrityVerified = Boolean(userStats?.isCelebrityVerified);
    const equippedFrameId = String(profileTheme.frameId || '');
    const equippedBgThemeId = String(profileTheme.bgThemeId || '');
    const equippedCoverId = String(profileTheme.coverId || '');
    const equippedBadgeId = String(profileTheme.badgeId || '');

    const season = seasonRow
      ? {
          ...seasonRow,
          title: String(seasonRow.name_ar || seasonRow.name_en || 'Season 1'),
        }
      : null;

    const quests = questRows.map((q) => {
      const actionType = String(q.action_type || '');
      const title = String(q.title_ar || q.title_en || '');
      const completed = completedQuestIds.some((k) => k.includes(actionType));
      return {
        ...q,
        code: actionType,
        title,
        targetCount: 1,
        progress: completed ? 1 : 0,
        xpReward: Number(q.xp_reward || 0),
        completed,
      };
    });

    const challenges = challengeRows.map((c) => {
      const id = String(c.id);
      const entriesCount = (
        db.prepare('SELECT COUNT(*) as cnt FROM challenge_entries WHERE challenge_id = ?').get(id) as {cnt: number}
      ).cnt;
      return {
        ...c,
        title: String(c.title_ar || c.title_en || ''),
        gameId: String(c.game_id || 'all'),
        rewardBadge: String(c.badge_reward_id || ''),
        endsAt: String(c.ends_at || ''),
        joined: joinedChallengeIds.has(id),
        entriesCount,
      };
    });

    const cosmetics = cosmeticRows.map((cos) => {
      const id = String(cos.id);
      const kind = String(cos.kind || 'frame');
      const title = String(cos.title_ar || cos.title_en || '');
      const minLevel = Number(cos.min_level || 1);
      const vipRequired = Boolean(cos.is_seasonal);
      const celebrityOnly = Boolean(cos.celebrity_only);
      const unlocked = (!celebrityOnly || isCelebrityVerified) && (unlockedCosmeticIds.includes(id) || (!vipRequired && userLevel >= minLevel));
      const equipped = equippedFrameId === id || equippedBgThemeId === id || equippedCoverId === id || equippedBadgeId === id;
      return {
        ...cos,
        title,
        name: title,
        cosmetic_type: kind,
        itemType: kind,
        minLevel,
        vipRequired,
        celebrityOnly,
        previewColor: String(cos.preview_value || '#7C3AED'),
        unlocked,
        equipped,
      };
    });

    res.json({
      season,
      quests,
      challenges,
      cosmetics,
      userStats,
      profileTheme,
      xp: userStats ? Number(userStats.xp || 0) : 0,
      level: userLevel,
      dailyStreak: userStats ? Number(userStats.dailyStreak || 0) : 0,
      claimedToday: Boolean(userStats && String(userStats.lastDailyClaimAt || '').slice(0, 10) === today),
      unlockedCosmeticIds,
      achievements,
      completedQuestIds,
    });
  });

  app.post('/api/gamification/daily-claim', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    // Server UTC date prevents device clock manipulation
    const today = new Date().toISOString().slice(0, 10);
    const u = db
      .prepare('SELECT last_daily_claim_at, daily_streak FROM users WHERE id = ?')
      .get(session.userId) as {last_daily_claim_at: string; daily_streak: number} | undefined;
    if (!u) return;
    if (u.last_daily_claim_at.slice(0, 10) === today) {
      res.status(409).json({error: 'تم استلام مكافأة الدخول اليومية مسبقاً اليوم'});
      return;
    }
    const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
    const nextStreak = u.last_daily_claim_at.slice(0, 10) === yesterday ? u.daily_streak + 1 : 1;
    db.prepare('UPDATE users SET last_daily_claim_at = ?, daily_streak = ? WHERE id = ?').run(
      new Date().toISOString(),
      nextStreak,
      session.userId
    );
    const xpRes = grantXpSafely(session.userId, 'daily_login', `daily_login:${today}`, 30);
    res.json({ok: true, dailyStreak: nextStreak, ...xpRes});
  });

  app.post('/api/challenges/:id/enter', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const chal = db.prepare('SELECT * FROM weekly_challenges WHERE id = ?').get(req.params.id) as
      | {id: string; game_id: string; xp_reward: number; badge_reward_id: string}
      | undefined;
    if (!chal) {
      res.status(404).json({error: 'التحدي غير موجود'});
      return;
    }
    const body = (req.body || {}) as Record<string, unknown>;
    let postId = String(body.postId || '').trim();
    let videoId = String(body.videoId || '').trim();
    // Auto-link latest post/video when mobile submits direct challenge participation ({})
    if (!postId && !videoId) {
      const latestPost = db
        .prepare("SELECT id FROM community_posts WHERE author_id = ? AND moderation_status = 'active' ORDER BY created_at DESC LIMIT 1")
        .get(session.userId) as {id: string} | undefined;
      if (latestPost) {
        postId = latestPost.id;
      } else {
        const latestVideo = db
          .prepare("SELECT id FROM short_videos WHERE author_id = ? AND moderation_status = 'active' ORDER BY created_at DESC LIMIT 1")
          .get(session.userId) as {id: string} | undefined;
        if (latestVideo) videoId = latestVideo.id;
      }
    }
    try {
      db.prepare(
        'INSERT INTO challenge_entries (id, challenge_id, user_id, post_id, video_id, created_at) VALUES (?, ?, ?, ?, ?, ?)'
      ).run(`cent-${crypto.randomUUID()}`, chal.id, session.userId, postId, videoId, new Date().toISOString());
    } catch {
      res.status(409).json({error: 'أنت مشارك بالفعل في هذا التحدي'});
      return;
    }
    const xpRes = grantXpSafely(session.userId, `challenge:${chal.id}`, `challenge:${chal.id}`, chal.xp_reward);
    if (chal.badge_reward_id) {
      db.prepare('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, unlocked_at) VALUES (?, ?, ?)').run(
        session.userId,
        chal.badge_reward_id,
        new Date().toISOString()
      );
    }
    res.status(201).json({ok: true, ...xpRes});
  });

  app.post('/api/cosmetics/equip', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const u = db.prepare('SELECT level, profile_theme_json, is_celebrity_verified FROM users WHERE id = ?').get(session.userId) as {
      level: number;
      profile_theme_json: string;
      is_celebrity_verified: number;
    };
    const current = JSON.parse(u.profile_theme_json || '{}') as Record<string, unknown>;
    let nextFrameId = body.frameId !== undefined ? String(body.frameId) : current.frameId;
    let nextBgThemeId = body.bgThemeId !== undefined ? String(body.bgThemeId) : current.bgThemeId;
    let nextCoverId = body.coverId !== undefined ? String(body.coverId) : current.coverId;
    let nextBadgeId = current.badgeId;

    if (body.cosmeticId !== undefined) {
      const cosId = String(body.cosmeticId || '').trim();
      const cos = db
        .prepare('SELECT id, kind, min_level, is_seasonal, celebrity_only FROM cosmetics_catalog WHERE id = ?')
        .get(cosId) as {id: string; kind: string; min_level: number; is_seasonal: number; celebrity_only: number} | undefined;
      if (!cos) {
        res.status(404).json({error: 'العنصر التجميلي غير موجود'});
        return;
      }
      if (cos.celebrity_only && !u.is_celebrity_verified) {
        res.status(403).json({error: 'هذا اللون الحصري متاح للحسابات المشهورة الموثقة فقط'});
        return;
      }
      const existingUnlock = db.prepare('SELECT 1 FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?').get(session.userId, cosId);
      const earnedByLevel = !cos.is_seasonal && (!cos.celebrity_only || Boolean(u.is_celebrity_verified)) && Number(u.level || 1) >= Number(cos.min_level || 1);
      // Restore level-earned cosmetics for older accounts even if the overview endpoint was never opened.
      if (!existingUnlock && earnedByLevel) {
        db.prepare('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, unlocked_at) VALUES (?, ?, ?)').run(session.userId, cosId, new Date().toISOString());
      }
      if (!existingUnlock && !earnedByLevel) {
        res.status(403).json({error: 'يجب فتح هذا التزيين أولاً عبر XP أو مكافأة الموسم'});
        return;
      }
      if (cos.kind === 'frame') {
        nextFrameId = cos.id;
      } else if (cos.kind === 'cover') {
        nextCoverId = cos.id;
      } else if (cos.kind === 'badge') {
        nextBadgeId = cos.id;
      } else {
        nextBgThemeId = cos.id;
      }
    }

    // Legacy clients may still send direct slot IDs; apply the same catalog, level and celebrity checks.
    const directSlots = [
      {value: body.frameId, expectedKind: 'frame'},
      {value: body.bgThemeId, expectedKind: 'theme'},
      {value: body.coverId, expectedKind: 'cover'},
    ].filter((slot) => slot.value !== undefined && String(slot.value || '').trim() !== '');
    for (const slot of directSlots) {
      const requestedId = String(slot.value || '').trim();
      const directCosmetic = db
        .prepare('SELECT id, kind, min_level, is_seasonal, celebrity_only FROM cosmetics_catalog WHERE id = ?')
        .get(requestedId) as {id: string; kind: string; min_level: number; is_seasonal: number; celebrity_only: number} | undefined;
      if (!directCosmetic || directCosmetic.kind !== slot.expectedKind) {
        res.status(400).json({error: 'معرّف التزيين غير صالح'});
        return;
      }
      if (directCosmetic.celebrity_only && !u.is_celebrity_verified) {
        res.status(403).json({error: 'ألوان الملف الشخصي حصرية للمشاهير الموثقين'});
        return;
      }
      const directUnlock = db.prepare('SELECT 1 FROM user_cosmetics WHERE user_id = ? AND cosmetic_id = ?').get(session.userId, requestedId);
      const directEarned = !directCosmetic.is_seasonal &&
        (!directCosmetic.celebrity_only || Boolean(u.is_celebrity_verified)) &&
        Number(u.level || 1) >= Number(directCosmetic.min_level || 1);
      if (!directUnlock && directEarned) {
        db.prepare('INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, unlocked_at) VALUES (?, ?, ?)').run(session.userId, requestedId, new Date().toISOString());
      } else if (!directUnlock) {
        res.status(403).json({error: 'يجب فتح هذا التزيين أولاً عبر XP أو مكافأة الموسم'});
        return;
      }
    }

    const updated = {
      ...current,
      frameId: nextFrameId,
      bgThemeId: nextBgThemeId,
      coverId: nextCoverId,
      badgeId: nextBadgeId,
      sectionOrder: Array.isArray(body.sectionOrder) ? body.sectionOrder.map(String) : current.sectionOrder,
    };
    db.prepare('UPDATE users SET profile_theme_json = ? WHERE id = ?').run(
      JSON.stringify(updated),
      session.userId
    );
    res.json({ok: true, profileTheme: updated, level: Number(u.level || 1)});
  });

  // ==================== 6. GROUPS, CLANS, TOURNAMENTS, LFG ====================

  app.get('/api/community-hub', (req, res) => {
    const session = h.extractUserSession(req);
    const groupRows = db
      .prepare('SELECT * FROM gaming_groups ORDER BY members_count DESC, created_at DESC')
      .all() as Record<string, unknown>[];
    const clanRows = db
      .prepare('SELECT * FROM clans ORDER BY points DESC, members_count DESC')
      .all() as Record<string, unknown>[];
    const tournamentRows = db
      .prepare('SELECT * FROM tournaments ORDER BY created_at DESC')
      .all() as Record<string, unknown>[];
    const lfg = db
      .prepare(
        `SELECT l.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.is_vip, u.account_type
         FROM lfg_requests l JOIN users u ON u.id = l.user_id
         WHERE l.status = 'open' ORDER BY l.created_at DESC LIMIT 30`
      )
      .all() as Record<string, unknown>[];

    const myGroupIds = session?.userId
      ? (
          db
            .prepare("SELECT group_id FROM group_members WHERE user_id = ? AND status = 'active'")
            .all(session.userId) as {group_id: string}[]
        ).map((r) => r.group_id)
      : [];
    const myGroupSet = new Set(myGroupIds);

    const myClanIds = session?.userId
      ? (
          db
            .prepare("SELECT clan_id FROM clan_members WHERE user_id = ? AND status = 'active'")
            .all(session.userId) as {clan_id: string}[]
        ).map((r) => r.clan_id)
      : [];
    const myClanSet = new Set(myClanIds);

    const myTournamentSet = new Set(
      session?.userId
        ? (
            db
              .prepare('SELECT tournament_id FROM tournament_entries WHERE user_id = ?')
              .all(session.userId) as {tournament_id: string}[]
          ).map((r) => r.tournament_id)
        : []
    );

    const groups = groupRows.map((g) => {
      const id = String(g.id);
      return {
        ...g,
        gameId: String(g.game_id || 'all'),
        membersCount: Number(g.members_count || 1),
        isMember: myGroupSet.has(id),
      };
    });

    const clans = clanRows.map((c) => {
      const id = String(c.id);
      return {
        ...c,
        gameId: String(c.game_id || 'all'),
        membersCount: Number(c.members_count || 1),
        isMember: myClanSet.has(id),
      };
    });

    const tournaments = tournamentRows.map((tr) => {
      const id = String(tr.id);
      const prize = String(tr.prize_note || '');
      const participantsCount = (
        db.prepare('SELECT COUNT(*) as c FROM tournament_entries WHERE tournament_id = ?').get(id) as {
          c: number;
        }
      ).c;
      return {
        ...tr,
        gameId: String(tr.game_id || 'all'),
        prize_label: prize,
        prizeLabel: prize,
        startsAt: String(tr.starts_at || ''),
        participantsCount,
        isRegistered: myTournamentSet.has(id),
      };
    });

    res.json({
      groups,
      myGroupIds,
      clans,
      myClanIds,
      tournaments,
      lfg: lfg.map((r) => {
        const id = String(r.id);
        const displayName = String(r.display_name || r.username || 'Player');
        const playStyle = String(r.play_style || 'competitive');
        const applicantsCount = (
          db.prepare('SELECT COUNT(*) as c FROM lfg_applicants WHERE lfg_id = ?').get(id) as {c: number}
        ).c;
        return {
          id,
          userId: String(r.user_id),
          username: String(r.username),
          displayName,
          creatorName: displayName,
          creatorDisplayName: displayName,
          avatarColor: String(r.avatar_color),
          avatarUrl: String(r.avatar_url || ''),
          isVip: Boolean(r.is_vip),
          gameId: String(r.game_id),
          platform: String(r.platform),
          language: String(r.language),
          regionGeneral: String(r.region_general),
          skillLevel: String(r.skill_level),
          playStyle,
          mode: playStyle,
          micRequired: true,
          note: String(r.note),
          maxPlayers: Number(r.max_players),
          applicantsCount,
        };
      }),
    });
  });

  app.post('/api/groups', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = req.body as Record<string, unknown>;
    const name = String(body.name || '').trim().slice(0, 80);
    if (name.length < 3) {
      res.status(400).json({error: 'اسم المجموعة قصير جداً'});
      return;
    }
    const id = `grp-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO gaming_groups (id, name, description, game_id, platform, privacy, owner_id, members_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)'
    ).run(
      id,
      name,
      String(body.description || '').slice(0, 300),
      String(body.gameId || 'all'),
      String(body.platform || 'All'),
      body.privacy === 'private' ? 'private' : 'public',
      session.userId,
      now
    );
    db.prepare("INSERT INTO group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 'owner', 'active', ?)").run(
      id,
      session.userId,
      now
    );
    res.status(201).json({id});
  });

  app.post('/api/groups/:id/join', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const grp = db.prepare('SELECT id, privacy FROM gaming_groups WHERE id = ?').get(req.params.id) as
      | {id: string; privacy: string}
      | undefined;
    if (!grp) {
      res.status(404).json({error: 'المجموعة غير موجودة'});
      return;
    }
    const existing = db
      .prepare('SELECT status FROM group_members WHERE group_id = ? AND user_id = ?')
      .get(grp.id, session.userId) as {status: string} | undefined;
    if (existing) {
      if (existing.status === 'banned') {
        res.status(403).json({error: 'أنت محظور من هذه المجموعة'});
        return;
      }
      db.prepare('DELETE FROM group_members WHERE group_id = ? AND user_id = ?').run(grp.id, session.userId);
      db.prepare('UPDATE gaming_groups SET members_count = MAX(1, members_count - 1) WHERE id = ?').run(grp.id);
      res.json({status: 'left', joined: false});
      return;
    }
    const status = grp.privacy === 'private' ? 'pending' : 'active';
    db.prepare("INSERT INTO group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 'member', ?, ?)").run(
      grp.id,
      session.userId,
      status,
      new Date().toISOString()
    );
    if (status === 'active') {
      db.prepare('UPDATE gaming_groups SET members_count = members_count + 1 WHERE id = ?').run(grp.id);
    }
    res.json({status, joined: status === 'active'});
  });

  app.post('/api/clans', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = req.body as Record<string, unknown>;
    const name = String(body.name || '').trim().slice(0, 50);
    const tag = String(body.tag || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (name.length < 3 || tag.length < 2) {
      res.status(400).json({error: 'اسم الفريق ورمز التاغ (2-6 أحرف إنجليزية) مطلوبان'});
      return;
    }
    const id = `clan-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    try {
      db.prepare(
        'INSERT INTO clans (id, name, tag, emblem_color, description, game_id, leader_id, points, members_count, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, 100, 1, ?)'
      ).run(id, name, tag, String(body.emblemColor || '#9333EA'), String(body.description || '').slice(0, 240), String(body.gameId || 'all'), session.userId, now);
      db.prepare("INSERT INTO clan_members (clan_id, user_id, rank_title, status, joined_at) VALUES (?, ?, 'leader', 'active', ?)").run(id, session.userId, now);
    } catch {
      res.status(409).json({error: 'اسم الفريق أو التاغ مستخدم مسبقاً'});
      return;
    }
    res.status(201).json({id});
  });

  app.post('/api/clans/:id/join', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const exists = db.prepare('SELECT 1 FROM clan_members WHERE clan_id = ? AND user_id = ?').get(req.params.id, session.userId);
    if (exists) {
      db.prepare('DELETE FROM clan_members WHERE clan_id = ? AND user_id = ?').run(req.params.id, session.userId);
      db.prepare('UPDATE clans SET members_count = MAX(1, members_count - 1) WHERE id = ?').run(req.params.id);
      res.json({joined: false});
    } else {
      db.prepare("INSERT INTO clan_members (clan_id, user_id, rank_title, status, joined_at) VALUES (?, ?, 'member', 'active', ?)").run(
        req.params.id,
        session.userId,
        new Date().toISOString()
      );
      db.prepare('UPDATE clans SET members_count = members_count + 1 WHERE id = ?').run(req.params.id);
      res.json({joined: true});
    }
  });

  app.post('/api/tournaments/:id/register', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const u = db.prepare('SELECT display_name FROM users WHERE id = ?').get(session.userId) as {display_name: string};
    try {
      db.prepare(
        'INSERT INTO tournament_entries (id, tournament_id, user_id, display_name, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(`tent-${crypto.randomUUID()}`, req.params.id, session.userId, u.display_name, new Date().toISOString());
    } catch {
      res.status(409).json({error: 'أنت مسجل مسبقاً في هذه البطولة'});
      return;
    }
    res.status(201).json({ok: true});
  });

  app.post('/api/lfg', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = req.body as Record<string, unknown>;
    const id = `lfg-${crypto.randomUUID()}`;
    db.prepare(
      'INSERT INTO lfg_requests (id, user_id, game_id, platform, language, region_general, skill_level, play_style, note, max_players, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)'
    ).run(
      id,
      session.userId,
      String(body.gameId || 'freefire'),
      String(body.platform || 'Mobile'),
      String(body.language || 'ar'),
      String(body.regionGeneral || 'شمال أفريقيا والشرق الأوسط').slice(0, 60),
      String(body.skillLevel || 'متوسط').slice(0, 30),
      String(body.playStyle || body.mode || 'competitive').slice(0, 40),
      String(body.note || '').slice(0, 200),
      Math.min(10, Math.max(2, Number(body.maxPlayers || 4))),
      new Date().toISOString()
    );
    res.status(201).json({id});
  });

  app.post('/api/lfg/:id/apply', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const lfg = db.prepare('SELECT user_id FROM lfg_requests WHERE id = ?').get(req.params.id) as
      | {user_id: string}
      | undefined;
    if (!lfg || lfg.user_id === session.userId) {
      res.status(400).json({error: 'طلب غير صالح'});
      return;
    }
    try {
      db.prepare('INSERT INTO lfg_applicants (id, lfg_id, user_id, created_at) VALUES (?, ?, ?, ?)').run(
        `lfga-${crypto.randomUUID()}`,
        req.params.id,
        session.userId,
        new Date().toISOString()
      );
      h.createNotification(
        lfg.user_id,
        session.userId,
        'lfg_apply',
        'طلب انضمام لجلسة لعب',
        'أبدى لاعب رغبته في الانضمام لجلستك',
        req.params.id
      );
    } catch {
      res.status(409).json({error: 'أرسلت طلباً مسبقاً'});
      return;
    }
    res.status(201).json({ok: true});
  });

  // ==================== 7. LIVE & AUDIO ROOMS (AGE-PROTECTED) ====================

  app.get('/api/live/rooms', (req, res) => {
    const session = h.extractUserSession(req);
    if (session?.userId) {
      const u = db.prepare('SELECT is_minor, account_type FROM users WHERE id = ?').get(session.userId) as
        | {is_minor: number; account_type: string}
        | undefined;
      if (u && (u.is_minor === 1 || u.account_type === 'child')) {
        res.json({
          rooms: [],
          restrictedForMinor: true,
          videoStreamReady: Boolean(process.env.LIVE_STREAM_SFU_URL),
          notice: 'الغرف الصوتية والبث المباشر مقيدة لحماية حسابات الأطفال والقاصرين.',
        });
        return;
      }
    }

    const roomRows = db
      .prepare(
        `SELECT r.*, u.username, u.display_name, u.avatar_color, u.avatar_url, u.avatar_url as avatarUrl, u.is_vip
         FROM live_rooms r JOIN users u ON u.id = r.host_id
         WHERE r.status = 'live' ORDER BY r.created_at DESC`
      )
      .all() as Record<string, unknown>[];

    const rooms = roomRows.map((r) => {
      const hostName = String(r.display_name || r.username || 'Host');
      return {
        ...r,
        hostId: String(r.host_id),
        hostName,
        hostDisplayName: hostName,
        gameId: String(r.game_id || 'all'),
        roomType: String(r.room_type || 'audio'),
        viewersCount: Number(r.viewers_count || 0),
        is_active: r.status === 'live' ? 1 : 0,
      };
    });

    const liveInfraReady = Boolean(process.env.LIVE_STREAM_SFU_URL);
    res.json({
      rooms,
      restrictedForMinor: false,
      videoStreamReady: liveInfraReady,
      liveInfraReady,
      videoStreamNotice: liveInfraReady
        ? 'Live video SFU active'
        : 'بث الفيديو المباشر متوقف مؤقتاً لحين ربط خادم وسائط SFU مستقل؛ غرف الدردشة والمزامنة الصوتية النصية المباشرة تعمل فعلياً.',
    });
  });

  app.post('/api/live/rooms', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const u = db.prepare('SELECT is_minor, account_type FROM users WHERE id = ?').get(session.userId) as {
      is_minor: number;
      account_type: string;
    };
    if (u.is_minor === 1 || u.account_type === 'child') {
      res.status(403).json({error: 'البث المباشر والغرف الصوتية غير متاحة لحسابات الأطفال'});
      return;
    }
    const body = req.body as Record<string, unknown>;
    const roomType = body.roomType === 'video' ? 'video' : 'audio';
    if (roomType === 'video' && !process.env.LIVE_STREAM_SFU_URL) {
      res.status(503).json({
        error: 'البث المرئي المباشر غير مفعّل بعد لأن بنية خادم البث SFU غير مهيأة؛ يمكنك فتح غرفة صوتية وتفاعلية الآن.',
        errorCode: 'ERR_LIVE_INFRA_NOT_READY',
      });
      return;
    }
    const title = String(body.title || '').trim().slice(0, 100);
    if (title.length < 3) {
      res.status(400).json({error: 'عنوان الغرفة مطلوب'});
      return;
    }
    const id = `room-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare(
      'INSERT INTO live_rooms (id, host_id, room_type, title, game_id, status, viewers_count, stream_infra_ready, created_at) VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)'
    ).run(id, session.userId, roomType, title, String(body.gameId || 'all'), 'live', roomType === 'audio' ? 1 : 0, now);
    db.prepare('INSERT INTO live_room_participants (room_id, user_id, joined_at) VALUES (?, ?, ?)').run(
      id,
      session.userId,
      now
    );
    res.status(201).json({id});
  });

  app.post('/api/live/rooms/:id/join', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const u = db.prepare('SELECT is_minor, account_type FROM users WHERE id = ?').get(session.userId) as {
      is_minor: number;
      account_type: string;
    };
    if (u.is_minor === 1 || u.account_type === 'child') {
      res.status(403).json({error: 'ممنوع لحسابات الأطفال'});
      return;
    }
    const part = db
      .prepare('SELECT is_banned FROM live_room_participants WHERE room_id = ? AND user_id = ?')
      .get(req.params.id, session.userId) as {is_banned: number} | undefined;
    if (part?.is_banned) {
      res.status(403).json({error: 'تم حظرك من هذه الغرفة'});
      return;
    }
    db.prepare('INSERT OR IGNORE INTO live_room_participants (room_id, user_id, joined_at) VALUES (?, ?, ?)').run(
      req.params.id,
      session.userId,
      new Date().toISOString()
    );
    const cnt = (
      db
        .prepare('SELECT COUNT(*) as c FROM live_room_participants WHERE room_id = ? AND is_banned = 0')
        .get(req.params.id) as {c: number}
    ).c;
    db.prepare('UPDATE live_rooms SET viewers_count = ? WHERE id = ?').run(cnt, req.params.id);
    const rawMessages = db
      .prepare(
        `SELECT m.*, u.username, u.display_name FROM live_room_messages m JOIN users u ON u.id = m.sender_id WHERE m.room_id = ? ORDER BY m.created_at DESC LIMIT 30`
      )
      .all(req.params.id) as Record<string, unknown>[];
    const messages = rawMessages.reverse().map((m) => {
      const senderName = String(m.display_name || m.username || 'Player');
      const createdAt = String(m.created_at || '');
      return {
        ...m,
        roomId: String(m.room_id),
        senderId: String(m.sender_id),
        senderName,
        createdAt,
      };
    });
    res.json({viewersCount: cnt, messages});
  });

  app.post('/api/live/rooms/:id/messages', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const part = db
      .prepare('SELECT is_muted, is_banned FROM live_room_participants WHERE room_id = ? AND user_id = ?')
      .get(req.params.id, session.userId) as {is_muted: number; is_banned: number} | undefined;
    if (!part || part.is_banned || part.is_muted) {
      res.status(403).json({error: 'لا يمكنك الإرسال في هذه الغرفة'});
      return;
    }
    const content = String((req.body as Record<string, unknown>).content || '').trim().slice(0, 300);
    if (!content) {
      res.status(400).json({error: 'الرسالة فارغة'});
      return;
    }
    const sender = db
      .prepare('SELECT username, display_name FROM users WHERE id = ?')
      .get(session.userId) as {username: string; display_name: string} | undefined;
    const senderName = sender?.display_name || sender?.username || 'Player';
    const id = `rmsg-${crypto.randomUUID()}`;
    const now = new Date().toISOString();
    db.prepare('INSERT INTO live_room_messages (id, room_id, sender_id, content, created_at) VALUES (?, ?, ?, ?, ?)').run(
      id,
      req.params.id,
      session.userId,
      content,
      now
    );
    res.status(201).json({
      id,
      roomId: req.params.id,
      room_id: req.params.id,
      sender_id: session.userId,
      senderId: session.userId,
      username: sender?.username || '',
      display_name: sender?.display_name || senderName,
      senderName,
      content,
      createdAt: now,
      created_at: now,
    });
  });

  app.post('/api/live/rooms/:id/end', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const room = db.prepare('SELECT host_id FROM live_rooms WHERE id = ?').get(req.params.id) as
      | {host_id: string}
      | undefined;
    if (!room || room.host_id !== session.userId) {
      res.status(403).json({error: 'صاحب الغرفة فقط يمكنه إنهاؤها'});
      return;
    }
    db.prepare("UPDATE live_rooms SET status = 'ended', ended_at = ? WHERE id = ?").run(
      new Date().toISOString(),
      req.params.id
    );
    res.json({ok: true});
  });

  // ==================== 8. EXPLORE, HASHTAGS, GUIDES, RATINGS, TRIVIA, CALENDAR, SERVERS ====================

  app.get('/api/explore', (req, res) => {
    const session = h.extractUserSession(req);
    const blockedIds = h.getBlockedUserIds(session?.userId);

    const rawVideos = db
      .prepare(
        `SELECT v.id, v.title, v.game_id, v.likes_count, v.cover_url, v.author_id,
                u.username, u.is_private, u.is_minor, u.account_type, u.birth_year
         FROM short_videos v
         JOIN users u ON u.id = v.author_id
         WHERE v.moderation_status = 'active'
           AND u.is_private = 0
           AND u.is_minor = 0
           AND u.account_type != 'child'
         ORDER BY v.likes_count DESC
         LIMIT 32`
      )
      .all() as Array<Record<string, unknown>>;
    const videos = rawVideos
      .filter((v) => !h.isRowMinor(v) && h.canViewUserContent(session?.userId, String(v.author_id)))
      .slice(0, 8)
      .map((v) => ({
        id: String(v.id),
        title: String(v.title),
        game_id: String(v.game_id),
        likes_count: Number(v.likes_count || 0),
        cover_url: String(v.cover_url || ''),
        username: String(v.username || ''),
      }));

    const games = db.prepare('SELECT * FROM games ORDER BY followers_count DESC LIMIT 8').all();
    const rawCreators = db
      .prepare(
        `SELECT id, username, display_name, avatar_color, avatar_url, avatar_url as avatarUrl,
                is_vip, level, xp, account_type, is_private, is_minor, birth_year
         FROM users
         WHERE is_private = 0 AND is_minor = 0 AND account_type != 'child'
         ORDER BY xp DESC, is_vip DESC
         LIMIT 32`
      )
      .all() as Array<Record<string, unknown>>;
    const creators = rawCreators
      .filter((c) => !h.isRowMinor(c) && !blockedIds.has(String(c.id)))
      .slice(0, 8)
      .map((c) => ({
        id: String(c.id),
        username: String(c.username),
        display_name: String(c.display_name),
        avatar_color: String(c.avatar_color),
        avatar_url: String(c.avatar_url || ''),
        avatarUrl: String(c.avatarUrl || ''),
        is_vip: Number(c.is_vip || 0),
        level: Number(c.level || 1),
        xp: Number(c.xp || 0),
        account_type: String(c.account_type || 'personal'),
      }));

    const challenges = db.prepare('SELECT * FROM weekly_challenges LIMIT 5').all();
    const news = db
      .prepare('SELECT id, game_id, title, category, credibility, image_url FROM news_articles ORDER BY published_at DESC LIMIT 6')
      .all();

    // Compute real trending hashtags from public non-minor posts only
    const tagCounts = new Map<string, number>();
    const postRows = db
      .prepare(
        `SELECT p.content, p.hashtags_json, p.author_id, u.is_private, u.is_minor, u.account_type, u.birth_year
         FROM community_posts p
         JOIN users u ON u.id = p.author_id
         WHERE p.moderation_status = 'active'
           AND u.is_private = 0
           AND u.is_minor = 0
           AND u.account_type != 'child'
         ORDER BY p.created_at DESC
         LIMIT 80`
      )
      .all() as Array<Record<string, unknown>>;
    for (const p of postRows) {
      if (h.isRowMinor(p) || !h.canViewUserContent(session?.userId, String(p.author_id))) continue;
      const explicit = safeParseStringArray(p.hashtags_json);
      for (const tg of explicit) {
        const clean = tg.startsWith('#') ? tg : `#${tg}`;
        tagCounts.set(clean, (tagCounts.get(clean) || 0) + 1);
      }
      const matches = String(p.content || '').match(/#[\p{L}\p{N}_]+/gu) || [];
      for (const m of matches) {
        tagCounts.set(m, (tagCounts.get(m) || 0) + 1);
      }
    }
    if (tagCounts.size === 0) {
      ['#GTA6', '#Minecraft', '#FreeFire', '#FICG', '#Gaming', '#EASportsFC'].forEach((t, i) =>
        tagCounts.set(t, 25 - i * 3)
      );
    }
    const trendingHashtags = Array.from(tagCounts.entries())
      .map(([tag, count]) => ({tag, count}))
      .sort((a, b) => b.count - a.count)
      .slice(0, 12);

    res.json({
      videos,
      games,
      creators,
      challenges,
      news,
      trendingHashtags,
      viewerAuthenticated: Boolean(session),
    });
  });

  app.get('/api/knowledge-hub', (req, res) => {
    const session = h.extractUserSession(req);
    const gameId = String(req.query.gameId || 'all');
    const rawLang = String(req.query.lang || req.headers['accept-language'] || 'ar').toLowerCase();
    const lang: 'ar' | 'en' | 'fr' = rawLang.startsWith('fr') ? 'fr' : rawLang.startsWith('en') ? 'en' : 'ar';

    const gamesRows = db.prepare('SELECT id, name FROM games').all() as Array<{id: string; name: string}>;
    const gameNameById = new Map(gamesRows.map((g) => [g.id, g.name]));

    const wishlistGameIds = session?.userId
      ? (db.prepare('SELECT game_id FROM game_wishlist WHERE user_id = ?').all(session.userId) as {game_id: string}[]).map(
          (r) => r.game_id
        )
      : [];
    const wishlistSet = new Set(wishlistGameIds);

    const calendarRows = db.prepare('SELECT * FROM game_releases_calendar ORDER BY event_date ASC').all() as Record<string, unknown>[];
    const calendar = calendarRows.map((c) => {
      const gId = String(c.game_id);
      const gName = gameNameById.get(gId) || gId;
      const releaseType = String(c.release_type || 'update');
      const eventDate = String(c.event_date || '');
      const title = String(c.title || '');
      const details = String(c.details || '');
      return {
        ...c,
        gameId: gId,
        game_name: gName,
        gameName: gName,
        release_date: eventDate,
        releaseDate: eventDate,
        platforms_label: releaseType,
        platforms: releaseType,
        summary: details ? `${title} — ${details}` : title,
        wishlisted: wishlistSet.has(gId),
      };
    });

    const guideRows = (
      gameId === 'all'
        ? db
            .prepare('SELECT g.*, u.username, u.display_name FROM game_guides g JOIN users u ON u.id = g.author_id ORDER BY g.saved_count DESC')
            .all()
        : db
            .prepare('SELECT g.*, u.username, u.display_name FROM game_guides g JOIN users u ON u.id = g.author_id WHERE g.game_id = ? ORDER BY g.saved_count DESC')
            .all(gameId)
    ) as Record<string, unknown>[];
    const guides = guideRows
      .filter((g) => h.canViewUserContent(session?.userId, String(g.author_id)))
      .map((g) => ({
        ...g,
        gameId: String(g.game_id),
        authorName: String(g.display_name || g.username || 'Player'),
        createdAt: String(g.created_at),
      }));

    const ratingsAgg = db
      .prepare('SELECT game_id, ROUND(AVG(score), 1) as avg_score, COUNT(*) as count FROM game_ratings GROUP BY game_id')
      .all();
    const ratingsList = db
      .prepare(
        'SELECT r.*, u.username, u.display_name FROM game_ratings r JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC LIMIT 30'
      )
      .all();

    const screenshotRows = db
      .prepare(
        'SELECT s.*, u.username, u.display_name FROM game_screenshots s JOIN users u ON u.id = s.author_id ORDER BY s.created_at DESC LIMIT 40'
      )
      .all() as Record<string, unknown>[];
    const screenshots = screenshotRows
      .filter((s) => h.canViewUserContent(session?.userId, String(s.author_id)))
      .slice(0, 24)
      .map((s) => ({
        ...s,
        gameId: String(s.game_id),
        authorName: String(s.display_name || s.username || 'Player'),
        imageUrl: String(s.image_url || ''),
      }));

    const triviaRows = db
      .prepare('SELECT id, game_id, difficulty, question_ar, question_en, question_fr, options_json, xp_reward FROM trivia_questions')
      .all() as Record<string, unknown>[];
    const trivia = triviaRows.map((t) => {
      let opts: string[] = [];
      try {
        const parsed = JSON.parse(String(t.options_json || '[]'));
        if (Array.isArray(parsed)) opts = parsed.map((o) => String(o));
      } catch {
        opts = [];
      }
      const localizedQuestion =
        lang === 'fr'
          ? String(t.question_fr || t.question_en || t.question_ar)
          : lang === 'en'
            ? String(t.question_en || t.question_ar)
            : String(t.question_ar || t.question_en);
      return {
        ...t,
        gameId: String(t.game_id),
        question: localizedQuestion,
        options: opts,
        xpReward: Number(t.xp_reward || 25),
      };
    });

    const OFFICIAL_STATUS_URLS: Record<string, string> = {
      gta6: 'https://support.rockstargames.com/servicestatus',
      minecraft: 'https://help.minecraft.net',
      fortnite: 'https://status.epicgames.com',
      valorant: 'https://status.riotgames.com',
    };
    const serverStatusRows = db.prepare('SELECT * FROM game_server_statuses').all() as Record<string, unknown>[];
    const serverStatuses = serverStatusRows.map((s) => {
      const gId = String(s.game_id);
      const gName = gameNameById.get(gId) || gId;
      const officialUrl = OFFICIAL_STATUS_URLS[gId] || '';
      const sourceName = String(s.source_name || gName);
      const note = String(s.note || '');
      return {
        ...s,
        id: gId,
        gameId: gId,
        gameName: gName,
        name: gName,
        service_name: sourceName,
        status_note: note,
        note,
        official_url: officialUrl,
        officialUrl,
        url: officialUrl,
      };
    });

    res.json({
      calendar,
      releases: calendar,
      guides,
      ratingsAgg,
      ratingsList,
      screenshots,
      trivia,
      serverStatuses,
      serverStatusLinks: serverStatuses,
      wishlistGameIds,
    });
  });

  app.post('/api/wishlist/:gameId', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    let targetGameId = req.params.gameId;
    const calRow = db
      .prepare('SELECT game_id FROM game_releases_calendar WHERE id = ?')
      .get(targetGameId) as {game_id: string} | undefined;
    if (calRow?.game_id) {
      targetGameId = calRow.game_id;
    }
    const exists = db.prepare('SELECT 1 FROM game_wishlist WHERE user_id = ? AND game_id = ?').get(session.userId, targetGameId);
    if (exists) {
      db.prepare('DELETE FROM game_wishlist WHERE user_id = ? AND game_id = ?').run(session.userId, targetGameId);
      res.json({wishlisted: false, gameId: targetGameId});
    } else {
      db.prepare('INSERT INTO game_wishlist (user_id, game_id, created_at) VALUES (?, ?, ?)').run(
        session.userId,
        targetGameId,
        new Date().toISOString()
      );
      res.json({wishlisted: true, gameId: targetGameId});
    }
  });

  app.post('/api/guides', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = req.body as Record<string, unknown>;
    const title = String(body.title || '').trim().slice(0, 120);
    const content = String(body.content || '').trim().slice(0, 2000);
    if (title.length < 4 || content.length < 10) {
      res.status(400).json({error: 'العنوان ومحتوى الدليل مطلوبان'});
      return;
    }
    const id = `guide-${crypto.randomUUID()}`;
    db.prepare(
      'INSERT INTO game_guides (id, game_id, author_id, title, content, category, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, String(body.gameId || 'gta6'), session.userId, title, content, String(body.category || 'نصائح'), new Date().toISOString());
    res.status(201).json({id});
  });

  app.post('/api/games/:id/ratings', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = req.body as Record<string, unknown>;
    const score = Number(body.score);
    if (!Number.isInteger(score) || score < 1 || score > 10) {
      res.status(400).json({error: 'التقييم من 1 إلى 10'});
      return;
    }
    db.prepare(
      'INSERT OR REPLACE INTO game_ratings (id, game_id, user_id, score, reason, review_text, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      `grat-${crypto.randomUUID()}`,
      req.params.id,
      session.userId,
      score,
      String(body.reason || '').slice(0, 80),
      String(body.reviewText || '').slice(0, 500),
      new Date().toISOString()
    );
    res.json({ok: true});
  });

  app.post('/api/screenshots', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = req.body as Record<string, unknown>;
    const imageUrl = h.sanitizeUrl(String(body.imageUrl || ''));
    if (!imageUrl) {
      res.status(400).json({error: 'رابط الصورة مطلوب'});
      return;
    }
    const id = `shot-${crypto.randomUUID()}`;
    db.prepare(
      'INSERT INTO game_screenshots (id, game_id, author_id, image_url, caption, is_contest_entry, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, String(body.gameId || 'gta6'), session.userId, imageUrl, String(body.caption || '').slice(0, 200), body.isContestEntry ? 1 : 0, new Date().toISOString());
    res.status(201).json({id});
  });

  app.post('/api/trivia/:id/answer', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const body = (req.body || {}) as Record<string, unknown>;
    const rawChoice = body.chosenIndex !== undefined ? body.chosenIndex : body.optionIndex;
    const chosenIndex = rawChoice === undefined || rawChoice === null || rawChoice === '' ? NaN : Number(rawChoice);
    const q = db.prepare('SELECT * FROM trivia_questions WHERE id = ?').get(req.params.id) as
      | {id: string; options_json: string; correct_index: number; xp_reward: number}
      | undefined;
    if (!q) {
      res.status(404).json({error: 'السؤال غير موجود'});
      return;
    }
    let optsLen = 4;
    try {
      const parsed = JSON.parse(q.options_json);
      if (Array.isArray(parsed) && parsed.length > 0) optsLen = parsed.length;
    } catch {
      optsLen = 4;
    }
    if (!Number.isInteger(chosenIndex) || chosenIndex < 0 || chosenIndex >= optsLen) {
      res.status(400).json({error: 'رقم الإجابة غير صالح'});
      return;
    }
    const isCorrect = chosenIndex === q.correct_index ? 1 : 0;
    try {
      db.prepare(
        'INSERT INTO trivia_attempts (user_id, question_id, chosen_index, is_correct, created_at) VALUES (?, ?, ?, ?, ?)'
      ).run(session.userId, q.id, chosenIndex, isCorrect, new Date().toISOString());
    } catch {
      res.status(409).json({error: 'أجبت على هذا السؤال مسبقاً', correctIndex: q.correct_index});
      return;
    }
    const xpRes = isCorrect
      ? grantXpSafely(session.userId, 'trivia', `trivia:${q.id}`, q.xp_reward)
      : {granted: false, xp: 0, level: 1};
    res.json({correct: Boolean(isCorrect), correctIndex: q.correct_index, xpGranted: xpRes.granted});
  });

  // ==================== 9. FICG AI ASSISTANT (GEMINI SERVER-SIDE PROXY) ====================

  app.post('/api/ai/chat', async (req, res) => {
    const session = h.extractUserSession(req);
    const body = (req.body || {}) as Record<string, unknown>;
    const prompt = String(body.prompt ?? body.message ?? '').trim().slice(0, 1200);
    const language = String(body.language || 'ar');
    if (prompt.length < 2) {
      res.status(400).json({error: 'يرجى كتابة سؤالك أولاً'});
      return;
    }

    const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (!geminiKey) {
      res.status(503).json({
        error: 'خدمة FICG AI غير مهيأة حالياً لعدم ضبط مفتاح GEMINI_API_KEY في الخادم.',
        errorCode: 'ERR_AI_KEY_MISSING',
      });
      return;
    }

    const gamesRows = db.prepare('SELECT name, genre FROM games LIMIT 12').all() as {name: string; genre: string}[];
    const newsRows = db.prepare('SELECT title, credibility, published_at FROM news_articles ORDER BY published_at DESC LIMIT 6').all() as {
      title: string;
      credibility: string;
      published_at: string;
    }[];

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
        contents: prompt,
        config: {
          systemInstruction: `You are FICG AI, the helpful gaming assistant inside Face Intel Community Gaming (FICG).
Respond in language code "${language}" (Arabic if 'ar', French if 'fr', English if 'en').
Rules:
1. Never invent fake news or unverified leaks. Only summarize the provided verified FICG news headlines when asked about platform news.
2. Never expose private user data or pretend to post content automatically on the user's behalf.
3. Keep answers helpful, concise, and suitable for all ages.
4. End or remind briefly that AI answers may contain mistakes.
Supported FICG games: ${gamesRows.map((g) => g.name).join(', ')}.
Latest verified FICG headlines: ${newsRows.map((n) => `[${n.published_at}] ${n.title} (${n.credibility})`).join(' | ')}.`,
        },
      });
      res.json({
        reply: (response.text || '').trim(),
        disclaimer:
          language === 'fr'
            ? 'FICG AI peut faire des erreurs. Aucune publication n’est envoyée sans votre accord.'
            : language === 'en'
              ? 'FICG AI may make mistakes. Nothing is posted on your behalf without confirmation.'
              : 'ملاحظة: إجابات FICG AI إرشادية وقد تخطئ، ولا يتم نشر أي محتوى نيابة عنك دون موافقتك.',
        authenticated: Boolean(session),
      });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'تعذر الاتصال بخدمة الذكاء الاصطناعي حالياً',
        errorCode: 'ERR_AI_UPSTREAM',
      });
    }
  });

  // ==================== 10. ACCOUNT SECURITY CENTER, MUTES, NOTIF PREFS, ADMIN AUDITS ====================

  app.get('/api/security/sessions', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const rows = db
      .prepare('SELECT id, device_label, ip_hint, created_at, last_seen_at FROM user_sessions WHERE user_id = ? AND is_revoked = 0 ORDER BY last_seen_at DESC')
      .all(session.userId) as Array<{
      id: string;
      device_label: string;
      ip_hint: string;
      created_at: string;
      last_seen_at: string;
    }>;
    const currentSid = session.sid || '';
    const sessions = rows.map((r) => ({
      ...r,
      userAgent: r.device_label || 'Web/Android',
      ipHint: r.ip_hint || '',
      isCurrent: Boolean(currentSid && r.id === currentSid),
      lastActiveAt: r.last_seen_at || r.created_at,
      createdAt: r.created_at,
    }));
    res.json({sessions, currentSessionId: currentSid});
  });

  app.post('/api/security/sessions/:id/revoke', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE id = ? AND user_id = ?').run(
      req.params.id,
      session.userId
    );
    h.revokeUserSockets(session.userId, {sid: req.params.id});
    res.json({ok: true});
  });

  app.post('/api/security/sessions/revoke-others', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ? AND id != ?').run(
      session.userId,
      session.sid || ''
    );
    h.revokeUserSockets(session.userId, {excludeSid: session.sid || ''});
    res.json({ok: true});
  });

  app.post('/api/security/password', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const clientIp = h.getClientIp(req);
    const rl = h.checkPasswordChangeRateLimit(session.userId, clientIp, false, false);
    if (!rl.allowed) {
      res.setHeader('Retry-After', String(rl.retryAfterSec));
      res.status(429).json({
        error: 'تم إرسال محاولات كثيرة لتغيير كلمة المرور، يرجى الانتظار قليلاً',
        errorCode: 'ERR_RATE_LIMITED',
      });
      return;
    }
    const body = req.body as Record<string, unknown>;
    const currentPassword = String(body.currentPassword || '');
    const newPassword = String(body.newPassword || '');
    if (newPassword.length < 6 || newPassword.length > 100) {
      res.status(400).json({error: 'كلمة المرور الجديدة يجب أن تكون 6 أحرف على الأقل'});
      return;
    }
    const u = db.prepare('SELECT password_hash, role, token_version FROM users WHERE id = ?').get(session.userId) as
      | {password_hash: string; role: string; token_version?: number}
      | undefined;
    if (!u || !h.verifySecret(currentPassword, u.password_hash)) {
      h.checkPasswordChangeRateLimit(session.userId, clientIp, true, false);
      res.status(401).json({error: 'كلمة المرور الحالية غير صحيحة'});
      return;
    }
    h.checkPasswordChangeRateLimit(session.userId, clientIp, false, true);
    const nextHash = h.hashSecret(newPassword);
    const nextTv = Number(u.token_version || 1) + 1;
    db.prepare('UPDATE users SET password_hash = ?, token_version = ? WHERE id = ?').run(
      nextHash,
      nextTv,
      session.userId
    );
    db.prepare('UPDATE user_sessions SET is_revoked = 1 WHERE user_id = ? AND id != ?').run(
      session.userId,
      session.sid || ''
    );
    h.revokeUserSockets(session.userId, {minTokenVersion: nextTv});
    const freshToken = h.signToken({
      userId: session.userId,
      role: u.role || session.role || 'user',
      exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
      sid: session.sid,
      tv: nextTv,
    });
    h.setSessionCookie(res, 'ficg_session', freshToken, 7 * 24 * 60 * 60);
    res.json({ok: true, token: freshToken});
  });

  app.get('/api/mutes', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const rows = db
      .prepare('SELECT u.id, u.username, u.display_name FROM user_mutes m JOIN users u ON u.id = m.muted_id WHERE m.muter_id = ?')
      .all(session.userId);
    res.json({mutedUsers: rows});
  });

  app.post('/api/users/:id/mute', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const exists = db.prepare('SELECT 1 FROM user_mutes WHERE muter_id = ? AND muted_id = ?').get(session.userId, req.params.id);
    if (exists) {
      db.prepare('DELETE FROM user_mutes WHERE muter_id = ? AND muted_id = ?').run(session.userId, req.params.id);
      res.json({muted: false});
    } else {
      db.prepare('INSERT INTO user_mutes (muter_id, muted_id, created_at) VALUES (?, ?, ?)').run(
        session.userId,
        req.params.id,
        new Date().toISOString()
      );
      res.json({muted: true});
    }
  });

  app.get('/api/notifications/preferences', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const row = db.prepare('SELECT prefs_json FROM notification_preferences WHERE user_id = ?').get(session.userId) as
      | {prefs_json: string}
      | undefined;
    res.json({
      prefs: row
        ? JSON.parse(row.prefs_json)
        : {likes: true, comments: true, follows: true, messages: true, challenges: true, live: true, store: true},
    });
  });

  app.put('/api/notifications/preferences', (req, res) => {
    const session = requireAuth(req, res);
    if (!session) return;
    const prefs = (req.body as Record<string, unknown>).prefs || {};
    db.prepare('INSERT OR REPLACE INTO notification_preferences (user_id, prefs_json) VALUES (?, ?)').run(
      session.userId,
      JSON.stringify(prefs)
    );
    res.json({ok: true});
  });

  app.post('/api/admin/stores/:id/verify', (req, res) => {
    if (!h.extractAdminSession(req)) {
      res.status(403).json({error: 'صلاحيات المدير مطلوبة'});
      return;
    }
    const verified = (req.body as Record<string, unknown>).verified !== false ? 1 : 0;
    db.prepare('UPDATE business_stores SET is_trusted_verified = ? WHERE id = ?').run(verified, req.params.id);
    db.prepare(
      'INSERT INTO moderation_audit_logs (id, admin_label, action, target_type, target_id, reason, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(
      `aud-${crypto.randomUUID()}`,
      'admin',
      verified ? 'verify_store' : 'unverify_store',
      'store',
      req.params.id,
      'مراجعة موثوقية المتجر التجاري',
      new Date().toISOString()
    );
    res.json({ok: true, isTrustedVerified: Boolean(verified)});
  });

  app.get('/api/admin/audit-logs', (req, res) => {
    if (!h.extractAdminSession(req)) {
      res.status(403).json({error: 'صلاحيات المدير مطلوبة'});
      return;
    }
    const logs = db.prepare('SELECT * FROM moderation_audit_logs ORDER BY created_at DESC LIMIT 60').all();
    res.json({logs});
  });

  // Expose helper for valid account types
  void VALID_ACCOUNT_TYPES;
}
