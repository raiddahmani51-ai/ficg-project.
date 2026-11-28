import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {
  SEED_CODES,
  SEED_GAMES,
  SEED_NEWS,
  SEED_PLAYERS,
  SEED_POSTS,
  SEED_VIDEOS,
} from './seedData.ts';

const dataDir = process.env.DATA_DIR
  ? path.resolve(process.env.DATA_DIR)
  : path.resolve(process.cwd(), 'data');
if (!fs.existsSync(dataDir)) {
  fs.mkdirSync(dataDir, {recursive: true});
}

const uploadsDir = path.join(dataDir, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, {recursive: true});
}

const releasesDir = path.join(dataDir, 'releases');
if (!fs.existsSync(releasesDir)) {
  fs.mkdirSync(releasesDir, {recursive: true});
}

const dbPath = path.join(dataDir, 'ficg.db');
export const db = new DatabaseSync(dbPath);
export {uploadsDir, releasesDir};

db.exec(`
  PRAGMA journal_mode = WAL;
  PRAGMA foreign_keys = ON;

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    username TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'user',
    country_code TEXT NOT NULL DEFAULT 'DZ',
    country_name TEXT NOT NULL DEFAULT 'الجزائر',
    region_state TEXT NOT NULL DEFAULT '',
    language TEXT NOT NULL DEFAULT 'ar',
    platforms_json TEXT NOT NULL DEFAULT '["Mobile"]',
    is_minor INTEGER NOT NULL DEFAULT 0,
    is_vip INTEGER NOT NULL DEFAULT 0,
    avatar_color TEXT NOT NULL DEFAULT '#EC4899',
    bio TEXT NOT NULL DEFAULT '',
    allow_dm_from TEXT NOT NULL DEFAULT 'friends',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    genre TEXT NOT NULL,
    cover_image TEXT NOT NULL,
    is_popular INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS news_articles (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    title TEXT NOT NULL,
    summary TEXT NOT NULL,
    category TEXT NOT NULL,
    credibility TEXT NOT NULL,
    image_url TEXT NOT NULL,
    source TEXT NOT NULL,
    published_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    is_trending INTEGER NOT NULL DEFAULT 0,
    key_facts_json TEXT NOT NULL DEFAULT '[]',
    full_content_json TEXT NOT NULL DEFAULT '[]'
  );

  CREATE TABLE IF NOT EXISTS game_codes (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    title TEXT NOT NULL,
    effect TEXT NOT NULL,
    category TEXT NOT NULL,
    status TEXT NOT NULL,
    ps5_json TEXT NOT NULL DEFAULT '[]',
    xbox_json TEXT NOT NULL DEFAULT '[]',
    pc_code TEXT NOT NULL DEFAULT '',
    mobile_code TEXT NOT NULL DEFAULT '',
    note TEXT,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS community_posts (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    country_code TEXT NOT NULL,
    region_state TEXT NOT NULL DEFAULT '',
    content TEXT NOT NULL,
    media_url TEXT NOT NULL DEFAULT '',
    media_type TEXT NOT NULL DEFAULT 'none',
    is_trending INTEGER NOT NULL DEFAULT 0,
    likes_count INTEGER NOT NULL DEFAULT 0,
    comments_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS post_likes (
    post_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (post_id, user_id),
    FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS post_comments (
    id TEXT PRIMARY KEY,
    post_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    parent_id TEXT,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_follows (
    follower_id TEXT NOT NULL,
    following_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (follower_id, following_id),
    FOREIGN KEY (follower_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (following_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS short_videos (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    country_code TEXT NOT NULL,
    title TEXT NOT NULL,
    video_url TEXT NOT NULL,
    cover_url TEXT NOT NULL DEFAULT '',
    likes_count INTEGER NOT NULL DEFAULT 0,
    comments_count INTEGER NOT NULL DEFAULT 0,
    is_trending INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS video_likes (
    video_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (video_id, user_id),
    FOREIGN KEY (video_id) REFERENCES short_videos(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS friendships (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL,
    addressee_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    UNIQUE(requester_id, addressee_id),
    FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (addressee_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS private_messages (
    id TEXT PRIMARY KEY,
    sender_id TEXT NOT NULL,
    receiver_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_blocks (
    blocker_id TEXT NOT NULL,
    blocked_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (blocker_id, blocked_id),
    FOREIGN KEY (blocker_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (blocked_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS content_reports (
    id TEXT PRIMARY KEY,
    reporter_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sync_manifest (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    release_version INTEGER NOT NULL DEFAULT 1,
    release_label TEXT NOT NULL,
    last_weekly_published_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS admin_config (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    claimed_passcode_hash TEXT NOT NULL DEFAULT '',
    claimed_at TEXT NOT NULL DEFAULT ''
  );
`);

function seedDatabase() {
  const manifestExists = db
    .prepare('SELECT id FROM sync_manifest WHERE id = 1')
    .get();
  if (!manifestExists) {
    db.prepare(
      'INSERT INTO sync_manifest (id, release_version, release_label, last_weekly_published_at) VALUES (1, ?, ?, ?)'
    ).run(1, 'التحديث الأسبوعي الأول — نوفمبر 2026', '2026-11-21T07:00:00Z');
  }

  const adminConfigExists = db
    .prepare('SELECT id FROM admin_config WHERE id = 1')
    .get();
  if (!adminConfigExists) {
    db.prepare(
      "INSERT INTO admin_config (id, claimed_passcode_hash, claimed_at) VALUES (1, '', '')"
    ).run();
  }

  const gameCount = db.prepare('SELECT COUNT(*) as cnt FROM games').get() as {
    cnt: number;
  };
  if (gameCount.cnt === 0) {
    const insertGame = db.prepare(
      'INSERT INTO games (id, slug, name, genre, cover_image, is_popular, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?)'
    );
    for (const g of SEED_GAMES) {
      insertGame.run(
        g.id,
        g.slug,
        g.name,
        g.genre,
        g.coverImage,
        g.isPopular,
        g.sortOrder
      );
    }
  }

  const newsCount = db
    .prepare('SELECT COUNT(*) as cnt FROM news_articles')
    .get() as {cnt: number};
  if (newsCount.cnt === 0) {
    const insertNews = db.prepare(
      `INSERT INTO news_articles
        (id, game_id, title, summary, category, credibility, image_url, source, published_at, updated_at, is_trending, key_facts_json, full_content_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const n of SEED_NEWS) {
      insertNews.run(
        n.id,
        n.gameId,
        n.title,
        n.summary,
        n.category,
        n.credibility,
        n.imageUrl,
        n.source,
        n.publishedAt,
        n.updatedAt,
        n.isTrending,
        JSON.stringify(n.keyFacts),
        JSON.stringify(n.fullContent)
      );
    }
  }

  const codesCount = db
    .prepare('SELECT COUNT(*) as cnt FROM game_codes')
    .get() as {cnt: number};
  if (codesCount.cnt === 0) {
    const insertCode = db.prepare(
      `INSERT INTO game_codes
        (id, game_id, title, effect, category, status, ps5_json, xbox_json, pc_code, mobile_code, note, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const c of SEED_CODES) {
      insertCode.run(
        c.id,
        c.gameId,
        c.title,
        c.effect,
        c.category,
        c.status,
        JSON.stringify(c.ps5),
        JSON.stringify(c.xbox),
        c.pcCode,
        c.mobileCode,
        c.note ?? null,
        c.updatedAt
      );
    }
  }

  const usersCount = db.prepare('SELECT COUNT(*) as cnt FROM users').get() as {
    cnt: number;
  };
  if (usersCount.cnt === 0) {
    const insertUser = db.prepare(
      `INSERT INTO users
        (id, username, display_name, email, password_hash, role, country_code, country_name, region_state, language, platforms_json, is_minor, is_vip, avatar_color, bio, allow_dm_from, created_at)
       VALUES (?, ?, ?, ?, ?, 'user', ?, ?, ?, ?, ?, 0, ?, ?, ?, 'friends', ?)`
    );
    for (const p of SEED_PLAYERS) {
      insertUser.run(
        p.id,
        p.username,
        p.displayName,
        p.email,
        'SEED_LOCKED_ACCOUNT',
        p.countryCode,
        p.countryName,
        p.regionState,
        p.language,
        JSON.stringify(p.platforms),
        p.isVip,
        p.avatarColor,
        p.bio,
        '2026-11-20T12:00:00Z'
      );
    }
  }

  const postsCount = db
    .prepare('SELECT COUNT(*) as cnt FROM community_posts')
    .get() as {cnt: number};
  if (postsCount.cnt === 0) {
    const insertPost = db.prepare(
      `INSERT INTO community_posts
        (id, author_id, game_id, country_code, region_state, content, media_url, media_type, is_trending, likes_count, comments_count, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
      for (const post of SEED_POSTS) {
      insertPost.run(
        post.id,
        post.authorId,
        post.gameId,
        post.countryCode,
        post.regionState,
        post.content,
        post.mediaUrl,
        post.mediaType,
        post.isTrending,
        post.likesCount,
        post.commentsCount,
        post.createdAt
      );
    }
  } else {
    // Keep seeded post-seed-6 clean of unexpected CJK characters in default feeds
    const updatedSeed6 = SEED_POSTS.find((p) => p.id === 'post-seed-6');
    if (updatedSeed6) {
      db.prepare(
        "UPDATE community_posts SET content = ?, region_state = ? WHERE id = 'post-seed-6' AND content LIKE '%Minecraftアップデート%'"
      ).run(updatedSeed6.content, updatedSeed6.regionState);
    }
  }

  const videosCount = db
    .prepare('SELECT COUNT(*) as cnt FROM short_videos')
    .get() as {cnt: number};
  if (videosCount.cnt === 0) {
    const insertVideo = db.prepare(
      `INSERT INTO short_videos
        (id, author_id, game_id, country_code, title, video_url, cover_url, likes_count, comments_count, is_trending, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    );
    for (const v of SEED_VIDEOS) {
      insertVideo.run(
        v.id,
        v.authorId,
        v.gameId,
        v.countryCode,
        v.title,
        v.videoUrl,
        v.coverUrl,
        v.likesCount,
        v.commentsCount,
        v.isTrending,
        v.createdAt
      );
    }
  }
}

seedDatabase();
