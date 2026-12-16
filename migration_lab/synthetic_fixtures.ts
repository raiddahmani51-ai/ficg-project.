import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {extractSchemaFromDbTs} from './pg_schema.ts';

export function assertIsolatedTmpPath(targetPath: string): string {
  const resolved = path.resolve(targetPath);
  const roots = ['/tmp', process.env.TMPDIR].filter(Boolean).map(root => path.resolve(root));
  if (!roots.some(root => resolved === root || resolved.startsWith(root + path.sep))) {
    throw new Error(`Refusing non-/tmp path in Stage 1 lab: ${resolved}`);
  }
  return resolved;
}

export function createSyntheticPngBuffer(): Buffer {
  // Valid 1x1 PNG with proper PNG signature & IHDR/IDAT/IEND
  return Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2Z0AAAAASUVORK5CYII=',
    'base64'
  );
}

export function createSyntheticMp4Buffer(): Buffer {
  // Minimal ISO BMFF header ("ftypisom") accepted by FICG magic-byte validator
  const header = Buffer.alloc(32);
  header.writeUInt32BE(24, 0);
  header.write('ftypisom', 4, 'ascii');
  header.writeUInt32BE(512, 12);
  header.write('isomiso2', 16, 'ascii');
  crypto.randomBytes(8).copy(header, 24);
  return header;
}

export interface SyntheticFixtureResult {
  sandboxRoot: string;
  sqliteDbPath: string;
  uploadsDir: string;
  users: {
    adultId: string;
    minorId: string;
    privateId: string;
    friendId: string;
    strangerId: string;
    bizOwnerId: string;
  };
  mediaPaths: {
    draftPngUrl: string;
    privateAvatarUrl: string;
    minorPostUrl: string;
    publicClipUrl: string;
  };
  draftId: string;
  countsByTable: Record<string, number>;
}

export function buildSyntheticSqliteSandbox(sandboxRootInput: string): SyntheticFixtureResult {
  const sandboxRoot = assertIsolatedTmpPath(sandboxRootInput);
  const uploadsDir = path.join(sandboxRoot, 'uploads');
  fs.mkdirSync(uploadsDir, {recursive: true});

  const sqliteDbPath = path.join(sandboxRoot, 'synthetic_ficg.db');
  const extracted = extractSchemaFromDbTs();
  const db = new DatabaseSync(sqliteDbPath);

  try {
    db.exec('PRAGMA journal_mode = WAL;');
    db.exec('PRAGMA foreign_keys = ON;');

    for (const table of extracted.tables) {
      db.exec(table.rawCreateSql);
    }
    for (const col of extracted.ensureColumns) {
      const existing = db.prepare(`PRAGMA table_info(${col.table})`).all() as Array<{name: string}>;
      if (!existing.some((c) => c.name === col.column)) {
        db.exec(`ALTER TABLE ${col.table} ADD COLUMN ${col.column} ${col.definitionSql};`);
      }
    }
    for (const idx of extracted.indexes) {
      db.exec(idx.definitionSql);
    }

    const now = '2026-12-07T00:00:00.000Z';
    const future = '2027-12-07T00:00:00.000Z';
    const adultId = 'lab-user-adult';
    const minorId = 'lab-user-minor';
    const privateId = 'lab-user-private';
    const friendId = 'lab-user-friend';
    const strangerId = 'lab-user-stranger';
    const bizOwnerId = 'lab-user-biz';

    // Core singleton config rows
    db.prepare(
      'INSERT INTO sync_manifest (id, release_version, release_label, last_weekly_published_at) VALUES (1, 1, ?, ?)'
    ).run('Stage 1 Lab Release', now);
    db.prepare(
      "INSERT INTO admin_config (id, claimed_passcode_hash, claimed_at) VALUES (1, 'lab_hash', ?)"
    ).run(now);

    // Synthetic users (non-real dummy accounts)
    const insertUser = db.prepare(
      `INSERT INTO users
        (id, username, display_name, email, password_hash, role, account_type, is_private, country_code, country_name, language, is_minor, birth_year, is_vip, avatar_color, xp, level, created_at)
       VALUES (?, ?, ?, ?, 'SYNTHETIC_HASH_ONLY', 'user', ?, ?, 'DZ', 'الجزائر', 'ar', ?, ?, ?, '#9333EA', ?, ?, ?)`
    );
    insertUser.run(adultId, 'lab_adult_1', 'Lab Adult', 'adult@lab.invalid', 'personal', 0, 0, 1998, 1, 120, 2, now);
    insertUser.run(minorId, 'lab_minor_1', 'Lab Minor', 'minor@lab.invalid', 'child', 1, 1, 2013, 0, 40, 1, now);
    insertUser.run(privateId, 'lab_private_1', 'Lab Private', 'private@lab.invalid', 'personal', 1, 0, 2000, 0, 60, 1, now);
    insertUser.run(friendId, 'lab_friend_1', 'Lab Friend', 'friend@lab.invalid', 'personal', 0, 0, 1999, 0, 80, 1, now);
    insertUser.run(strangerId, 'lab_stranger_1', 'Lab Stranger', 'stranger@lab.invalid', 'personal', 0, 0, 1997, 0, 10, 1, now);
    insertUser.run(bizOwnerId, 'lab_store_1', 'Lab Store Owner', 'store@lab.invalid', 'business', 0, 0, 1995, 1, 200, 3, now);

    // Relationships, blocks, exclusions
    db.prepare(
      "INSERT INTO friendships (id, requester_id, addressee_id, status, created_at) VALUES ('fr-lab-1', ?, ?, 'accepted', ?)"
    ).run(friendId, privateId, now);
    db.prepare(
      "INSERT INTO friendships (id, requester_id, addressee_id, status, created_at) VALUES ('fr-lab-2', ?, ?, 'accepted', ?)"
    ).run(friendId, minorId, now);
    db.prepare(
      'INSERT INTO user_blocks (blocker_id, blocked_id, created_at) VALUES (?, ?, ?)'
    ).run(adultId, strangerId, now);
    db.prepare(
      'INSERT INTO content_exclusions (owner_id, hidden_from_user_id, created_at) VALUES (?, ?, ?)'
    ).run(adultId, strangerId, now);

    // Games, news, codes
    db.prepare(
      `INSERT INTO games (id, slug, name, genre, category, description, cover_image, is_popular, sort_order)
       VALUES ('lab-game-1', 'lab-arena', 'Lab Arena Zero', 'Action', 'Action', 'Synthetic game fixture', '/assets/lab.png', 1, 1)`
    ).run();
    db.prepare(
      `INSERT INTO news_articles (id, game_id, title, summary, category, credibility, image_url, source, published_at, updated_at)
       VALUES ('lab-news-1', 'lab-game-1', 'Lab Update', 'Synthetic summary', 'Update', 'official', '/assets/lab.png', 'LabPress', ?, ?)`
    ).run(now, now);
    db.prepare(
      `INSERT INTO game_codes (id, game_id, title, effect, category, status, pc_code, updated_at)
       VALUES ('lab-code-1', 'lab-game-1', 'Starter Kit', '100 Coins', 'Bonus', 'active', 'LAB-0001', ?)`
    ).run(now);
    db.prepare(
      `INSERT INTO game_ratings (id, game_id, user_id, score, reason, review_text, created_at)
       VALUES ('lab-rate-1', 'lab-game-1', ?, 5, 'Fun', 'Synthetic review', ?)`
    ).run(adultId, now);

    // Synthetic media files inside /tmp uploads dir
    const pngBytes = createSyntheticPngBuffer();
    const mp4Bytes = createSyntheticMp4Buffer();
    const draftFile = 'lab-draft-preview.png';
    const privateAvatarFile = 'lab-private-avatar.png';
    const minorPostFile = 'lab-minor-post.png';
    const publicClipFile = 'lab-public-clip.mp4';

    fs.writeFileSync(path.join(uploadsDir, draftFile), pngBytes);
    fs.writeFileSync(path.join(uploadsDir, privateAvatarFile), pngBytes);
    fs.writeFileSync(path.join(uploadsDir, minorPostFile), pngBytes);
    fs.writeFileSync(path.join(uploadsDir, publicClipFile), mp4Bytes);

    const draftPngUrl = `/uploads/${draftFile}`;
    const privateAvatarUrl = `/uploads/${privateAvatarFile}`;
    const minorPostUrl = `/uploads/${minorPostFile}`;
    const publicClipUrl = `/uploads/${publicClipFile}`;

    const insMedia = db.prepare(
      `INSERT INTO media_assets (id, owner_id, url, media_type, visibility, storage_provider, mime_type, file_size_bytes, asset_purpose, created_at)
       VALUES (?, ?, ?, ?, ?, 'local', ?, ?, ?, ?)`
    );
    insMedia.run('med-lab-draft', adultId, draftPngUrl, 'image', 'public', 'image/png', pngBytes.length, 'video', now);
    insMedia.run('med-lab-priv', privateId, privateAvatarUrl, 'image', 'followers', 'image/png', pngBytes.length, 'avatar', now);
    insMedia.run('med-lab-minor', minorId, minorPostUrl, 'image', 'friends', 'image/png', pngBytes.length, 'post', now);
    insMedia.run('med-lab-clip', adultId, publicClipUrl, 'video', 'public', 'video/mp4', mp4Bytes.length, 'video', now);

    db.prepare('UPDATE users SET avatar_url = ? WHERE id = ?').run(privateAvatarUrl, privateId);

    // Community posts + nested self-referencing comments
    db.prepare(
      `INSERT INTO community_posts (id, author_id, game_id, country_code, content, media_url, media_type, created_at)
       VALUES ('post-lab-minor', ?, 'lab-game-1', 'DZ', 'Minor synthetic post', ?, 'image', ?)`
    ).run(minorId, minorPostUrl, now);
    db.prepare(
      `INSERT INTO post_comments (id, post_id, author_id, parent_id, content, created_at)
       VALUES ('pc-lab-1', 'post-lab-minor', ?, NULL, 'Parent synthetic comment', ?)`
    ).run(friendId, now);
    db.prepare(
      `INSERT INTO post_comments (id, post_id, author_id, parent_id, content, created_at)
       VALUES ('pc-lab-2', 'post-lab-minor', ?, 'pc-lab-1', 'Nested child reply', ?)`
    ).run(minorId, now);

    // Short videos + nested comments + draft
    db.prepare(
      `INSERT INTO short_videos (id, author_id, game_id, country_code, title, video_url, storage_provider, file_size_bytes, mime_type, created_at)
       VALUES ('vid-lab-1', ?, 'lab-game-1', 'DZ', 'Synthetic Clip', ?, 'local', ?, 'video/mp4', ?)`
    ).run(adultId, publicClipUrl, mp4Bytes.length, now);
    db.prepare(
      `INSERT INTO video_comments (id, video_id, author_id, parent_id, content, created_at)
       VALUES ('vc-lab-1', 'vid-lab-1', ?, NULL, 'Top video comment', ?)`
    ).run(friendId, now);
    db.prepare(
      `INSERT INTO video_comments (id, video_id, author_id, parent_id, content, created_at)
       VALUES ('vc-lab-2', 'vid-lab-1', ?, 'vc-lab-1', 'Nested video reply', ?)`
    ).run(adultId, now);

    const draftId = 'draft-lab-1';
    db.prepare(
      `INSERT INTO video_drafts (id, user_id, title, caption, game_id, server_media_url, storage_location, updated_at)
       VALUES (?, ?, 'Lab Private Draft', 'Unpublished draft', 'lab-game-1', ?, 'server', ?)`
    ).run(draftId, adultId, draftPngUrl, now);

    // Stories, polls, support scores, XP, store, sessions
    db.prepare(
      `INSERT INTO stories (id, author_id, story_type, text_content, media_url, privacy, expires_at, created_at)
       VALUES ('story-lab-1', ?, 'text', 'Lab Story', '', 'public', ?, ?)`
    ).run(adultId, future, now);
    db.prepare(
      'INSERT INTO story_views (story_id, viewer_id, viewed_at) VALUES (?, ?, ?)'
    ).run('story-lab-1', friendId, now);
    db.prepare(
      `INSERT INTO creator_support_scores (creator_id, supporter_id, likes_cnt, comments_cnt, shares_cnt, total_score, is_special_follower, updated_at)
       VALUES (?, ?, 2, 1, 1, 11, 0, ?)`
    ).run(adultId, friendId, now);
    db.prepare(
      `INSERT INTO business_stores (id, owner_id, store_name, country_code, created_at)
       VALUES ('store-lab-1', ?, 'Synthetic Gear Shop', 'DZ', ?)`
    ).run(bizOwnerId, now);
    db.prepare(
      `INSERT INTO store_products (id, store_id, title, category, price_display, created_at)
       VALUES ('prod-lab-1', 'store-lab-1', 'Synthetic Controller', 'Accessories', '1000 DZD', ?)`
    ).run(now);
    db.prepare(
      `INSERT INTO user_sessions (id, user_id, device_label, created_at, last_seen_at)
       VALUES ('sess-lab-1', ?, 'Lab Harness', ?, ?)`
    ).run(adultId, now, now);

    const countsByTable: Record<string, number> = {};
    for (const t of extracted.tables) {
      const row = db.prepare(`SELECT COUNT(*) as c FROM ${t.name}`).get() as {c: number};
      countsByTable[t.name] = row.c;
    }

    return {
      sandboxRoot,
      sqliteDbPath,
      uploadsDir,
      users: {adultId, minorId, privateId, friendId, strangerId, bizOwnerId},
      mediaPaths: {draftPngUrl, privateAvatarUrl, minorPostUrl, publicClipUrl},
      draftId,
      countsByTable,
    };
  } finally {
    db.close();
  }
}
