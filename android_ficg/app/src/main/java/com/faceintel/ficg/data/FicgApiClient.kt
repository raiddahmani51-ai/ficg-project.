package com.faceintel.ficg.data

import com.faceintel.ficg.model.ChatMessage
import com.faceintel.ficg.model.CommunityPost
import com.faceintel.ficg.model.CountryCommunitySummary
import com.faceintel.ficg.model.CountryOption
import com.faceintel.ficg.model.FriendItem
import com.faceintel.ficg.model.FriendRequestItem
import com.faceintel.ficg.model.FriendSuggestion
import com.faceintel.ficg.model.GameCode
import com.faceintel.ficg.model.GameInfo
import com.faceintel.ficg.model.NewsArticle
import com.faceintel.ficg.model.PostComment
import com.faceintel.ficg.model.ShortVideo
import com.faceintel.ficg.model.SyncManifest
import com.faceintel.ficg.model.UserProfile
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.util.concurrent.TimeUnit

class ApiException(val errorCode: String, override val message: String) : Exception(message)

data class HomePayload(
    val games: List<GameInfo>,
    val suggestions: List<FriendSuggestion>,
    val communities: List<CountryCommunitySummary>
)

data class BundlePayload(
    val manifest: SyncManifest,
    val games: List<GameInfo>,
    val news: List<NewsArticle>,
    val codes: List<GameCode>
)

data class FriendsPayload(
    val friends: List<FriendItem>,
    val requests: List<FriendRequestItem>
)

class FicgApiClient(private val store: SecureTokenStore) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(25, TimeUnit.SECONDS)
        .writeTimeout(30, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    private fun baseUrl(): String = store.getServerBaseUrl()

    fun resolveMediaUrl(url: String): String {
        if (url.isBlank()) return ""
        return if (url.startsWith("http://") || url.startsWith("https://")) url
        else "${baseUrl()}${if (url.startsWith("/")) url else "/$url"}"
    }

    private fun executeJson(
        method: String,
        path: String,
        body: JSONObject? = null
    ): JSONObject {
        val cleanPath = if (path.startsWith("/")) path else "/$path"
        val builder = Request.Builder()
            .url("${baseUrl()}$cleanPath")
            .header("X-Requested-With", "XMLHttpRequest")

        store.getSessionToken()?.let { token ->
            builder.header("Authorization", "Bearer $token")
        }

        if (body != null) {
            val reqBody = body.toString().toRequestBody(jsonMedia)
            when (method) {
                "POST" -> builder.post(reqBody)
                "PATCH" -> builder.patch(reqBody)
                "PUT" -> builder.put(reqBody)
            }
        } else if (method == "POST") {
            builder.post("{}".toRequestBody(jsonMedia))
        } else {
            builder.get()
        }

        client.newCall(builder.build()).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            val finalUrl = resp.request.url.toString()
            val contentType = resp.header("Content-Type").orEmpty().lowercase()
            val looksLikeHtml = contentType.contains("text/html") ||
                raw.trimStart().startsWith("<html", ignoreCase = true) ||
                raw.trimStart().startsWith("<!doctype", ignoreCase = true)

            if (finalUrl.contains("__cookie_check.html") || finalUrl.contains("accounts.google.com")) {
                throw ApiException("ERR_BACKEND_AUTH_GATE", "Dev URL requires browser authentication")
            }

            val obj = try {
                JSONObject(if (raw.isBlank() || looksLikeHtml) "{}" else raw)
            } catch (_: Exception) {
                JSONObject()
            }
            if (!resp.isSuccessful) {
                if (resp.code == 404 && (looksLikeHtml || obj.optString("error").isBlank())) {
                    throw ApiException("ERR_BACKEND_NOT_DEPLOYED", "HTTP 404")
                }
                val code = obj.optString("errorCode", "")
                val msg = obj.optString("error", "HTTP ${resp.code}")
                throw ApiException(if (code.isNotBlank()) code else msg, msg)
            }
            if (looksLikeHtml) {
                throw ApiException("ERR_BACKEND_NOT_DEPLOYED", "Unexpected HTML response")
            }
            return obj
        }
    }

    suspend fun checkHealth(): Boolean = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/health")
        obj.optString("status") == "ok"
    }

    suspend fun fetchCountries(): List<CountryOption> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/countries")
        val arr = obj.optJSONArray("countries") ?: return@withContext FicgLocalDb.DEFAULT_COUNTRIES
        List(arr.length()) { i ->
            val c = arr.getJSONObject(i)
            CountryOption(
                code = c.optString("code"),
                nameAr = c.optString("nameAr"),
                nameEn = c.optString("nameEn"),
                flag = c.optString("flag"),
                neighbors = jsonList(c.optJSONArray("neighbors")),
                states = jsonList(c.optJSONArray("states"))
            )
        }
    }

    suspend fun fetchMe(): UserProfile? = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/auth/me")
        val userObj = obj.optJSONObject("user") ?: return@withContext null
        parseUser(userObj)
    }

    suspend fun login(identifier: String, password: String): UserProfile = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("identifier", identifier)
            put("password", password)
        }
        val obj = executeJson("POST", "/api/auth/login", body)
        val token = obj.optString("token")
        val userObj = obj.optJSONObject("user") ?: throw ApiException("ERR_INVALID_LOGIN", "Invalid response")
        store.setSessionToken(token)
        parseUser(userObj)
    }

    suspend fun register(
        username: String,
        displayName: String,
        email: String,
        password: String,
        countryCode: String,
        regionState: String,
        language: String,
        platforms: List<String>,
        isMinor: Boolean
    ): UserProfile = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("username", username)
            put("displayName", displayName)
            put("email", email)
            put("password", password)
            put("countryCode", countryCode)
            put("regionState", regionState)
            put("language", language)
            put("platforms", JSONArray(platforms))
            put("isMinor", isMinor)
        }
        val obj = executeJson("POST", "/api/auth/register", body)
        val token = obj.optString("token")
        val regUser = obj.optJSONObject("user")
        if (token.isBlank() || regUser == null) {
            store.setSessionToken(null)
            throw ApiException("ERR_SERVER_SAVE_FAILED", "Registration unverified")
        }
        store.setSessionToken(token)
        // Verify persistence with /api/auth/me before confirming success
        val meObj = executeJson("GET", "/api/auth/me").optJSONObject("user")
        if (meObj == null || meObj.optString("id") != regUser.optString("id")) {
            store.setSessionToken(null)
            throw ApiException("ERR_SERVER_SAVE_FAILED", "Account verification failed")
        }
        parseUser(meObj)
    }

    suspend fun updateProfile(
        displayName: String,
        countryCode: String,
        regionState: String,
        language: String,
        platforms: List<String>,
        bio: String,
        allowDmFrom: String
    ): UserProfile = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("displayName", displayName)
            put("countryCode", countryCode)
            put("regionState", regionState)
            put("language", language)
            put("platforms", JSONArray(platforms))
            put("bio", bio)
            put("allowDmFrom", allowDmFrom)
        }
        val obj = executeJson("PATCH", "/api/profile", body)
        parseUser(obj.getJSONObject("user"))
    }

    suspend fun logout() = withContext(Dispatchers.IO) {
        runCatching { executeJson("POST", "/api/auth/logout", JSONObject()) }
        store.setSessionToken(null)
    }

    suspend fun fetchHome(countryCode: String): HomePayload = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/home?country=$countryCode")
        val games = parseGames(obj.optJSONArray("games"))
        val sugArr = obj.optJSONArray("friendSuggestions") ?: JSONArray()
        val suggestions = List(sugArr.length()) { i ->
            val r = sugArr.getJSONObject(i)
            FriendSuggestion(
                id = r.optString("id"),
                username = r.optString("username"),
                displayName = r.optString("displayName"),
                countryCode = r.optString("countryCode"),
                countryName = r.optString("countryName"),
                regionState = r.optString("regionState"),
                platforms = jsonList(r.optJSONArray("platforms")),
                isVip = r.optBoolean("isVip"),
                avatarColor = r.optString("avatarColor", "#EC4899")
            )
        }
        val commArr = obj.optJSONArray("communities") ?: JSONArray()
        val communities = List(commArr.length()) { i ->
            val r = commArr.getJSONObject(i)
            CountryCommunitySummary(
                countryCode = r.optString("countryCode"),
                countryName = r.optString("countryName"),
                membersCount = r.optInt("membersCount")
            )
        }
        HomePayload(games, suggestions, communities)
    }

    suspend fun fetchPosts(scope: String, countryCode: String, gameId: String = "all"): List<CommunityPost> =
        withContext(Dispatchers.IO) {
            val obj = executeJson("GET", "/api/posts?scope=$scope&country=$countryCode&gameId=$gameId")
            val arr = obj.optJSONArray("posts") ?: JSONArray()
            List(arr.length()) { i ->
                val p = arr.getJSONObject(i)
                CommunityPost(
                    id = p.optString("id"),
                    authorId = p.optString("authorId"),
                    authorUsername = p.optString("authorUsername"),
                    authorDisplayName = p.optString("authorDisplayName"),
                    authorAvatarColor = p.optString("authorAvatarColor", "#EC4899"),
                    authorIsVip = p.optBoolean("authorIsVip"),
                    authorPlatforms = jsonList(p.optJSONArray("authorPlatforms")),
                    gameId = p.optString("gameId"),
                    gameName = p.optString("gameName"),
                    countryCode = p.optString("countryCode"),
                    countryName = p.optString("countryName"),
                    regionState = p.optString("regionState"),
                    content = p.optString("content"),
                    mediaUrl = resolveMediaUrl(p.optString("mediaUrl")),
                    mediaType = p.optString("mediaType", "none"),
                    isTrending = p.optBoolean("isTrending"),
                    likesCount = p.optInt("likesCount"),
                    commentsCount = p.optInt("commentsCount"),
                    createdAt = p.optString("createdAt")
                )
            }
        }

    suspend fun uploadMedia(mimeType: String, base64: String): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("mimeType", mimeType)
            put("base64", base64)
        }
        val obj = executeJson("POST", "/api/media/upload", body)
        obj.optString("url")
    }

    suspend fun createPost(content: String, gameId: String, mediaUrl: String = ""): String =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("content", content)
                put("gameId", gameId)
                put("mediaUrl", mediaUrl)
            }
            executeJson("POST", "/api/posts", body).optString("id")
        }

    suspend fun toggleLikePost(postId: String): Pair<Boolean, Int> = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/posts/$postId/like", JSONObject())
        obj.optBoolean("liked") to obj.optInt("likesCount")
    }

    suspend fun fetchComments(postId: String): List<PostComment> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/posts/$postId/comments")
        val arr = obj.optJSONArray("comments") ?: JSONArray()
        List(arr.length()) { i ->
            val c = arr.getJSONObject(i)
            PostComment(
                id = c.optString("id"),
                postId = c.optString("postId"),
                authorId = c.optString("authorId"),
                authorUsername = c.optString("authorUsername"),
                authorDisplayName = c.optString("authorDisplayName"),
                authorAvatarColor = c.optString("authorAvatarColor", "#EC4899"),
                authorIsVip = c.optBoolean("authorIsVip"),
                parentId = if (c.isNull("parentId")) null else c.optString("parentId"),
                content = c.optString("content"),
                createdAt = c.optString("createdAt")
            )
        }
    }

    suspend fun addComment(postId: String, content: String, parentId: String? = null) =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("content", content)
                if (parentId != null) put("parentId", parentId)
            }
            executeJson("POST", "/api/posts/$postId/comments", body)
            Unit
        }

    suspend fun fetchVideos(trendingOnly: Boolean = false): List<ShortVideo> =
        withContext(Dispatchers.IO) {
            val q = if (trendingOnly) "?trending=1" else ""
            val obj = executeJson("GET", "/api/videos$q")
            val arr = obj.optJSONArray("videos") ?: JSONArray()
            List(arr.length()) { i ->
                val v = arr.getJSONObject(i)
                ShortVideo(
                    id = v.optString("id"),
                    authorId = v.optString("authorId"),
                    authorUsername = v.optString("authorUsername"),
                    authorDisplayName = v.optString("authorDisplayName"),
                    authorAvatarColor = v.optString("authorAvatarColor", "#EC4899"),
                    authorIsVip = v.optBoolean("authorIsVip"),
                    gameId = v.optString("gameId"),
                    gameName = v.optString("gameName"),
                    countryCode = v.optString("countryCode"),
                    title = v.optString("title"),
                    videoUrl = resolveMediaUrl(v.optString("videoUrl")),
                    coverUrl = resolveMediaUrl(v.optString("coverUrl")),
                    likesCount = v.optInt("likesCount"),
                    commentsCount = v.optInt("commentsCount"),
                    isTrending = v.optBoolean("isTrending"),
                    createdAt = v.optString("createdAt")
                )
            }
        }

    suspend fun createVideo(title: String, gameId: String, videoUrl: String): String =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("title", title)
                put("gameId", gameId)
                put("videoUrl", videoUrl)
            }
            executeJson("POST", "/api/videos", body).optString("id")
        }

    suspend fun toggleLikeVideo(videoId: String): Pair<Boolean, Int> = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/videos/$videoId/like", JSONObject())
        obj.optBoolean("liked") to obj.optInt("likesCount")
    }

    suspend fun toggleFollow(userId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/users/$userId/follow", JSONObject()).optBoolean("following")
    }

    suspend fun fetchFriends(): FriendsPayload = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/friends")
        val frArr = obj.optJSONArray("friends") ?: JSONArray()
        val reqArr = obj.optJSONArray("incomingRequests") ?: JSONArray()
        val friends = List(frArr.length()) { i ->
            val r = frArr.getJSONObject(i)
            FriendItem(
                id = r.optString("id"),
                username = r.optString("username"),
                displayName = r.optString("displayName"),
                countryCode = r.optString("countryCode"),
                countryName = r.optString("countryName"),
                regionState = r.optString("regionState"),
                platforms = jsonList(r.optJSONArray("platforms")),
                isVip = r.optBoolean("isVip"),
                avatarColor = r.optString("avatarColor", "#EC4899")
            )
        }
        val requests = List(reqArr.length()) { i ->
            val r = reqArr.getJSONObject(i)
            FriendRequestItem(
                requestId = r.optString("requestId"),
                id = r.optString("id"),
                username = r.optString("username"),
                displayName = r.optString("displayName"),
                countryCode = r.optString("countryCode"),
                countryName = r.optString("countryName"),
                avatarColor = r.optString("avatarColor", "#8B5CF6")
            )
        }
        FriendsPayload(friends, requests)
    }

    suspend fun sendFriendRequest(targetUserId: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/friends/request", JSONObject().put("targetUserId", targetUserId))
        Unit
    }

    suspend fun respondFriendRequest(requestId: String, accept: Boolean) = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("requestId", requestId)
            put("accept", accept)
        }
        executeJson("POST", "/api/friends/respond", body)
        Unit
    }

    suspend fun fetchMessages(peerId: String): List<ChatMessage> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/messages/$peerId")
        val arr = obj.optJSONArray("messages") ?: JSONArray()
        List(arr.length()) { i ->
            val m = arr.getJSONObject(i)
            ChatMessage(
                id = m.optString("id"),
                senderId = m.optString("senderId"),
                receiverId = m.optString("receiverId"),
                content = m.optString("content"),
                createdAt = m.optString("createdAt")
            )
        }
    }

    suspend fun sendMessage(peerId: String, content: String): ChatMessage =
        withContext(Dispatchers.IO) {
            val obj = executeJson("POST", "/api/messages/$peerId", JSONObject().put("content", content))
            ChatMessage(
                id = obj.optString("id"),
                senderId = obj.optString("senderId"),
                receiverId = obj.optString("receiverId"),
                content = obj.optString("content"),
                createdAt = obj.optString("createdAt")
            )
        }

    suspend fun blockUser(targetId: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/users/$targetId/block", JSONObject())
        Unit
    }

    suspend fun reportContent(targetType: String, targetId: String, reason: String) =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("targetType", targetType)
                put("targetId", targetId)
                put("reason", reason)
            }
            executeJson("POST", "/api/reports", body)
            Unit
        }

    suspend fun translateText(text: String, targetLang: String): String =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("text", text)
                put("targetLang", targetLang)
            }
            executeJson("POST", "/api/translate", body).optString("translatedText", text)
        }

    suspend fun fetchSyncManifest(): SyncManifest = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/sync/manifest")
        SyncManifest(
            releaseVersion = obj.optInt("releaseVersion"),
            releaseLabel = obj.optString("releaseLabel"),
            lastWeeklyPublishedAt = obj.optString("lastWeeklyPublishedAt")
        )
    }

    suspend fun fetchSyncBundle(): BundlePayload = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/sync/bundle")
        val man = obj.getJSONObject("manifest")
        val manifest = SyncManifest(
            releaseVersion = man.optInt("releaseVersion"),
            releaseLabel = man.optString("releaseLabel"),
            lastWeeklyPublishedAt = man.optString("lastWeeklyPublishedAt"),
            lastClientSyncedAt = java.time.Instant.now().toString()
        )
        val games = parseGames(obj.optJSONArray("games"))
        val newsArr = obj.optJSONArray("news") ?: JSONArray()
        val news = List(newsArr.length()) { i ->
            val n = newsArr.getJSONObject(i)
            NewsArticle(
                id = n.optString("id"),
                gameId = n.optString("gameId"),
                title = n.optString("title"),
                summary = n.optString("summary"),
                category = n.optString("category"),
                credibility = n.optString("credibility"),
                imageUrl = resolveMediaUrl(n.optString("imageUrl")),
                source = n.optString("source"),
                publishedAt = n.optString("publishedAt"),
                updatedAt = n.optString("updatedAt"),
                isTrending = n.optBoolean("isTrending"),
                fullContent = jsonList(n.optJSONArray("fullContent"))
            )
        }
        val codesArr = obj.optJSONArray("codes") ?: JSONArray()
        val codes = List(codesArr.length()) { i ->
            val c = codesArr.getJSONObject(i)
            GameCode(
                id = c.optString("id"),
                gameId = c.optString("gameId"),
                title = c.optString("title"),
                effect = c.optString("effect"),
                category = c.optString("category"),
                status = c.optString("status"),
                ps5 = jsonList(c.optJSONArray("ps5")),
                xbox = jsonList(c.optJSONArray("xbox")),
                pcCode = c.optString("pcCode"),
                mobileCode = c.optString("mobileCode"),
                note = if (c.isNull("note")) null else c.optString("note"),
                updatedAt = c.optString("updatedAt")
            )
        }
        BundlePayload(manifest, games, news, codes)
    }

    private fun parseUser(u: JSONObject): UserProfile = UserProfile(
        id = u.optString("id"),
        username = u.optString("username"),
        displayName = u.optString("displayName"),
        email = u.optString("email"),
        role = u.optString("role", "user"),
        countryCode = u.optString("countryCode", "DZ"),
        countryName = u.optString("countryName", "الجزائر"),
        regionState = u.optString("regionState"),
        language = u.optString("language", "ar"),
        platforms = jsonList(u.optJSONArray("platforms")),
        isMinor = u.optBoolean("isMinor"),
        isVip = u.optBoolean("isVip"),
        avatarColor = u.optString("avatarColor", "#EC4899"),
        bio = u.optString("bio"),
        allowDmFrom = u.optString("allowDmFrom", "friends")
    )

    private fun parseGames(arr: JSONArray?): List<GameInfo> {
        if (arr == null) return emptyList()
        return List(arr.length()) { i ->
            val g = arr.getJSONObject(i)
            GameInfo(
                id = g.optString("id"),
                slug = g.optString("slug"),
                name = g.optString("name"),
                genre = g.optString("genre"),
                coverImage = resolveMediaUrl(g.optString("coverImage")),
                isPopular = g.optBoolean("isPopular")
            )
        }
    }

    private fun jsonList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        return List(arr.length()) { i -> arr.optString(i) }
    }
}
