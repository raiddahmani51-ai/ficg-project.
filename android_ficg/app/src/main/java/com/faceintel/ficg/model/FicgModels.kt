package com.faceintel.ficg.model

enum class AppTab {
    HOME,
    REELS,
    GAMES,
    CHAT,
    PROFILE,
    EXPLORE,
    MARKETPLACE,
    COMMUNITY
}

enum class CountryScope(val apiValue: String) {
    COUNTRY("country"),
    NEIGHBORS("neighbors"),
    WORLD("world")
}

data class UserProfile(
    val id: String,
    val username: String,
    val displayName: String,
    val email: String,
    val role: String,
    val accountType: String = "personal",
    val isPrivate: Boolean = false,
    val countryCode: String,
    val countryName: String,
    val regionState: String,
    val language: String,
    val platforms: List<String>,
    val isMinor: Boolean,
    val isVip: Boolean,
    val isCelebrityVerified: Boolean = false,
    val vipPlanCode: String? = null,
    val vipExpiresAt: String? = null,
    val avatarColor: String,
    val avatarUrl: String = "",
    val bio: String,
    val xp: Int = 0,
    val level: Int = 1,
    val dailyStreak: Int = 0,
    val socialLinks: Map<String, String> = emptyMap(),
    val allowDmFrom: String,
    val allowFriendRequestsFrom: String = "everyone",
    val allowCommentsFrom: String = "everyone",
    val allowReposts: Boolean = true
)

data class CountryOption(
    val code: String,
    val nameAr: String,
    val nameEn: String,
    val flag: String,
    val neighbors: List<String>,
    val states: List<String>
)

data class GameInfo(
    val id: String,
    val slug: String,
    val name: String,
    val genre: String,
    val category: String = "Action",
    val description: String = "",
    val developer: String = "",
    val latestUpdateNote: String = "",
    val followersCount: Int = 0,
    val isFollowing: Boolean = false,
    val newsCount: Int = 0,
    val postsCount: Int = 0,
    val videosCount: Int = 0,
    val codesCount: Int = 0,
    val coverImage: String = "",
    val isPopular: Boolean = true
)

data class NewsArticle(
    val id: String,
    val gameId: String,
    val title: String,
    val summary: String,
    val category: String,
    val credibility: String,
    val imageUrl: String,
    val source: String,
    val publishedAt: String,
    val updatedAt: String,
    val isTrending: Boolean,
    val fullContent: List<String>
)

data class GameCode(
    val id: String,
    val gameId: String,
    val title: String,
    val effect: String,
    val category: String,
    val status: String,
    val ps5: List<String>,
    val xbox: List<String>,
    val pcCode: String,
    val mobileCode: String,
    val note: String?,
    val updatedAt: String
)

data class CommunityPost(
    val id: String,
    val authorId: String,
    val authorUsername: String,
    val authorDisplayName: String,
    val authorAvatarColor: String,
    val authorIsVip: Boolean,
    val authorIsCelebrityVerified: Boolean = false,
    val authorIsCreator: Boolean = false,
    val authorAccountType: String = "personal",
    val authorLevel: Int = 1,
    val isSpecialFollower: Boolean = false,
    val authorPlatforms: List<String>,
    val gameId: String,
    val gameName: String,
    val countryCode: String,
    val countryName: String,
    val regionState: String,
    val content: String,
    val mediaUrl: String,
    val mediaType: String,
    val isTrending: Boolean,
    val isSpoiler: Boolean = false,
    val commentsEnabled: Boolean = true,
    val isPinned: Boolean = false,
    val repostsCount: Int = 0,
    val repostedByName: String = "",
    val likesCount: Int,
    val commentsCount: Int,
    val likedByMe: Boolean = false,
    val createdAt: String
)

data class PostComment(
    val id: String,
    val postId: String,
    val authorId: String,
    val authorUsername: String,
    val authorDisplayName: String,
    val authorAvatarColor: String,
    val authorIsVip: Boolean,
    val isSpecialFollower: Boolean = false,
    val authorPlatforms: List<String> = emptyList(),
    val parentId: String?,
    val content: String,
    val createdAt: String
)

data class ShortVideo(
    val id: String,
    val authorId: String,
    val authorUsername: String,
    val authorDisplayName: String,
    val authorAvatarColor: String,
    val authorIsVip: Boolean,
    val authorIsCelebrityVerified: Boolean = false,
    val authorIsCreator: Boolean = false,
    val authorAccountType: String = "personal",
    val authorLevel: Int = 1,
    val isSpecialFollower: Boolean = false,
    val authorPlatforms: List<String> = emptyList(),
    val gameId: String,
    val gameName: String,
    val countryCode: String,
    val title: String,
    val caption: String = "",
    val category: String = "Gameplay",
    val videoUrl: String,
    val coverUrl: String,
    val storageProvider: String = "local",
    val fileSizeBytes: Long = 0L,
    val mimeType: String = "video/mp4",
    val soundId: String? = null,
    val soundTitle: String = "",
    val soundArtist: String = "",
    val viewsCount: Int = 0,
    val repostsCount: Int = 0,
    val isSpoiler: Boolean = false,
    val commentsEnabled: Boolean = true,
    val isPinned: Boolean = false,
    val savedByMe: Boolean = false,
    val likesCount: Int,
    val commentsCount: Int,
    val likedByMe: Boolean = false,
    val isTrending: Boolean,
    val createdAt: String
)

data class VideoComment(
    val id: String,
    val videoId: String,
    val authorId: String,
    val authorUsername: String,
    val authorDisplayName: String,
    val authorAvatarColor: String,
    val authorIsVip: Boolean,
    val isSpecialFollower: Boolean = false,
    val authorPlatforms: List<String> = emptyList(),
    val parentId: String?,
    val content: String,
    val createdAt: String
)

data class GameSectionDetail(
    val game: GameInfo,
    val news: List<NewsArticle>,
    val codes: List<GameCode>,
    val posts: List<CommunityPost>,
    val videos: List<ShortVideo>
)

data class VipPlan(
    val code: String,
    val nameAr: String,
    val nameEn: String,
    val priceUsd: Double,
    val amountCents: Int,
    val durationDays: Int,
    val benefitsAr: List<String>,
    val benefitsEn: List<String>
)

data class VipPaymentIntent(
    val id: String,
    val planCode: String,
    val amountCents: Int,
    val currency: String,
    val status: String,
    val createdAt: String
)

data class VipStatusResponse(
    val isVip: Boolean,
    val verified: Boolean,
    val planCode: String?,
    val expiresAt: String?,
    val paymentsActivated: Boolean,
    val recentIntents: List<VipPaymentIntent>
)

data class VipPlansResponse(
    val plans: List<VipPlan>,
    val paymentsActivated: Boolean,
    val noticeAr: String,
    val noticeEn: String
)

data class VipIntentResult(
    val ok: Boolean,
    val intentId: String,
    val planCode: String,
    val status: String,
    val paymentsActivated: Boolean,
    val isVip: Boolean,
    val messageAr: String,
    val messageEn: String
)

data class BlockedUserItem(
    val id: String,
    val username: String,
    val displayName: String,
    val avatarColor: String,
    val blockedAt: String
)

data class UploadMediaResult(
    val url: String,
    val mediaType: String,
    val storageProvider: String,
    val fileSizeBytes: Long,
    val mimeType: String
)

data class FriendSuggestion(
    val id: String,
    val username: String,
    val displayName: String,
    val countryCode: String,
    val countryName: String,
    val regionState: String,
    val platforms: List<String>,
    val isVip: Boolean,
    val avatarColor: String
)

data class CountryCommunitySummary(
    val countryCode: String,
    val countryName: String,
    val membersCount: Int
)

data class FriendItem(
    val id: String,
    val requestId: String = "",
    val username: String,
    val displayName: String,
    val countryCode: String,
    val countryName: String,
    val regionState: String,
    val platforms: List<String>,
    val isVip: Boolean,
    val avatarColor: String,
    val isOnline: Boolean = false
)

data class FriendRequestItem(
    val requestId: String,
    val id: String,
    val username: String,
    val displayName: String,
    val countryCode: String,
    val countryName: String,
    val platforms: List<String> = emptyList(),
    val isVip: Boolean = false,
    val avatarColor: String,
    val createdAt: String = ""
)

data class PlayerSearchResult(
    val id: String,
    val username: String,
    val displayName: String,
    val countryCode: String,
    val countryName: String,
    val platforms: List<String>,
    val isVip: Boolean,
    val avatarColor: String,
    val bio: String,
    val isOnline: Boolean,
    val allowFriendRequestsFrom: String,
    val relation: String,
    val requestId: String?
)

data class ChatConversationItem(
    val peerId: String,
    val peerUsername: String,
    val peerDisplayName: String,
    val peerAvatarColor: String,
    val peerIsVip: Boolean,
    val peerPlatforms: List<String>,
    val peerIsOnline: Boolean,
    val lastMessageId: String?,
    val lastMessage: String,
    val lastMessageSenderId: String?,
    val lastMessageStatus: String?,
    val lastMessageAt: String,
    val unreadCount: Int
)

data class ChatMessage(
    val id: String,
    val senderId: String,
    val receiverId: String,
    val content: String,
    val status: String = "sent",
    val deliveredAt: String = "",
    val readAt: String = "",
    val createdAt: String
)

data class UserNotificationItem(
    val id: String,
    val actorId: String,
    val type: String,
    val title: String,
    val body: String,
    val refId: String,
    val isRead: Boolean,
    val createdAt: String
)

data class NotificationsPayload(
    val notifications: List<UserNotificationItem>,
    val unreadNotifications: Int,
    val unreadMessages: Int,
    val pendingFriendRequests: Int
)

// Stories
data class StoryPollOption(
    val index: Int,
    val label: String,
    val votes: Int = 0
)

data class StoryItem(
    val id: String,
    val authorId: String,
    val authorUsername: String,
    val authorDisplayName: String,
    val authorAvatarColor: String,
    val authorIsVip: Boolean = false,
    val isSpecialFollower: Boolean = false,
    val type: String = "text",
    val textContent: String = "",
    val mediaUrl: String = "",
    val bgGradient: String = "purple-pink",
    val gameId: String = "",
    val pollQuestion: String = "",
    val pollOptions: List<StoryPollOption> = emptyList(),
    val myVoteIndex: Int? = null,
    val isHighlight: Boolean = false,
    val privacy: String = "everyone",
    val viewsCount: Int = 0,
    val likesCount: Int = 0,
    val likedByMe: Boolean = false,
    val createdAt: String = "",
    val expiresAt: String = ""
)

data class StoryViewerItem(
    val viewerId: String,
    val username: String,
    val displayName: String,
    val avatarColor: String,
    val viewedAt: String
)

// Follow requests & Creator studio & Sounds & Security
data class FollowRequestItem(
    val id: String,
    val requesterId: String,
    val username: String,
    val displayName: String,
    val avatarColor: String,
    val isVip: Boolean,
    val createdAt: String
)

data class SoundTrackItem(
    val id: String,
    val title: String,
    val artist: String,
    val genre: String,
    val durationSec: Int,
    val usesCount: Int,
    val audioUrl: String = "",
    val savedByMe: Boolean = false
)

data class DraftItem(
    val id: String,
    val draftType: String,
    val title: String,
    val content: String,
    val gameId: String,
    val mediaUrl: String,
    val updatedAt: String
)

data class UserSessionItem(
    val id: String,
    val userAgent: String,
    val ipHint: String,
    val isCurrent: Boolean,
    val lastActiveAt: String,
    val createdAt: String
)

// Marketplace
data class BusinessStoreItem(
    val id: String,
    val ownerId: String,
    val storeName: String,
    val description: String,
    val countryCode: String,
    val isVerified: Boolean,
    val ratingAvg: Double,
    val ratingCount: Int,
    val ownerDisplayName: String = "",
    val ownerUsername: String = ""
)

data class StoreProductItem(
    val id: String,
    val storeId: String,
    val title: String,
    val description: String,
    val category: String,
    val priceUsd: Double,
    val imageUrl: String = "",
    val stockStatus: String = "available",
    val storeName: String = "",
    val isVerified: Boolean = false
)

data class MarketplacePayload(
    val stores: List<BusinessStoreItem>,
    val products: List<StoreProductItem>,
    val paymentNotice: String
)

data class StoreOwnerDashboard(
    val store: BusinessStoreItem?,
    val products: List<StoreProductItem>
)

// Community Hub (Groups, Clans, Tournaments, LFG, Live Rooms)
data class GroupItem(
    val id: String,
    val name: String,
    val description: String,
    val gameId: String,
    val platform: String,
    val privacy: String,
    val membersCount: Int,
    val isMember: Boolean = false
)

data class ClanItem(
    val id: String,
    val name: String,
    val tag: String,
    val emblemColor: String,
    val description: String,
    val gameId: String,
    val points: Int,
    val membersCount: Int,
    val isMember: Boolean = false
)

data class TournamentItem(
    val id: String,
    val title: String,
    val gameId: String,
    val prizeLabel: String,
    val startsAt: String,
    val status: String,
    val participantsCount: Int = 0,
    val isRegistered: Boolean = false
)

data class LfgItem(
    val id: String,
    val creatorDisplayName: String,
    val gameId: String,
    val platform: String,
    val mode: String,
    val regionGeneral: String,
    val micRequired: Boolean,
    val note: String,
    val applicantsCount: Int = 0
)

data class LiveRoomItem(
    val id: String,
    val hostId: String,
    val hostDisplayName: String,
    val title: String,
    val gameId: String,
    val roomType: String,
    val isActive: Boolean,
    val viewersCount: Int,
    val liveInfraReady: Boolean = false
)

data class LiveMessageItem(
    val id: String,
    val roomId: String,
    val senderName: String,
    val content: String,
    val createdAt: String
)

data class CommunityHubPayload(
    val groups: List<GroupItem>,
    val clans: List<ClanItem>,
    val tournaments: List<TournamentItem>,
    val lfg: List<LfgItem>,
    val liveRooms: List<LiveRoomItem>
)

// Explore, Gamification & Knowledge Hub
data class TrendingHashtag(
    val tag: String,
    val count: Int
)

data class ExploreCreatorItem(
    val id: String,
    val username: String,
    val displayName: String,
    val avatarColor: String,
    val isVip: Boolean,
    val level: Int,
    val followersCount: Int
)

data class ExplorePayload(
    val videos: List<ShortVideo>,
    val creators: List<ExploreCreatorItem>,
    val trendingHashtags: List<TrendingHashtag>
)

data class QuestItem(
    val id: String,
    val code: String,
    val title: String,
    val targetCount: Int,
    val progress: Int,
    val xpReward: Int,
    val completed: Boolean
)

data class ChallengeItem(
    val id: String,
    val title: String,
    val gameId: String,
    val rewardBadge: String,
    val endsAt: String,
    val joined: Boolean,
    val entriesCount: Int
)

data class CosmeticItem(
    val id: String,
    val itemType: String,
    val name: String,
    val minLevel: Int,
    val vipRequired: Boolean,
    val previewColor: String,
    val unlocked: Boolean,
    val equipped: Boolean,
    val celebrityOnly: Boolean = false
)

data class ProfileTheme(
    val frameId: String = "",
    val bgThemeId: String = "",
    val coverId: String = "",
    val badgeId: String = ""
)

data class GamificationOverview(
    val xp: Int,
    val level: Int,
    val dailyStreak: Int,
    val claimedToday: Boolean,
    val quests: List<QuestItem>,
    val challenges: List<ChallengeItem>,
    val cosmetics: List<CosmeticItem>,
    val profileTheme: ProfileTheme = ProfileTheme()
)

data class ReleaseItem(
    val id: String,
    val gameName: String,
    val releaseDate: String,
    val platforms: String,
    val summary: String,
    val wishlisted: Boolean = false
)

data class GuideItem(
    val id: String,
    val gameId: String,
    val authorName: String,
    val title: String,
    val content: String,
    val createdAt: String
)

data class TriviaItem(
    val id: String,
    val question: String,
    val options: List<String>,
    val xpReward: Int,
    val answeredCorrectly: Boolean? = null
)

data class ServerStatusItem(
    val gameName: String,
    val officialUrl: String,
    val note: String
)

data class ScreenshotItem(
    val id: String,
    val authorName: String,
    val gameId: String,
    val caption: String,
    val imageUrl: String
)

data class KnowledgeHubPayload(
    val releases: List<ReleaseItem>,
    val guides: List<GuideItem>,
    val trivia: List<TriviaItem>,
    val serverStatuses: List<ServerStatusItem>,
    val screenshots: List<ScreenshotItem>
)

data class AiChatMessage(
    val role: String,
    val text: String
)

data class LocalVideoDraft(
    val id: String,
    val title: String,
    val caption: String,
    val gameId: String,
    val category: String,
    val videoUri: String,
    val updatedAt: Long
)

sealed class ChatSocketEvent {
    data class Connected(val userId: String) : ChatSocketEvent()
    data class NewMessage(val message: ChatMessage) : ChatSocketEvent()
    data class StatusUpdate(
        val peerId: String,
        val status: String,
        val messageIds: List<String>,
        val timestamp: String
    ) : ChatSocketEvent()
    data class Typing(val fromUserId: String, val isTyping: Boolean) : ChatSocketEvent()
    data class PresenceUpdate(val userId: String, val online: Boolean) : ChatSocketEvent()
    data class FriendRequestReceived(val requestId: String) : ChatSocketEvent()
    data class FriendAccepted(val peerId: String, val requestId: String) : ChatSocketEvent()
    data class FriendRemoved(val peerId: String) : ChatSocketEvent()
    data class NotificationNew(val notification: UserNotificationItem) : ChatSocketEvent()
    data class ChatError(val errorCode: String, val error: String) : ChatSocketEvent()
    data class LiveJoined(val roomId: String) : ChatSocketEvent()
    data class LiveMessage(val message: LiveMessageItem) : ChatSocketEvent()
    data class LiveError(val error: String) : ChatSocketEvent()
}

data class SyncManifest(
    val releaseVersion: Int,
    val releaseLabel: String,
    val lastWeeklyPublishedAt: String,
    val lastClientSyncedAt: String = ""
)


data class ProfileRepost(
    val id: String,
    val targetType: String,
    val targetId: String,
    val title: String,
    val caption: String,
    val gameName: String,
    val originalUsername: String,
    val originalDisplayName: String
)
