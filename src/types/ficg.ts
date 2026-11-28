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

export type PlatformName = 'PC' | 'Mobile' | 'PlayStation' | 'Xbox';

export type CountryScope = 'country' | 'neighbors' | 'world';

export type AppTab = 'home' | 'games' | 'gta6' | 'profile' | 'admin';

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
  countryCode: string;
  countryName: string;
  regionState: string;
  language: LanguageCode;
  platforms: PlatformName[];
  isMinor: boolean;
  isVip: boolean;
  avatarColor: string;
  bio: string;
  allowDmFrom: string;
  createdAt: string;
}

export interface GameInfo {
  id: string;
  slug: string;
  name: string;
  genre: string;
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
  authorIsVip: boolean;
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
  likesCount: number;
  commentsCount: number;
  createdAt: string;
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
  bio: string;
}

export interface CountryCommunitySummary {
  countryCode: string;
  countryName: string;
  membersCount: number;
}
