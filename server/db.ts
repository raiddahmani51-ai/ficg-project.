import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {
  SEED_CODES,
  SEED_GAMES,
  SEED_NEWS,
  SEED_PLAYERS,
  SEED_POSTS,
  SEED_VIDEO_COMMENTS,
  SEED_VIDEOS,
} from './seedData.ts';
import {
  SEED_BUSINESS_ACCOUNTS,
  SEED_CALENDAR,
  SEED_CLANS,
  SEED_COSMETICS,
  SEED_DAILY_QUESTS,
  SEED_GROUPS,
  SEED_GUIDES,
  SEED_LFG_REQUESTS,
  SEED_SEASON,
  SEED_SERVER_STATUSES,
  SEED_SOUNDS,
  SEED_TOURNAMENTS,
  SEED_TRIVIA,
  SEED_WEEKLY_CHALLENGES,
} from './seedExtra.ts';

const configuredDir = process.env.PERSISTENT_DATA_DIR || process.env.DATA_DIR;
const dataDir = configuredDir
  ? path.resolve(configuredDir)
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

function ensureColumn(tableName: string, columnName: string, definitionSql: string) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all() as Array<{name: string}>;
  if (!cols.some((c) => c.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definitionSql}`);
  }
}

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
    allow_friend_requests_from TEXT NOT NULL DEFAULT 'everyone',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS games (
    id TEXT PRIMARY KEY,
    slug TEXT NOT NULL UNIQUE,
    name TEXT NOT NULL,
    genre TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'Action',
    description TEXT NOT NULL DEFAULT '',
    developer TEXT NOT NULL DEFAULT '',
    latest_update_note TEXT NOT NULL DEFAULT '',
    followers_count INTEGER NOT NULL DEFAULT 0,
    cover_image TEXT NOT NULL,
    is_popular INTEGER NOT NULL DEFAULT 1,
    sort_order INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS game_follows (
    user_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, game_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (game_id) REFERENCES games(id) ON DELETE CASCADE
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
    moderation_status TEXT NOT NULL DEFAULT 'active',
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

  CREATE TABLE IF NOT EXISTS post_reactions (
    post_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    reaction TEXT NOT NULL,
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
    caption TEXT NOT NULL DEFAULT '',
    category TEXT NOT NULL DEFAULT 'Gameplay',
    video_url TEXT NOT NULL,
    cover_url TEXT NOT NULL DEFAULT '',
    storage_provider TEXT NOT NULL DEFAULT 'local',
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    mime_type TEXT NOT NULL DEFAULT 'video/mp4',
    likes_count INTEGER NOT NULL DEFAULT 0,
    comments_count INTEGER NOT NULL DEFAULT 0,
    is_trending INTEGER NOT NULL DEFAULT 0,
    moderation_status TEXT NOT NULL DEFAULT 'active',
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

  CREATE TABLE IF NOT EXISTS video_comments (
    id TEXT PRIMARY KEY,
    video_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    parent_id TEXT,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (video_id) REFERENCES short_videos(id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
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
    status TEXT NOT NULL DEFAULT 'sent',
    delivered_at TEXT NOT NULL DEFAULT '',
    read_at TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (receiver_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_notifications (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    actor_id TEXT NOT NULL DEFAULT '',
    type TEXT NOT NULL,
    title TEXT NOT NULL,
    body TEXT NOT NULL,
    ref_id TEXT NOT NULL DEFAULT '',
    is_read INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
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
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL,
    FOREIGN KEY (reporter_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS vip_subscriptions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    plan_code TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'active',
    provider TEXT NOT NULL DEFAULT 'server_verified',
    starts_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    verified_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS vip_payment_intents (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    plan_code TEXT NOT NULL,
    amount_cents INTEGER NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    status TEXT NOT NULL DEFAULT 'awaiting_payment_gateway',
    provider TEXT NOT NULL DEFAULT 'future_gateway',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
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

  -- Extended Social, Stories, Marketplace, Gamification, Groups, Clans, Tournaments, LFG, Live, Security & Media Access tables
  CREATE TABLE IF NOT EXISTS follow_requests (
    id TEXT PRIMARY KEY,
    requester_id TEXT NOT NULL,
    target_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    UNIQUE(requester_id, target_id),
    FOREIGN KEY (requester_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (target_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS content_exclusions (
    owner_id TEXT NOT NULL,
    hidden_from_user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (owner_id, hidden_from_user_id),
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (hidden_from_user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL,
    url TEXT NOT NULL UNIQUE,
    media_type TEXT NOT NULL DEFAULT 'image',
    visibility TEXT NOT NULL DEFAULT 'public',
    storage_provider TEXT NOT NULL DEFAULT 'local',
    mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
    file_size_bytes INTEGER NOT NULL DEFAULT 0,
    asset_purpose TEXT NOT NULL DEFAULT 'general',
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS business_stores (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL UNIQUE,
    store_name TEXT NOT NULL,
    logo_url TEXT NOT NULL DEFAULT '',
    description TEXT NOT NULL DEFAULT '',
    country_code TEXT NOT NULL DEFAULT 'DZ',
    is_trusted_verified INTEGER NOT NULL DEFAULT 0,
    rating_avg REAL NOT NULL DEFAULT 0,
    ratings_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS store_products (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    price_display TEXT NOT NULL,
    currency TEXT NOT NULL DEFAULT 'USD',
    stock_status TEXT NOT NULL DEFAULT 'in_stock',
    image_url TEXT NOT NULL DEFAULT '',
    views_count INTEGER NOT NULL DEFAULT 0,
    interactions_count INTEGER NOT NULL DEFAULT 0,
    is_active INTEGER NOT NULL DEFAULT 1,
    moderation_status TEXT NOT NULL DEFAULT 'active',
    created_at TEXT NOT NULL,
    FOREIGN KEY (store_id) REFERENCES business_stores(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS store_reviews (
    id TEXT PRIMARY KEY,
    store_id TEXT NOT NULL,
    reviewer_id TEXT NOT NULL,
    rating INTEGER NOT NULL,
    comment TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(store_id, reviewer_id),
    FOREIGN KEY (store_id) REFERENCES business_stores(id) ON DELETE CASCADE,
    FOREIGN KEY (reviewer_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS stories (
    id TEXT PRIMARY KEY,
    author_id TEXT NOT NULL,
    story_type TEXT NOT NULL DEFAULT 'text',
    text_content TEXT NOT NULL DEFAULT '',
    media_url TEXT NOT NULL DEFAULT '',
    bg_style TEXT NOT NULL DEFAULT '#7C3AED',
    game_id TEXT NOT NULL DEFAULT 'all',
    game_name TEXT NOT NULL DEFAULT '',
    shared_video_id TEXT NOT NULL DEFAULT '',
    achievement_title TEXT NOT NULL DEFAULT '',
    stickers_json TEXT NOT NULL DEFAULT '[]',
    music_label TEXT NOT NULL DEFAULT '',
    privacy TEXT NOT NULL DEFAULT 'public',
    allowed_users_json TEXT NOT NULL DEFAULT '[]',
    hidden_users_json TEXT NOT NULL DEFAULT '[]',
    allow_replies_from TEXT NOT NULL DEFAULT 'everyone',
    save_to_archive INTEGER NOT NULL DEFAULT 1,
    is_highlight INTEGER NOT NULL DEFAULT 0,
    highlight_title TEXT NOT NULL DEFAULT '',
    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS story_views (
    story_id TEXT NOT NULL,
    viewer_id TEXT NOT NULL,
    viewed_at TEXT NOT NULL,
    PRIMARY KEY (story_id, viewer_id),
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (viewer_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS story_likes (
    story_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (story_id, user_id),
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS story_replies (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS story_polls (
    id TEXT PRIMARY KEY,
    story_id TEXT NOT NULL UNIQUE,
    question TEXT NOT NULL,
    options_json TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (story_id) REFERENCES stories(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS story_poll_votes (
    poll_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    option_index INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (poll_id, user_id),
    FOREIGN KEY (poll_id) REFERENCES story_polls(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS creator_support_scores (
    creator_id TEXT NOT NULL,
    supporter_id TEXT NOT NULL,
    likes_cnt INTEGER NOT NULL DEFAULT 0,
    comments_cnt INTEGER NOT NULL DEFAULT 0,
    shares_cnt INTEGER NOT NULL DEFAULT 0,
    total_score INTEGER NOT NULL DEFAULT 0,
    is_special_follower INTEGER NOT NULL DEFAULT 0,
    updated_at TEXT NOT NULL,
    PRIMARY KEY (creator_id, supporter_id),
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (supporter_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS saved_collections (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS saved_videos (
    user_id TEXT NOT NULL,
    video_id TEXT NOT NULL,
    collection_id TEXT NOT NULL DEFAULT 'default',
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, video_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (video_id) REFERENCES short_videos(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS saved_posts (
    user_id TEXT NOT NULL,
    post_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, post_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (post_id) REFERENCES community_posts(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS sounds (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    creator_name TEXT NOT NULL,
    audio_url TEXT NOT NULL DEFAULT '',
    is_licensed INTEGER NOT NULL DEFAULT 1,
    license_note TEXT NOT NULL DEFAULT '',
    uses_count INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS saved_sounds (
    user_id TEXT NOT NULL,
    sound_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, sound_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (sound_id) REFERENCES sounds(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS reposts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, target_type, target_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS video_drafts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    title TEXT NOT NULL DEFAULT '',
    caption TEXT NOT NULL DEFAULT '',
    game_id TEXT NOT NULL DEFAULT 'gta6',
    category TEXT NOT NULL DEFAULT 'Gameplay',
    hashtags_json TEXT NOT NULL DEFAULT '[]',
    trim_start_ms INTEGER NOT NULL DEFAULT 0,
    trim_end_ms INTEGER NOT NULL DEFAULT 0,
    overlay_text TEXT NOT NULL DEFAULT '',
    filter_name TEXT NOT NULL DEFAULT 'none',
    volume_pct INTEGER NOT NULL DEFAULT 100,
    local_uri TEXT NOT NULL DEFAULT '',
    server_media_url TEXT NOT NULL DEFAULT '',
    storage_location TEXT NOT NULL DEFAULT 'server',
    updated_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS xp_ledger (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    action_key TEXT NOT NULL,
    dedupe_key TEXT NOT NULL,
    xp_amount INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    UNIQUE(user_id, dedupe_key),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS daily_quests (
    id TEXT PRIMARY KEY,
    title_ar TEXT NOT NULL,
    title_en TEXT NOT NULL,
    title_fr TEXT NOT NULL,
    game_id TEXT NOT NULL,
    action_type TEXT NOT NULL,
    xp_reward INTEGER NOT NULL,
    active_date TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS weekly_challenges (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    title_ar TEXT NOT NULL,
    title_en TEXT NOT NULL,
    title_fr TEXT NOT NULL,
    description TEXT NOT NULL,
    rules TEXT NOT NULL,
    xp_reward INTEGER NOT NULL,
    badge_reward_id TEXT NOT NULL DEFAULT '',
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS challenge_entries (
    id TEXT PRIMARY KEY,
    challenge_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    post_id TEXT NOT NULL DEFAULT '',
    video_id TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'approved',
    score INTEGER NOT NULL DEFAULT 100,
    created_at TEXT NOT NULL,
    UNIQUE(challenge_id, user_id),
    FOREIGN KEY (challenge_id) REFERENCES weekly_challenges(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS seasons (
    id TEXT PRIMARY KEY,
    name_ar TEXT NOT NULL,
    name_en TEXT NOT NULL,
    name_fr TEXT NOT NULL,
    theme_color TEXT NOT NULL DEFAULT '#9333EA',
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    is_active INTEGER NOT NULL DEFAULT 1
  );

  CREATE TABLE IF NOT EXISTS user_achievements (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    code TEXT NOT NULL,
    title_ar TEXT NOT NULL,
    title_en TEXT NOT NULL,
    title_fr TEXT NOT NULL,
    icon_key TEXT NOT NULL DEFAULT 'trophy',
    unlocked_at TEXT NOT NULL,
    UNIQUE(user_id, code),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS cosmetics_catalog (
    id TEXT PRIMARY KEY,
    kind TEXT NOT NULL,
    code TEXT NOT NULL UNIQUE,
    title_ar TEXT NOT NULL,
    title_en TEXT NOT NULL,
    title_fr TEXT NOT NULL,
    preview_value TEXT NOT NULL,
    min_level INTEGER NOT NULL DEFAULT 1,
    is_seasonal INTEGER NOT NULL DEFAULT 0,
    celebrity_only INTEGER NOT NULL DEFAULT 0
  );

  CREATE TABLE IF NOT EXISTS user_cosmetics (
    user_id TEXT NOT NULL,
    cosmetic_id TEXT NOT NULL,
    unlocked_at TEXT NOT NULL,
    PRIMARY KEY (user_id, cosmetic_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (cosmetic_id) REFERENCES cosmetics_catalog(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS gaming_groups (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    game_id TEXT NOT NULL DEFAULT 'all',
    platform TEXT NOT NULL DEFAULT 'All',
    privacy TEXT NOT NULL DEFAULT 'public',
    owner_id TEXT NOT NULL,
    members_count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS group_members (
    group_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL DEFAULT 'member',
    status TEXT NOT NULL DEFAULT 'active',
    joined_at TEXT NOT NULL,
    PRIMARY KEY (group_id, user_id),
    FOREIGN KEY (group_id) REFERENCES gaming_groups(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS group_posts (
    id TEXT PRIMARY KEY,
    group_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (group_id) REFERENCES gaming_groups(id) ON DELETE CASCADE,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS clans (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    tag TEXT NOT NULL UNIQUE,
    emblem_color TEXT NOT NULL DEFAULT '#9333EA',
    description TEXT NOT NULL DEFAULT '',
    game_id TEXT NOT NULL DEFAULT 'all',
    leader_id TEXT NOT NULL,
    points INTEGER NOT NULL DEFAULT 0,
    members_count INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    FOREIGN KEY (leader_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS clan_members (
    clan_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    rank_title TEXT NOT NULL DEFAULT 'member',
    status TEXT NOT NULL DEFAULT 'active',
    joined_at TEXT NOT NULL,
    PRIMARY KEY (clan_id, user_id),
    FOREIGN KEY (clan_id) REFERENCES clans(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tournaments (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    game_id TEXT NOT NULL,
    rules TEXT NOT NULL DEFAULT '',
    prize_note TEXT NOT NULL DEFAULT '',
    max_teams INTEGER NOT NULL DEFAULT 16,
    status TEXT NOT NULL DEFAULT 'open',
    starts_at TEXT NOT NULL,
    ends_at TEXT NOT NULL,
    creator_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (creator_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS tournament_entries (
    id TEXT PRIMARY KEY,
    tournament_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    clan_id TEXT NOT NULL DEFAULT '',
    display_name TEXT NOT NULL,
    score INTEGER NOT NULL DEFAULT 0,
    wins INTEGER NOT NULL DEFAULT 0,
    matches_played INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    UNIQUE(tournament_id, user_id),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS lfg_requests (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    platform TEXT NOT NULL,
    language TEXT NOT NULL DEFAULT 'ar',
    region_general TEXT NOT NULL DEFAULT '',
    skill_level TEXT NOT NULL DEFAULT 'متوسط',
    play_style TEXT NOT NULL DEFAULT 'casual',
    note TEXT NOT NULL DEFAULT '',
    max_players INTEGER NOT NULL DEFAULT 4,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS lfg_applicants (
    id TEXT PRIMARY KEY,
    lfg_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL,
    UNIQUE(lfg_id, user_id),
    FOREIGN KEY (lfg_id) REFERENCES lfg_requests(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS live_rooms (
    id TEXT PRIMARY KEY,
    host_id TEXT NOT NULL,
    room_type TEXT NOT NULL DEFAULT 'audio',
    title TEXT NOT NULL,
    game_id TEXT NOT NULL DEFAULT 'all',
    status TEXT NOT NULL DEFAULT 'live',
    viewers_count INTEGER NOT NULL DEFAULT 1,
    stream_infra_ready INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    ended_at TEXT NOT NULL DEFAULT '',
    FOREIGN KEY (host_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS live_room_participants (
    room_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    is_muted INTEGER NOT NULL DEFAULT 0,
    is_banned INTEGER NOT NULL DEFAULT 0,
    joined_at TEXT NOT NULL,
    PRIMARY KEY (room_id, user_id),
    FOREIGN KEY (room_id) REFERENCES live_rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS live_room_messages (
    id TEXT PRIMARY KEY,
    room_id TEXT NOT NULL,
    sender_id TEXT NOT NULL,
    content TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (room_id) REFERENCES live_rooms(id) ON DELETE CASCADE,
    FOREIGN KEY (sender_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS game_releases_calendar (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    title TEXT NOT NULL,
    release_type TEXT NOT NULL DEFAULT 'update',
    event_date TEXT NOT NULL,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS game_wishlist (
    user_id TEXT NOT NULL,
    game_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, game_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS game_guides (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    title TEXT NOT NULL,
    content TEXT NOT NULL,
    category TEXT NOT NULL DEFAULT 'نصائح',
    saved_count INTEGER NOT NULL DEFAULT 0,
    is_verified INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS saved_guides (
    user_id TEXT NOT NULL,
    guide_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, guide_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (guide_id) REFERENCES game_guides(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS game_ratings (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    score INTEGER NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    review_text TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    UNIQUE(game_id, user_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS game_screenshots (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    author_id TEXT NOT NULL,
    image_url TEXT NOT NULL,
    caption TEXT NOT NULL DEFAULT '',
    hashtags_json TEXT NOT NULL DEFAULT '[]',
    likes_count INTEGER NOT NULL DEFAULT 0,
    is_contest_entry INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    FOREIGN KEY (author_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS trivia_questions (
    id TEXT PRIMARY KEY,
    game_id TEXT NOT NULL,
    difficulty TEXT NOT NULL DEFAULT 'سهل',
    question_ar TEXT NOT NULL,
    question_en TEXT NOT NULL,
    question_fr TEXT NOT NULL,
    options_json TEXT NOT NULL,
    correct_index INTEGER NOT NULL,
    xp_reward INTEGER NOT NULL DEFAULT 25
  );

  CREATE TABLE IF NOT EXISTS trivia_attempts (
    user_id TEXT NOT NULL,
    question_id TEXT NOT NULL,
    chosen_index INTEGER NOT NULL,
    is_correct INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL,
    PRIMARY KEY (user_id, question_id),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (question_id) REFERENCES trivia_questions(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS game_server_statuses (
    game_id TEXT PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'unknown',
    source_name TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS user_sessions (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    device_label TEXT NOT NULL DEFAULT 'FICG App',
    ip_hint TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    last_seen_at TEXT NOT NULL,
    is_revoked INTEGER NOT NULL DEFAULT 0,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS user_mutes (
    muter_id TEXT NOT NULL,
    muted_id TEXT NOT NULL,
    created_at TEXT NOT NULL,
    PRIMARY KEY (muter_id, muted_id),
    FOREIGN KEY (muter_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (muted_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS notification_preferences (
    user_id TEXT PRIMARY KEY,
    prefs_json TEXT NOT NULL DEFAULT '{}',
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS moderation_audit_logs (
    id TEXT PRIMARY KEY,
    admin_label TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL,
    target_id TEXT NOT NULL,
    reason TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );
`);

// Idempotent column migrations for pre-existing databases
ensureColumn('games', 'category', "TEXT NOT NULL DEFAULT 'Action'");
ensureColumn('games', 'description', "TEXT NOT NULL DEFAULT ''");
ensureColumn('games', 'developer', "TEXT NOT NULL DEFAULT ''");
ensureColumn('games', 'latest_update_note', "TEXT NOT NULL DEFAULT ''");
ensureColumn('games', 'followers_count', 'INTEGER NOT NULL DEFAULT 0');

ensureColumn('community_posts', 'moderation_status', "TEXT NOT NULL DEFAULT 'active'");
ensureColumn('community_posts', 'hashtags_json', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('community_posts', 'is_pinned', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('community_posts', 'is_spoiler', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('community_posts', 'spoiler_game_name', "TEXT NOT NULL DEFAULT ''");
ensureColumn('community_posts', 'allow_comments', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('community_posts', 'allow_repost', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('community_posts', 'visibility', "TEXT NOT NULL DEFAULT 'public'");
ensureColumn('community_posts', 'reposts_count', 'INTEGER NOT NULL DEFAULT 0');

ensureColumn('short_videos', 'caption', "TEXT NOT NULL DEFAULT ''");
ensureColumn('short_videos', 'category', "TEXT NOT NULL DEFAULT 'Gameplay'");
ensureColumn('short_videos', 'storage_provider', "TEXT NOT NULL DEFAULT 'local'");
ensureColumn('short_videos', 'file_size_bytes', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('short_videos', 'mime_type', "TEXT NOT NULL DEFAULT 'video/mp4'");
ensureColumn('short_videos', 'moderation_status', "TEXT NOT NULL DEFAULT 'active'");
ensureColumn('short_videos', 'hashtags_json', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('short_videos', 'is_pinned', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('short_videos', 'is_spoiler', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('short_videos', 'allow_comments', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('short_videos', 'allow_repost', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('short_videos', 'visibility', "TEXT NOT NULL DEFAULT 'public'");
ensureColumn('short_videos', 'views_count', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('short_videos', 'sound_id', "TEXT NOT NULL DEFAULT ''");
ensureColumn('short_videos', 'collab_video_id', "TEXT NOT NULL DEFAULT ''");
ensureColumn('short_videos', 'reposts_count', 'INTEGER NOT NULL DEFAULT 0');

ensureColumn('content_reports', 'status', "TEXT NOT NULL DEFAULT 'open'");

ensureColumn('users', 'allow_dm_from', "TEXT NOT NULL DEFAULT 'friends'");
ensureColumn('users', 'allow_friend_requests_from', "TEXT NOT NULL DEFAULT 'everyone'");
ensureColumn('users', 'account_type', "TEXT NOT NULL DEFAULT 'personal'");
ensureColumn('users', 'is_private', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'avatar_url', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'cover_url', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'xp', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'level', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('users', 'social_links_json', "TEXT NOT NULL DEFAULT '{}'");
ensureColumn('users', 'profile_theme_json', "TEXT NOT NULL DEFAULT '{}'");
ensureColumn('users', 'featured_achievements_json', "TEXT NOT NULL DEFAULT '[]'");
ensureColumn('users', 'parent_guardian_email', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'parent_consent_verified', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'allow_comments_from', "TEXT NOT NULL DEFAULT 'everyone'");
ensureColumn('users', 'allow_reposts', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('users', 'is_celebrity_verified', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('cosmetics_catalog', 'celebrity_only', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'last_daily_claim_at', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'daily_streak', 'INTEGER NOT NULL DEFAULT 0');
ensureColumn('users', 'token_version', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('users', 'birth_year', 'INTEGER');

ensureColumn('private_messages', 'status', "TEXT NOT NULL DEFAULT 'sent'");
ensureColumn('private_messages', 'delivered_at', "TEXT NOT NULL DEFAULT ''");
ensureColumn('private_messages', 'read_at', "TEXT NOT NULL DEFAULT ''");

ensureColumn('user_notifications', 'category', "TEXT NOT NULL DEFAULT 'general'");

function migrateMediaAssetsTable() {
  const cols = db.prepare('PRAGMA table_info(media_assets)').all() as Array<{name: string; pk: number}>;
  const colNames = new Set(cols.map((c) => c.name));
  const requiredCols = [
    'id',
    'owner_id',
    'url',
    'media_type',
    'visibility',
    'storage_provider',
    'mime_type',
    'file_size_bytes',
    'created_at',
  ];
  const needsRebuild =
    colNames.has('url_path') || requiredCols.some((c) => !colNames.has(c));

  if (!needsRebuild) {
    return;
  }

  const existingRows = db.prepare('SELECT * FROM media_assets').all() as Array<Record<string, unknown>>;
  const backupSuffix = Date.now();
  const backupTableName = `media_assets_legacy_${backupSuffix}`;

  db.exec('PRAGMA foreign_keys = OFF;');
  try {
    db.exec('BEGIN IMMEDIATE;');
    db.exec(`ALTER TABLE media_assets RENAME TO ${backupTableName};`);
    db.exec(`
      CREATE TABLE media_assets (
        id TEXT PRIMARY KEY,
        owner_id TEXT NOT NULL,
        url TEXT NOT NULL UNIQUE,
        media_type TEXT NOT NULL DEFAULT 'image',
        visibility TEXT NOT NULL DEFAULT 'public',
        storage_provider TEXT NOT NULL DEFAULT 'local',
        mime_type TEXT NOT NULL DEFAULT 'image/jpeg',
        file_size_bytes INTEGER NOT NULL DEFAULT 0,
        asset_purpose TEXT NOT NULL DEFAULT 'general',
        created_at TEXT NOT NULL,
        FOREIGN KEY (owner_id) REFERENCES users(id) ON DELETE CASCADE
      );
    `);

    const insMedia = db.prepare(`
      INSERT OR IGNORE INTO media_assets
        (id, owner_id, url, media_type, visibility, storage_provider, mime_type, file_size_bytes, asset_purpose, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);

    for (const row of existingRows) {
      const resolvedUrl = String(row.url || row.url_path || '').trim();
      if (!resolvedUrl) continue;
      const lowerUrl = resolvedUrl.toLowerCase();
      const inferredType = lowerUrl.endsWith('.mp4') || lowerUrl.endsWith('.webm') ? 'video' : 'image';
      const inferredMime = lowerUrl.endsWith('.png')
        ? 'image/png'
        : lowerUrl.endsWith('.webp')
          ? 'image/webp'
          : lowerUrl.endsWith('.webm')
            ? 'video/webm'
            : lowerUrl.endsWith('.mp4')
              ? 'video/mp4'
              : 'image/jpeg';

      insMedia.run(
        String(row.id || `med-${crypto.randomUUID()}`),
        String(row.owner_id || ''),
        resolvedUrl,
        String(row.media_type || inferredType),
        String(row.visibility || 'public'),
        String(row.storage_provider || 'local'),
        String(row.mime_type || inferredMime),
        Number(row.file_size_bytes || 0),
        String(row.asset_purpose || 'general'),
        String(row.created_at || new Date().toISOString())
      );
    }

    db.exec('COMMIT;');
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // ignore rollback failure
    }
    throw err;
  } finally {
    db.exec('PRAGMA foreign_keys = ON;');
  }
}

migrateMediaAssetsTable();
ensureColumn('media_assets', 'asset_purpose', "TEXT NOT NULL DEFAULT 'general'");

// Performance indexes
db.exec(`
  CREATE INDEX IF NOT EXISTS idx_media_assets_owner ON media_assets(owner_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_media_assets_purpose ON media_assets(owner_id, asset_purpose, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_posts_game_created ON community_posts(game_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_posts_country_created ON community_posts(country_code, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_posts_status_created ON community_posts(moderation_status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_posts_author_pinned ON community_posts(author_id, is_pinned DESC, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_comments_post_created ON post_comments(post_id, created_at ASC);
  CREATE INDEX IF NOT EXISTS idx_videos_game_created ON short_videos(game_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_videos_status_created ON short_videos(moderation_status, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_videos_author_pinned ON short_videos(author_id, is_pinned DESC, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_video_comments_created ON video_comments(video_id, created_at ASC);
  CREATE INDEX IF NOT EXISTS idx_game_follows_game ON game_follows(game_id);
  CREATE INDEX IF NOT EXISTS idx_news_game_pub ON news_articles(game_id, published_at DESC);
  CREATE INDEX IF NOT EXISTS idx_codes_game_upd ON game_codes(game_id, updated_at DESC);
  CREATE INDEX IF NOT EXISTS idx_vip_subs_user_status ON vip_subscriptions(user_id, status, expires_at);
  CREATE INDEX IF NOT EXISTS idx_pm_pair_created ON private_messages(sender_id, receiver_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_pm_receiver_read ON private_messages(receiver_id, status, read_at);
  CREATE INDEX IF NOT EXISTS idx_friendships_pair ON friendships(requester_id, addressee_id, status);
  CREATE INDEX IF NOT EXISTS idx_notifications_user_read ON user_notifications(user_id, is_read, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_stories_expires ON stories(expires_at DESC, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_stories_author_expires ON stories(author_id, expires_at DESC);
  CREATE INDEX IF NOT EXISTS idx_story_views_viewer ON story_views(viewer_id, story_id);
  CREATE INDEX IF NOT EXISTS idx_follow_req_target ON follow_requests(target_id, status);
  CREATE INDEX IF NOT EXISTS idx_store_products_store ON store_products(store_id, is_active, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_reposts_user ON reposts(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_xp_ledger_user_day ON xp_ledger(user_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_groups_game ON gaming_groups(game_id, created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_lfg_game_plat ON lfg_requests(game_id, platform, status);
  CREATE INDEX IF NOT EXISTS idx_live_rooms_status ON live_rooms(status, created_at DESC);
`);

export function computeLevelFromXp(xp: number): number {
  return Math.max(1, Math.floor(Math.max(0, xp) / 100) + 1);
}

const MAX_DAILY_XP = 300;

export function grantXpSafely(
  userId: string,
  actionKey: string,
  dedupeKey: string,
  xpAmount: number
): {granted: boolean; xp: number; level: number} {
  const user = db.prepare('SELECT xp, level, is_celebrity_verified FROM users WHERE id = ?').get(userId) as
    | {xp: number; level: number; is_celebrity_verified: number}
    | undefined;
  if (!user) return {granted: false, xp: 0, level: 1};

  const todayPrefix = new Date().toISOString().slice(0, 10);
  const dailyRow = db
    .prepare(
      'SELECT COALESCE(SUM(xp_amount), 0) as total FROM xp_ledger WHERE user_id = ? AND created_at LIKE ?'
    )
    .get(userId, `${todayPrefix}%`) as {total: number};

  if (dailyRow.total + xpAmount > MAX_DAILY_XP) {
    return {granted: false, xp: Number(user.xp), level: Number(user.level)};
  }

  try {
    db.prepare(
      'INSERT INTO xp_ledger (id, user_id, action_key, dedupe_key, xp_amount, created_at) VALUES (?, ?, ?, ?, ?, ?)'
    ).run(
      `xp-${crypto.randomUUID()}`,
      userId,
      actionKey,
      dedupeKey,
      xpAmount,
      new Date().toISOString()
    );
  } catch {
    return {granted: false, xp: Number(user.xp), level: Number(user.level)};
  }

  const nextXp = Number(user.xp) + xpAmount;
  const nextLevel = computeLevelFromXp(nextXp);
  db.prepare('UPDATE users SET xp = ?, level = ? WHERE id = ?').run(nextXp, nextLevel, userId);

  // Auto-unlock cosmetics matching user level
  const eligible = db
    .prepare('SELECT id FROM cosmetics_catalog WHERE is_seasonal = 0 AND min_level <= ? AND (celebrity_only = 0 OR ? = 1)')
    .all(nextLevel, Number(user.is_celebrity_verified || 0)) as {id: string}[];
  const nowIso = new Date().toISOString();
  const insCos = db.prepare(
    'INSERT OR IGNORE INTO user_cosmetics (user_id, cosmetic_id, unlocked_at) VALUES (?, ?, ?)'
  );
  for (const c of eligible) {
    insCos.run(userId, c.id, nowIso);
  }

  return {granted: true, xp: nextXp, level: nextLevel};
}

export function recordCreatorSupport(
  creatorId: string,
  supporterId: string,
  kind: 'like' | 'comment' | 'share'
) {
  if (!creatorId || !supporterId || creatorId === supporterId) return;
  const now = new Date().toISOString();
  db.prepare(
    `INSERT OR IGNORE INTO creator_support_scores
      (creator_id, supporter_id, likes_cnt, comments_cnt, shares_cnt, total_score, is_special_follower, updated_at)
     VALUES (?, ?, 0, 0, 0, 0, 0, ?)`
  ).run(creatorId, supporterId, now);

  const deltaLikes = kind === 'like' ? 1 : 0;
  const deltaComments = kind === 'comment' ? 1 : 0;
  const deltaShares = kind === 'share' ? 1 : 0;
  const scoreBoost = kind === 'comment' ? 3 : kind === 'share' ? 4 : 2;

  db.prepare(
    `UPDATE creator_support_scores
     SET likes_cnt = likes_cnt + ?,
         comments_cnt = comments_cnt + ?,
         shares_cnt = shares_cnt + ?,
         total_score = total_score + ?,
         is_special_follower = CASE WHEN total_score + ? >= 12 THEN 1 ELSE is_special_follower END,
         updated_at = ?
     WHERE creator_id = ? AND supporter_id = ?`
  ).run(deltaLikes, deltaComments, deltaShares, scoreBoost, scoreBoost, now, creatorId, supporterId);
}

export function resolveServerVerifiedVip(userId: string): {
  isVip: boolean;
  planCode: string | null;
  expiresAt: string | null;
} {
  const now = new Date().toISOString();
  const activeSub = db
    .prepare(
      `SELECT plan_code, expires_at
       FROM vip_subscriptions
       WHERE user_id = ? AND status = 'active' AND expires_at > ?
       ORDER BY expires_at DESC
       LIMIT 1`
    )
    .get(userId, now) as {plan_code: string; expires_at: string} | undefined;

  const isVip = Boolean(activeSub);
  db.prepare('UPDATE users SET is_vip = ? WHERE id = ?').run(isVip ? 1 : 0, userId);

  return {
    isVip,
    planCode: activeSub ? activeSub.plan_code : null,
    expiresAt: activeSub ? activeSub.expires_at : null,
  };
}

function seedDatabase() {
  const manifestExists = db
    .prepare('SELECT id FROM sync_manifest WHERE id = 1')
    .get();
  if (!manifestExists) {
    db.prepare(
      'INSERT INTO sync_manifest (id, release_version, release_label, last_weekly_published_at) VALUES (1, ?, ?, ?)'
    ).run(3, 'التحديث الشامل لـ FICG: المتاجر، القصص، المجموعات، والموسم 1', '2026-12-03T12:00:00Z');
  }

  const adminConfigExists = db
    .prepare('SELECT id FROM admin_config WHERE id = 1')
    .get();
  if (!adminConfigExists) {
    db.prepare(
      "INSERT INTO admin_config (id, claimed_passcode_hash, claimed_at) VALUES (1, '', '')"
    ).run();
  }

  // Upsert / backfill games cleanly without overwriting custom additions
  const insertGame = db.prepare(
    `INSERT OR IGNORE INTO games
      (id, slug, name, genre, category, description, developer, latest_update_note, followers_count, cover_image, is_popular, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const backfillGameMeta = db.prepare(
    `UPDATE games
     SET name = ?, genre = ?, category = ?, description = ?, developer = ?, latest_update_note = ?, cover_image = ?,
         followers_count = CASE WHEN followers_count = 0 THEN ? ELSE followers_count END
     WHERE id = ? AND (description = '' OR category = 'Action')`
  );

  for (const g of SEED_GAMES) {
    insertGame.run(
      g.id,
      g.slug,
      g.name,
      g.genre,
      g.category,
      g.description,
      g.developer,
      g.latestUpdateNote,
      g.followersCount,
      g.coverImage,
      g.isPopular,
      g.sortOrder
    );
    backfillGameMeta.run(
      g.name,
      g.genre,
      g.category,
      g.description,
      g.developer,
      g.latestUpdateNote,
      g.coverImage,
      g.followersCount,
      g.id
    );
  }

  // Insert any missing seed news without wiping user/admin news
  const insertNews = db.prepare(
    `INSERT OR IGNORE INTO news_articles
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

  // Insert any missing seed codes without wiping custom codes
  const insertCode = db.prepare(
    `INSERT OR IGNORE INTO game_codes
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

  // Insert seed players and verify their VIP subscriptions
  const insertUser = db.prepare(
    `INSERT OR IGNORE INTO users
      (id, username, display_name, email, password_hash, role, country_code, country_name, region_state, language, platforms_json, is_minor, is_vip, avatar_color, bio, allow_dm_from, created_at)
     VALUES (?, ?, ?, ?, ?, 'user', ?, ?, ?, ?, ?, 0, ?, ?, ?, 'friends', ?)`
  );
  const insertVipSub = db.prepare(
    `INSERT OR IGNORE INTO vip_subscriptions
      (id, user_id, plan_code, status, provider, starts_at, expires_at, verified_at, created_at)
     VALUES (?, ?, 'vip_annual', 'active', 'server_verified', '2026-01-01T00:00:00Z', '2027-12-31T23:59:59Z', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z')`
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
    if (p.isVip === 1) {
      insertVipSub.run(`sub-${p.id}`, p.id);
    }
  }

  // Seed posts & videos
  const insertPost = db.prepare(
    `INSERT OR IGNORE INTO community_posts
      (id, author_id, game_id, country_code, region_state, content, media_url, media_type, is_trending, likes_count, comments_count, moderation_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`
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

  const updatedSeed6 = SEED_POSTS.find((p) => p.id === 'post-seed-6');
  if (updatedSeed6) {
    db.prepare(
      "UPDATE community_posts SET content = ?, region_state = ? WHERE id = 'post-seed-6' AND content LIKE '%Minecraftアップデート%'"
    ).run(updatedSeed6.content, updatedSeed6.regionState);
  }

  const insertVideo = db.prepare(
    `INSERT OR IGNORE INTO short_videos
      (id, author_id, game_id, country_code, title, caption, category, video_url, cover_url, storage_provider, file_size_bytes, mime_type, likes_count, comments_count, is_trending, moderation_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'external', 0, 'video/mp4', ?, ?, ?, 'active', ?)`
  );
  const backfillVideo = db.prepare(
    `UPDATE short_videos SET caption = ?, category = ? WHERE id = ? AND caption = ''`
  );
  for (const v of SEED_VIDEOS) {
    insertVideo.run(
      v.id,
      v.authorId,
      v.gameId,
      v.countryCode,
      v.title,
      v.caption,
      v.category,
      v.videoUrl,
      v.coverUrl,
      v.likesCount,
      v.commentsCount,
      v.isTrending,
      v.createdAt
    );
    backfillVideo.run(v.caption, v.category, v.id);
  }

  const insertVideoComment = db.prepare(
    `INSERT OR IGNORE INTO video_comments (id, video_id, author_id, parent_id, content, created_at)
     VALUES (?, ?, ?, ?, ?, ?)`
  );
  for (const vc of SEED_VIDEO_COMMENTS) {
    insertVideoComment.run(vc.id, vc.videoId, vc.authorId, vc.parentId, vc.content, vc.createdAt);
  }

  // Extended FICG platform seeding
  const nowIso = new Date().toISOString();
  const todayStr = nowIso.slice(0, 10);

  const insCosmetic = db.prepare(
    `INSERT OR IGNORE INTO cosmetics_catalog (id, kind, code, title_ar, title_en, title_fr, preview_value, min_level, is_seasonal, celebrity_only)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const c of SEED_COSMETICS) {
    insCosmetic.run(c.id, c.kind, c.code, c.titleAr, c.titleEn, c.titleFr, c.previewValue, c.minLevel, c.isSeasonal, c.celebrityOnly || 0);
  }
  // Profile color themes (kind=theme) are exclusive to verified celebrity accounts.
  db.prepare("UPDATE cosmetics_catalog SET celebrity_only = 1 WHERE kind = 'theme'").run();

  const insSound = db.prepare(
    `INSERT OR IGNORE INTO sounds (id, title, creator_id, creator_name, audio_url, is_licensed, license_note, uses_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const snd of SEED_SOUNDS) {
    insSound.run(snd.id, snd.title, snd.creatorId, snd.creatorName, snd.audioUrl, snd.isLicensed, snd.licenseNote, snd.usesCount, nowIso);
  }

  const insQuest = db.prepare(
    `INSERT OR IGNORE INTO daily_quests (id, title_ar, title_en, title_fr, game_id, action_type, xp_reward, active_date)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const q of SEED_DAILY_QUESTS) {
    insQuest.run(q.id, q.titleAr, q.titleEn, q.titleFr, q.gameId, q.actionType, q.xpReward, todayStr);
  }

  db.prepare(
    `INSERT OR IGNORE INTO seasons (id, name_ar, name_en, name_fr, theme_color, starts_at, ends_at, is_active)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(
    SEED_SEASON.id,
    SEED_SEASON.nameAr,
    SEED_SEASON.nameEn,
    SEED_SEASON.nameFr,
    SEED_SEASON.themeColor,
    SEED_SEASON.startsAt,
    SEED_SEASON.endsAt,
    SEED_SEASON.isActive
  );

  const insChal = db.prepare(
    `INSERT OR IGNORE INTO weekly_challenges (id, game_id, title_ar, title_en, title_fr, description, rules, xp_reward, badge_reward_id, starts_at, ends_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const endChal = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  for (const ch of SEED_WEEKLY_CHALLENGES) {
    insChal.run(ch.id, ch.gameId, ch.titleAr, ch.titleEn, ch.titleFr, ch.description, ch.rules, ch.xpReward, ch.badgeRewardId, nowIso, endChal);
  }

  // Seed verified Business Stores & Marketplace products
  const insBizUser = db.prepare(
    `INSERT OR IGNORE INTO users
      (id, username, display_name, email, password_hash, role, account_type, country_code, country_name, region_state, language, platforms_json, is_minor, is_vip, avatar_color, bio, created_at)
     VALUES (?, ?, ?, ?, 'SEED_LOCKED_ACCOUNT', 'user', 'business', ?, ?, ?, 'ar', '["PlayStation","Xbox","PC"]', 0, 0, ?, ?, ?)`
  );
  const insStore = db.prepare(
    `INSERT OR IGNORE INTO business_stores (id, owner_id, store_name, logo_url, description, country_code, is_trusted_verified, rating_avg, ratings_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, 4.8, 12, ?)`
  );
  const insProd = db.prepare(
    `INSERT OR IGNORE INTO store_products (id, store_id, title, category, description, price_display, currency, stock_status, image_url, views_count, interactions_count, is_active, moderation_status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 45, 9, 1, 'active', ?)`
  );
  for (const biz of SEED_BUSINESS_ACCOUNTS) {
    insBizUser.run(biz.userId, biz.username, biz.displayName, biz.email, biz.countryCode, biz.countryName, biz.regionState, biz.avatarColor, biz.bio, nowIso);
    insStore.run(biz.storeId, biz.userId, biz.storeName, biz.logoUrl, biz.description, biz.countryCode, biz.isTrustedVerified, nowIso);
    for (const pr of biz.products) {
      insProd.run(pr.id, biz.storeId, pr.title, pr.category, pr.description, pr.priceDisplay, pr.currency, pr.stockStatus, pr.imageUrl, nowIso);
    }
  }

  const insGroup = db.prepare(
    `INSERT OR IGNORE INTO gaming_groups (id, name, description, game_id, platform, privacy, owner_id, members_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insGrpMem = db.prepare(
    `INSERT OR IGNORE INTO group_members (group_id, user_id, role, status, joined_at) VALUES (?, ?, 'owner', 'active', ?)`
  );
  for (const g of SEED_GROUPS) {
    insGroup.run(g.id, g.name, g.description, g.gameId, g.platform, g.privacy, g.ownerId, g.membersCount, nowIso);
    insGrpMem.run(g.id, g.ownerId, nowIso);
  }

  const insClan = db.prepare(
    `INSERT OR IGNORE INTO clans (id, name, tag, emblem_color, description, game_id, leader_id, points, members_count, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  const insClanMem = db.prepare(
    `INSERT OR IGNORE INTO clan_members (clan_id, user_id, rank_title, status, joined_at) VALUES (?, ?, 'leader', 'active', ?)`
  );
  for (const c of SEED_CLANS) {
    insClan.run(c.id, c.name, c.tag, c.emblemColor, c.description, c.gameId, c.leaderId, c.points, c.membersCount, nowIso);
    insClanMem.run(c.id, c.leaderId, nowIso);
  }

  const insTour = db.prepare(
    `INSERT OR IGNORE INTO tournaments (id, title, game_id, rules, prize_note, max_teams, status, starts_at, ends_at, creator_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const t of SEED_TOURNAMENTS) {
    insTour.run(t.id, t.title, t.gameId, t.rules, t.prizeNote, t.maxTeams, t.status, t.startsAt, t.endsAt, t.creatorId, nowIso);
  }

  const insLfg = db.prepare(
    `INSERT OR IGNORE INTO lfg_requests (id, user_id, game_id, platform, language, region_general, skill_level, play_style, note, max_players, status, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?)`
  );
  for (const l of SEED_LFG_REQUESTS) {
    insLfg.run(l.id, l.userId, l.gameId, l.platform, l.language, l.regionGeneral, l.skillLevel, l.playStyle, l.note, l.maxPlayers, nowIso);
  }

  const insCal = db.prepare(
    `INSERT OR IGNORE INTO game_releases_calendar (id, game_id, title, release_type, event_date, details, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  );
  for (const c of SEED_CALENDAR) {
    insCal.run(c.id, c.gameId, c.title, c.releaseType, c.eventDate, c.details, nowIso);
  }

  const insGuide = db.prepare(
    `INSERT OR IGNORE INTO game_guides (id, game_id, author_id, title, content, category, saved_count, is_verified, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 14, ?, ?)`
  );
  for (const gd of SEED_GUIDES) {
    insGuide.run(gd.id, gd.gameId, gd.authorId, gd.title, gd.content, gd.category, gd.isVerified, nowIso);
  }

  const insTrivia = db.prepare(
    `INSERT OR IGNORE INTO trivia_questions (id, game_id, difficulty, question_ar, question_en, question_fr, options_json, correct_index, xp_reward)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
  );
  for (const tr of SEED_TRIVIA) {
    insTrivia.run(tr.id, tr.gameId, tr.difficulty, tr.questionAr, tr.questionEn, tr.questionFr, JSON.stringify(tr.options), tr.correctIndex, tr.xpReward);
  }

  const insSrvStatus = db.prepare(
    `INSERT OR IGNORE INTO game_server_statuses (game_id, status, source_name, note, updated_at)
     VALUES (?, ?, ?, ?, ?)`
  );
  for (const ss of SEED_SERVER_STATUSES) {
    insSrvStatus.run(ss.gameId, ss.status, ss.sourceName, ss.note, nowIso);
  }

  // Initial active 24h sample stories if stories table is empty
  const storiesCount = (db.prepare('SELECT COUNT(*) as cnt FROM stories').get() as {cnt: number}).cnt;
  if (storiesCount === 0) {
    const exp24h = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    db.prepare(
      `INSERT INTO stories (id, author_id, story_type, text_content, media_url, bg_style, game_id, game_name, shared_video_id, music_label, privacy, expires_at, created_at)
       VALUES (?, 'seed-user-dz-1', 'shared_video', 'شاهدوا هذا المقطع الناري من ليونيدا 🔥', '/src/assets/images/vice_beach_nightlife_1795272302006.jpg', '#7C3AED', 'gta6', 'GTA 6', 'vid-seed-1', 'FICG Arcade Pulse (Original)', 'public', ?, ?)`
    ).run('story-seed-1', exp24h, nowIso);
    db.prepare(
      `INSERT INTO stories (id, author_id, story_type, text_content, media_url, bg_style, game_id, game_name, music_label, privacy, expires_at, created_at)
       VALUES (?, 'seed-user-ma-1', 'poll', 'أي لعبة هي الأفضل للبطولات الأسبوعية في FICG؟', '', '#EC4899', 'freefire', 'Free Fire', 'Clutch Arena Beat (Original)', 'public', ?, ?)`
    ).run('story-seed-2', exp24h, nowIso);
    db.prepare(
      `INSERT INTO story_polls (id, story_id, question, options_json, expires_at)
       VALUES ('poll-seed-2', 'story-seed-2', 'أي لعبة تفضل لبطولة هذا الأسبوع؟', ?, ?)`
    ).run(JSON.stringify(['Free Fire', 'PUBG Mobile', 'EA SPORTS FC', 'Call of Duty']), exp24h);
  }
}

seedDatabase();
