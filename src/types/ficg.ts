export type LanguageCode =
  | 'ar'
  | 'en'
  | 'fr'
  | 'es'
  | 'de'
  | 'pt'
  | 'tr'
  | 'ja'
  | 'zh';

export type AccountType = 'personal' | 'business' | 'child';

export type PlatformName = 'PC' | 'Mobile' | 'Xbox' | 'PlayStation';

export type CountryScope = 'country' | 'neighbors' | 'world';

export type AppTab =
  | 'home'
  | 'games'
  | 'reels'
  | 'chat'
  | 'explore'
  | 'marketplace'
  | 'community'
  | 'gta6'
  | 'profile'
  | 'admin';

export interface CountryOption {
  code: string;
  nameAr: string;
  nameEn: string;
  flag: string;
  neighbors: string[];
  states: string[];
}

export interface UserProfile {
  id: string;
  username: string;
  displayName: string;
  email: string;
  role: string;
  accountType?: AccountType;
  isPrivate?: boolean;
  countryCode: string;
  countryName: string;
  regionState: string;
  language: LanguageCode;
  platforms: PlatformName[];
  isMinor: boolean;
  isVip: boolean;
  isCelebrityVerified?: boolean;
  vipPlanCode?: string | null;
  vipExpiresAt?: string | null;
  avatarColor: string;
  avatarUrl?: string;
  coverUrl?: string;
  bio: string;
  xp?: number;
  level?: number;
  dailyStreak?: number;
  socialLinks?: Record<string, string>;
  profileTheme?: {frameId?: string; bgThemeId?: string; coverId?: string; badgeId?: string; sectionOrder?: string[]};
  featuredAchievements?: string[];
  allowDmFrom: string;
  allowFriendRequestsFrom?: string;
  allowCommentsFrom?: string;
  allowReposts?: boolean;
  createdAt: string;
}

export interface GameInfo {
  id: string;
  slug: string;
  name: string;
  genre: string;
  category?: string;
  description?: string;
  developer?: string;
  latestUpdateNote?: string;
  followersCount?: number;
  isFollowing?: boolean;
  newsCount?: number;
  postsCount?: number;
  videosCount?: number;
  codesCount?: number;
  coverImage: string;
  isPopular: boolean;
}

export interface NewsArticle {
  id: string;
  gameId: string;
  title: string;
  summary: string;
  category: string;
  credibility: string;
  imageUrl: string;
  source: string;
  publishedAt: string;
  updatedAt: string;
  isTrending: boolean;
  keyFacts: string[];
  fullContent: string[];
}

export interface GameCode {
  id: string;
  gameId: string;
  title: string;
  effect: string;
  category: string;
  status: string;
  ps5: string[];
  xbox: string[];
  pcCode: string;
  mobileCode: string;
  note: string | null;
  updatedAt: string;
}

export interface SyncManifest {
  releaseVersion: number;
  releaseLabel: string;
  lastWeeklyPublishedAt: string;
  lastClientSyncedAt?: string;
}

export interface CommunityPost {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarColor: string;
  authorAvatarUrl?: string;
  authorAccountType?: AccountType;
  authorIsVip: boolean;
  authorIsCelebrityVerified?: boolean;
  authorIsCreator?: boolean;
  authorLevel?: number;
  authorPlatforms: PlatformName[];
  gameId: string;
  gameName: string;
  countryCode: string;
  countryName: string;
  regionState: string;
  content: string;
  mediaUrl: string;
  mediaType: string;
  isTrending: boolean;
  isPinned?: boolean;
  isSpoiler?: boolean;
  allowComments?: boolean;
  allowRepost?: boolean;
  hashtags?: string[];
  likesCount: number;
  commentsCount: number;
  repostsCount?: number;
  likedByMe?: boolean;
  createdAt: string;
}

export interface PostComment {
  id: string;
  postId: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarColor: string;
  authorAvatarUrl?: string;
  authorIsVip: boolean;
  authorIsSpecialFollower?: boolean;
  authorPlatforms: PlatformName[];
  parentId?: string | null;
  content: string;
  createdAt: string;
}

export interface ShortVideo {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarColor: string;
  authorAvatarUrl?: string;
  authorAccountType?: AccountType;
  authorIsVip: boolean;
  authorIsCelebrityVerified?: boolean;
  authorIsCreator?: boolean;
  authorLevel?: number;
  authorPlatforms: PlatformName[];
  gameId: string;
  gameName: string;
  countryCode?: string;
  title: string;
  caption: string;
  category: string;
  videoUrl: string;
  coverUrl: string;
  soundId?: string;
  storageProvider: string;
  fileSizeBytes: number;
  mimeType: string;
  viewsCount?: number;
  repostsCount?: number;
  isPinned?: boolean;
  isSpoiler?: boolean;
  allowComments?: boolean;
  allowRepost?: boolean;
  isTrending?: boolean;
  likesCount: number;
  commentsCount: number;
  likedByMe?: boolean;
  createdAt: string;
}

export interface VideoComment {
  id: string;
  videoId: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarColor: string;
  authorAvatarUrl?: string;
  authorIsVip: boolean;
  authorIsSpecialFollower?: boolean;
  authorPlatforms: PlatformName[];
  parentId?: string | null;
  content: string;
  createdAt: string;
}

export interface GameSectionDetail {
  game: GameInfo;
  news: NewsArticle[];
  codes: GameCode[];
  posts: CommunityPost[];
  videos: ShortVideo[];
}

export interface StoryPollOption {
  label: string;
  count: number;
  pct: number;
}

export interface StoryPoll {
  id: string;
  question: string;
  myVoteIndex: number | null;
  totalVotes: number;
  options: StoryPollOption[];
}

export interface StoryViewerItem {
  viewerId?: string;
  username: string;
  displayName?: string;
  display_name?: string;
  avatarUrl?: string;
  avatar_url?: string;
  avatarColor?: string;
  avatar_color?: string;
  viewedAt?: string;
  viewed_at?: string;
}

export interface StoryItem {
  id: string;
  authorId: string;
  authorUsername: string;
  authorDisplayName: string;
  authorAvatarColor: string;
  authorAvatarUrl?: string;
  authorIsVip: boolean;
  storyType: 'text' | 'image' | 'video' | 'shared_video' | 'poll' | 'achievement';
  textContent: string;
  mediaUrl: string;
  bgStyle: string;
  gameId: string;
  gameName: string;
  sharedVideoId: string;
  achievementTitle: string;
  stickers: string[];
  musicLabel: string;
  privacy: string;
  allowRepliesFrom: string;
  isHighlight: boolean;
  highlightTitle: string;
  likesCount: number;
  likedByMe?: boolean;
  viewsCount: number;
  viewedByMe?: boolean;
  isFriend?: boolean;
  poll: StoryPoll | null;
  expiresAt: string;
  createdAt: string;
}

export interface BusinessStoreItem {
  id: string;
  ownerId: string;
  ownerUsername: string;
  storeName: string;
  logoUrl: string;
  description: string;
  countryCode: string;
  isTrustedVerified: boolean;
  ratingAvg: number;
  ratingsCount: number;
}

export interface StoreProductItem {
  id: string;
  storeId: string;
  storeName: string;
  ownerId: string;
  isTrustedVerified: boolean;
  title: string;
  category: string;
  description: string;
  priceDisplay: string;
  currency: string;
  stockStatus: string;
  imageUrl: string;
  viewsCount: number;
  interactionsCount: number;
}

export interface SoundTrackItem {
  id: string;
  title: string;
  creator_name: string;
  audio_url: string;
  license_note: string;
  uses_count: number;
}

export interface UserSessionItem {
  id: string;
  device_label: string;
  ip_hint: string;
  created_at: string;
  last_seen_at: string;
}

export interface FriendSuggestion {
  id: string;
  username: string;
  displayName: string;
  countryCode: string;
  countryName: string;
  regionState: string;
  platforms: PlatformName[];
  isVip: boolean;
  avatarColor: string;
  avatarUrl?: string;
  bio: string;
}

export interface CountryCommunitySummary {
  countryCode: string;
  countryName: string;
  membersCount: number;
}

export interface VipPlan {
  code: string;
  nameAr: string;
  nameEn: string;
  priceUsd: number;
  amountCents: number;
  durationDays: number;
  benefitsAr: string[];
  benefitsEn: string[];
}

export interface VipStatusResponse {
  isVip: boolean;
  verified: boolean;
  planCode: string | null;
  expiresAt: string | null;
  paymentsActivated: boolean;
  recentIntents: {
    id: string;
    planCode: string;
    amountCents: number;
    currency: string;
    status: string;
    createdAt: string;
  }[];
}

export interface BlockedUserItem {
  id: string;
  username: string;
  displayName: string;
  avatarColor: string;
  avatarUrl?: string;
  blockedAt: string;
}

export interface AdminReportItem {
  id: string;
  reporterUsername: string;
  targetType: string;
  targetId: string;
  targetPreview: string;
  reason: string;
  status: string;
  createdAt: string;
}

export interface MediaStorageConfig {
  provider: string;
  persistentConfigured: boolean;
  maxImageBytes: number;
  maxVideoBytes: number;
  allowedImageTypes: string[];
  allowedVideoTypes: string[];
}

export type FriendshipRelation =
  | 'none'
  | 'friends'
  | 'outgoing_pending'
  | 'incoming_pending';

export interface PlayerSearchResult {
  id: string;
  username: string;
  displayName: string;
  countryCode: string;
  countryName: string;
  platforms: PlatformName[];
  isVip: boolean;
  avatarColor: string;
  avatarUrl?: string;
  bio: string;
  isOnline: boolean;
  allowFriendRequestsFrom: string;
  relation: FriendshipRelation;
  requestId?: string | null;
}

export interface FriendItem {
  id: string;
  requestId: string;
  username: string;
  displayName: string;
  countryCode: string;
  countryName: string;
  regionState: string;
  platforms: PlatformName[];
  isVip: boolean;
  avatarColor: string;
  avatarUrl?: string;
  isOnline: boolean;
}

export interface FriendRequestItem {
  requestId: string;
  id: string;
  username: string;
  displayName: string;
  countryCode: string;
  countryName: string;
  avatarColor: string;
  avatarUrl?: string;
  isVip?: boolean;
  platforms?: PlatformName[];
  createdAt?: string;
}

export interface FriendsOverviewResponse {
  friends: FriendItem[];
  incomingRequests: FriendRequestItem[];
  outgoingRequests: FriendRequestItem[];
}

export interface PrivateMessageItem {
  id: string;
  senderId: string;
  receiverId: string;
  content: string;
  status: 'sent' | 'delivered' | 'read';
  deliveredAt?: string;
  readAt?: string;
  createdAt: string;
}

export interface ChatConversationItem {
  peerId: string;
  peerUsername: string;
  peerDisplayName: string;
  peerAvatarColor: string;
  peerAvatarUrl?: string;
  peerIsVip: boolean;
  peerPlatforms: PlatformName[];
  peerIsOnline: boolean;
  lastMessageId?: string | null;
  lastMessage: string;
  lastMessageSenderId?: string | null;
  lastMessageStatus?: 'sent' | 'delivered' | 'read' | null;
  lastMessageAt: string;
  unreadCount: number;
}

export interface UserNotificationItem {
  id: string;
  actorId: string;
  type: string;
  title: string;
  body: string;
  refId: string;
  isRead: boolean;
  createdAt: string;
}

export interface NotificationsResponse {
  notifications: UserNotificationItem[];
  unreadNotifications: number;
  unreadMessages: number;
  pendingFriendRequests: number;
}
