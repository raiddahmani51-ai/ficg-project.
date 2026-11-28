package com.faceintel.ficg.model

enum class AppTab {
    HOME,
    REELS,
    GAMES,
    CHAT,
    PROFILE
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
    val countryCode: String,
    val countryName: String,
    val regionState: String,
    val language: String,
    val platforms: List<String>,
    val isMinor: Boolean,
    val isVip: Boolean,
    val avatarColor: String,
    val bio: String,
    val allowDmFrom: String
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
    val coverImage: String,
    val isPopular: Boolean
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
    val likesCount: Int,
    val commentsCount: Int,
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
    val gameId: String,
    val gameName: String,
    val countryCode: String,
    val title: String,
    val videoUrl: String,
    val coverUrl: String,
    val likesCount: Int,
    val commentsCount: Int,
    val isTrending: Boolean,
    val createdAt: String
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
    val username: String,
    val displayName: String,
    val countryCode: String,
    val countryName: String,
    val regionState: String,
    val platforms: List<String>,
    val isVip: Boolean,
    val avatarColor: String
)

data class FriendRequestItem(
    val requestId: String,
    val id: String,
    val username: String,
    val displayName: String,
    val countryCode: String,
    val countryName: String,
    val avatarColor: String
)

data class ChatMessage(
    val id: String,
    val senderId: String,
    val receiverId: String,
    val content: String,
    val createdAt: String
)

data class SyncManifest(
    val releaseVersion: Int,
    val releaseLabel: String,
    val lastWeeklyPublishedAt: String,
    val lastClientSyncedAt: String = ""
)
