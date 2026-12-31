package com.faceintel.ficg.data

import android.net.Uri
import com.faceintel.ficg.model.*
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.WebSocket
import okhttp3.WebSocketListener
import okio.BufferedSink
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.ConnectException
import java.net.NoRouteToHostException
import java.net.SocketTimeoutException
import java.net.UnknownHostException
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit
import javax.net.ssl.SSLException

class ApiException(val errorCode: String, override val message: String) : Exception(message)

data class HomePayload(
    val games: List<GameInfo>,
    val suggestions: List<FriendSuggestion>,
    val communities: List<CountryCommunitySummary>
)

data class GamesDirectoryPayload(
    val games: List<GameInfo>,
    val categories: List<String>
)

data class BundlePayload(
    val manifest: SyncManifest,
    val games: List<GameInfo>,
    val news: List<NewsArticle>,
    val codes: List<GameCode>
)

data class FriendsPayload(
    val friends: List<FriendItem>,
    val requests: List<FriendRequestItem>,
    val outgoingRequests: List<FriendRequestItem> = emptyList()
)

class FicgChatSocketHandle(private val ws: WebSocket) {
    fun sendTyping(peerId: String, isTyping: Boolean) {
        val payload = JSONObject().apply {
            put("type", "chat:typing")
            put("peerId", peerId)
            put("isTyping", isTyping)
        }
        ws.send(payload.toString())
    }

    fun markRead(peerId: String) {
        val payload = JSONObject().apply {
            put("type", "chat:read")
            put("peerId", peerId)
        }
        ws.send(payload.toString())
    }

    fun joinLiveRoom(roomId: String) {
        val payload = JSONObject().apply {
            put("type", "live:join")
            put("roomId", roomId)
        }
        ws.send(payload.toString())
    }

    fun sendLiveRoomMessage(roomId: String, content: String) {
        val payload = JSONObject().apply {
            put("type", "live:message")
            put("roomId", roomId)
            put("content", content)
        }
        ws.send(payload.toString())
    }

    fun close() {
        runCatching { ws.close(1000, "closed") }
    }
}

class FicgApiClient(private val store: SecureTokenStore) {
    private val client = OkHttpClient.Builder()
        .connectTimeout(45, TimeUnit.SECONDS)
        .readTimeout(75, TimeUnit.SECONDS)
        .writeTimeout(90, TimeUnit.SECONDS)
        .build()

    private val jsonMedia = "application/json; charset=utf-8".toMediaType()

    private fun baseUrl(): String = store.getServerBaseUrl()

    fun resolveMediaUrl(url: String): String {
        val clean = url.trim()
        if (clean.isBlank()) return ""
        val lower = clean.lowercase()
        if (lower.startsWith("http://") || lower.startsWith("https://")) return clean
        if (clean.startsWith("//") || SCHEME_PREFIX_REGEX.containsMatchIn(clean)) return ""
        return "${baseUrl()}${if (clean.startsWith("/")) clean else "/$clean"}"
    }

    companion object {
        private val SCHEME_PREFIX_REGEX = Regex("^[a-zA-Z][a-zA-Z0-9+.-]*:")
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
                "DELETE" -> builder.delete(reqBody)
            }
        } else if (method == "POST") {
            builder.post("{}".toRequestBody(jsonMedia))
        } else if (method == "DELETE") {
            builder.delete()
        } else {
            builder.get()
        }

        val resp = try {
            client.newCall(builder.build()).execute()
        } catch (e: SocketTimeoutException) {
            throw ApiException("ERR_SERVER_TIMEOUT", "Request timeout: $cleanPath")
        } catch (e: UnknownHostException) {
            throw ApiException("ERR_NO_INTERNET", "No internet / DNS error: ${e.message}")
        } catch (e: ConnectException) {
            throw ApiException("ERR_NO_INTERNET", "Connection refused: ${e.message}")
        } catch (e: NoRouteToHostException) {
            throw ApiException("ERR_NO_INTERNET", "No route to host: ${e.message}")
        } catch (e: SSLException) {
            throw ApiException("ERR_NO_INTERNET", "TLS error: ${e.message}")
        } catch (e: IOException) {
            throw ApiException("ERR_NO_INTERNET", e.message ?: "Network IO error")
        }

        resp.use { r ->
            val raw = r.body?.string().orEmpty()
            val finalUrl = r.request.url.toString()
            val contentType = r.header("Content-Type").orEmpty().lowercase()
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
            val cleanRouteOnly = cleanPath.substringBefore('?')
            if (!r.isSuccessful) {
                if (r.code == 404) {
                    val srvErrCode = obj.optString("errorCode", "")
                    if (srvErrCode == "ERR_ENDPOINT_NOT_FOUND") {
                        throw ApiException("ERR_ENDPOINT_NOT_FOUND:$cleanRouteOnly", cleanRouteOnly)
                    }
                    if (looksLikeHtml || obj.optString("error").isBlank()) {
                        val isRootOrHealth = cleanRouteOnly == "/api/health" || cleanRouteOnly == "/"
                        throw ApiException(
                            if (isRootOrHealth) "ERR_BACKEND_NOT_DEPLOYED" else "ERR_ENDPOINT_NOT_FOUND:$cleanRouteOnly",
                            "HTTP 404 on $cleanRouteOnly"
                        )
                    }
                }
                val code = obj.optString("errorCode", "")
                val msg = obj.optString("error", "HTTP ${r.code}")
                throw ApiException(if (code.isNotBlank()) code else msg, msg)
            }
            if (looksLikeHtml) {
                val isRootOrHealth = cleanRouteOnly == "/api/health" || cleanRouteOnly == "/"
                throw ApiException(
                    if (isRootOrHealth) "ERR_BACKEND_NOT_DEPLOYED" else "ERR_ENDPOINT_NOT_FOUND:$cleanRouteOnly",
                    "Unexpected HTML response on $cleanRouteOnly"
                )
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
        if (token.isBlank()) {
            throw ApiException("ERR_INVALID_LOGIN", "Invalid response")
        }
        try {
            store.setSessionToken(token)
        } catch (e: SecurityException) {
            throw ApiException("ERR_SECURE_STORAGE", e.message ?: "Encrypted session storage failed")
        }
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
        isMinor: Boolean,
        accountType: String = "personal",
        storeName: String = "",
        guardianEmail: String = "",
        birthYear: Int? = null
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
            put("accountType", accountType)
            if (storeName.isNotBlank()) put("storeName", storeName)
            if (guardianEmail.isNotBlank()) put("guardianEmail", guardianEmail)
            if (birthYear != null) put("birthYear", birthYear)
        }
        val obj = executeJson("POST", "/api/auth/register", body)
        val token = obj.optString("token")
        val regUser = obj.optJSONObject("user")
        if (token.isBlank() || regUser == null) {
            store.setSessionToken(null)
            throw ApiException("ERR_SERVER_SAVE_FAILED", "Registration unverified")
        }
        try {
            store.setSessionToken(token)
        } catch (e: SecurityException) {
            throw ApiException("ERR_REGISTER_TOKEN_STORAGE", e.message ?: "Encrypted session storage failed")
        }
        val meObj = executeJson("GET", "/api/auth/me").optJSONObject("user")
        if (meObj == null || meObj.optString("id") != regUser.optString("id")) {
            store.setSessionToken(null)
            throw ApiException("ERR_SERVER_SAVE_FAILED", "Account verification failed")
        }
        parseUser(meObj)
    }

    suspend fun updateAvatar(mimeType: String, base64: String): UserProfile = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("mimeType", mimeType)
            put("base64", base64)
        }
        val obj = executeJson("POST", "/api/profile/avatar", body)
        parseUser(obj.getJSONObject("user"))
    }

    suspend fun updateProfile(
        displayName: String,
        countryCode: String,
        regionState: String,
        language: String,
        platforms: List<String>,
        bio: String,
        allowDmFrom: String,
        allowFriendRequestsFrom: String = "everyone",
        isPrivate: Boolean = false,
        allowCommentsFrom: String = "everyone",
        allowReposts: Boolean = true,
        socialLinks: Map<String, String>? = null
    ): UserProfile = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("displayName", displayName)
            put("countryCode", countryCode)
            put("regionState", regionState)
            put("language", language)
            put("platforms", JSONArray(platforms))
            put("bio", bio)
            put("allowDmFrom", allowDmFrom)
            put("allowFriendRequestsFrom", allowFriendRequestsFrom)
            put("isPrivate", isPrivate)
            put("allowCommentsFrom", allowCommentsFrom)
            put("allowReposts", allowReposts)
            if (socialLinks != null) {
                val linksObj = JSONObject()
                socialLinks.forEach { (k, v) -> if (v.isNotBlank()) linksObj.put(k, v) }
                put("socialLinks", linksObj)
            }
        }
        val obj = executeJson("PATCH", "/api/profile", body)
        parseUser(obj.getJSONObject("user"))
    }

    suspend fun logout() = withContext(Dispatchers.IO) {
        runCatching { executeJson("POST", "/api/auth/logout", JSONObject()) }
        store.setSessionToken(null)
    }

    suspend fun fetchHome(countryCode: String): HomePayload = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/home?country=${Uri.encode(countryCode)}")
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

    suspend fun fetchGames(category: String = "all", query: String = ""): GamesDirectoryPayload =
        withContext(Dispatchers.IO) {
            val path = "/api/games?category=${Uri.encode(category)}&q=${Uri.encode(query)}"
            val obj = executeJson("GET", path)
            GamesDirectoryPayload(
                games = parseGames(obj.optJSONArray("games")),
                categories = jsonList(obj.optJSONArray("categories"))
            )
        }

    suspend fun fetchGameDetail(slugOrId: String): GameSectionDetail = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/games/${Uri.encode(slugOrId)}")
        val game = parseGame(obj.getJSONObject("game"))
        val news = parseNews(obj.optJSONArray("news"))
        val codes = parseCodes(obj.optJSONArray("codes"))
        val posts = parsePosts(obj.optJSONArray("posts"))
        val videos = parseVideos(obj.optJSONArray("videos"))
        GameSectionDetail(game = game, news = news, codes = codes, posts = posts, videos = videos)
    }

    suspend fun toggleFollowGame(gameId: String): Pair<Boolean, Int> = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/games/${Uri.encode(gameId)}/follow", JSONObject())
        obj.optBoolean("following") to obj.optInt("followersCount")
    }

    suspend fun fetchPosts(scope: String, countryCode: String, gameId: String = "all"): List<CommunityPost> =
        withContext(Dispatchers.IO) {
            val obj = executeJson(
                "GET",
                "/api/posts?scope=${Uri.encode(scope)}&country=${Uri.encode(countryCode)}&gameId=${Uri.encode(gameId)}"
            )
            parsePosts(obj.optJSONArray("posts"))
        }

    suspend fun uploadMedia(mimeType: String, base64: String): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("mimeType", mimeType)
            put("base64", base64)
        }
        val obj = executeJson("POST", "/api/media/upload", body)
        obj.optString("url")
    }

    suspend fun uploadMediaBinary(
        mimeType: String,
        bytes: ByteArray,
        onProgress: (Int) -> Unit
    ): UploadMediaResult = withContext(Dispatchers.IO) {
        val isVideo = mimeType.lowercase().startsWith("video/")
        if (bytes.isEmpty()) {
            throw ApiException("EMPTY_MEDIA_FILE", "Empty media file")
        }
        if (isVideo && bytes.size > 25 * 1024 * 1024) {
            throw ApiException("VIDEO_TOO_LARGE", "Video exceeds 25 MB limit")
        }
        if (!isVideo && bytes.size > 8 * 1024 * 1024) {
            throw ApiException("IMAGE_TOO_LARGE", "Image exceeds 8 MB limit")
        }

        val mediaType = runCatching { mimeType.toMediaType() }.getOrNull()
        val requestBody = object : RequestBody() {
            override fun contentType(): MediaType? = mediaType
            override fun contentLength(): Long = bytes.size.toLong()
            override fun writeTo(sink: BufferedSink) {
                val chunkSize = 32 * 1024
                var offset = 0
                val total = bytes.size.coerceAtLeast(1)
                while (offset < bytes.size) {
                    val count = minOf(chunkSize, bytes.size - offset)
                    sink.write(bytes, offset, count)
                    offset += count
                    val pct = ((offset * 100L) / total).toInt().coerceIn(0, 99)
                    onProgress(pct)
                }
            }
        }

        val builder = Request.Builder()
            .url("${baseUrl()}/api/media/upload-binary")
            .header("X-Requested-With", "XMLHttpRequest")
            .header("X-Media-Mime", mimeType)
            .post(requestBody)

        store.getSessionToken()?.let { token ->
            builder.header("Authorization", "Bearer $token")
        }

        val resp = try {
            client.newCall(builder.build()).execute()
        } catch (e: SocketTimeoutException) {
            throw ApiException("ERR_SERVER_TIMEOUT", "Upload timeout")
        } catch (e: IOException) {
            throw ApiException("ERR_NO_INTERNET", e.message ?: "Upload network error")
        }

        resp.use { r ->
            val raw = r.body?.string().orEmpty()
            val contentType = r.header("Content-Type").orEmpty().lowercase()
            val looksLikeHtml = contentType.contains("text/html") ||
                raw.trimStart().startsWith("<html", ignoreCase = true) ||
                raw.trimStart().startsWith("<!doctype", ignoreCase = true)
            val obj = try { JSONObject(if (raw.isBlank() || looksLikeHtml) "{}" else raw) } catch (_: Exception) { JSONObject() }
            if (!r.isSuccessful) {
                if (r.code == 404 && (looksLikeHtml || obj.optString("error").isBlank())) {
                    throw ApiException("ERR_ENDPOINT_NOT_FOUND:/api/media/upload-binary", "HTTP 404 on /api/media/upload-binary")
                }
                val code = obj.optString("errorCode", "")
                val msg = obj.optString("error", "HTTP ${r.code}")
                throw ApiException(if (code.isNotBlank()) code else msg, msg)
            }
            if (looksLikeHtml) {
                throw ApiException("ERR_ENDPOINT_NOT_FOUND:/api/media/upload-binary", "Unexpected HTML response")
            }
            onProgress(100)
            UploadMediaResult(
                url = obj.optString("url"),
                mediaType = obj.optString("mediaType", if (isVideo) "video" else "image"),
                storageProvider = obj.optString("storageProvider", "local"),
                fileSizeBytes = obj.optLong("fileSizeBytes", bytes.size.toLong()),
                mimeType = obj.optString("mimeType", mimeType)
            )
        }
    }

    suspend fun createPost(
        content: String,
        gameId: String,
        mediaUrl: String = "",
        isSpoiler: Boolean = false,
        commentsEnabled: Boolean = true
    ): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("content", content)
            put("gameId", gameId)
            put("mediaUrl", mediaUrl)
            put("isSpoiler", isSpoiler)
            put("commentsEnabled", commentsEnabled)
        }
        executeJson("POST", "/api/posts", body).optString("id")
    }

    suspend fun togglePinPost(postId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/posts/$postId/pin", JSONObject()).optBoolean("pinned")
    }

    suspend fun deletePost(postId: String) = withContext(Dispatchers.IO) {
        executeJson("DELETE", "/api/posts/$postId")
        Unit
    }

    suspend fun toggleLikePost(postId: String): Pair<Boolean, Int> = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/posts/$postId/like", JSONObject())
        obj.optBoolean("liked") to obj.optInt("likesCount")
    }

    suspend fun togglePostReaction(postId: String, reaction: String): Pair<String, Map<String, Int>> = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/posts/${Uri.encode(postId)}/reaction", JSONObject().put("reaction", reaction))
        val countsObj = obj.optJSONObject("counts") ?: JSONObject()
        val counts = countsObj.keys().asSequence().associateWith { key -> countsObj.optInt(key, 0) }
        obj.optString("reaction") to counts
    }

    suspend fun toggleSavedPost(postId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/saved/posts", JSONObject().put("postId", postId)).optBoolean("saved")
    }

    suspend fun fetchSavedPostIds(): Set<String> = withContext(Dispatchers.IO) {
        val arr = executeJson("GET", "/api/saved/posts").optJSONArray("posts") ?: JSONArray()
        List(arr.length()) { i -> arr.optJSONObject(i)?.optString("id").orEmpty() }.filter { it.isNotBlank() }.toSet()
    }

    suspend fun fetchSavedPosts(): List<CommunityPost> = withContext(Dispatchers.IO) {
        parsePosts(executeJson("GET", "/api/saved/posts").optJSONArray("posts"))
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
                authorPlatforms = jsonList(c.optJSONArray("authorPlatforms")),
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

    suspend fun fetchVideos(trendingOnly: Boolean = false, gameId: String = "all"): List<ShortVideo> =
        withContext(Dispatchers.IO) {
            val params = buildList {
                if (trendingOnly) add("trending=1")
                if (gameId.isNotBlank() && gameId != "all") add("gameId=${Uri.encode(gameId)}")
            }
            val q = if (params.isEmpty()) "" else "?${params.joinToString("&")}"
            val obj = executeJson("GET", "/api/videos$q")
            parseVideos(obj.optJSONArray("videos"))
        }

    suspend fun createVideo(
        title: String,
        gameId: String,
        videoUrl: String,
        caption: String = "",
        category: String = "Gameplay",
        storageProvider: String = "local",
        fileSizeBytes: Long = 0L,
        mimeType: String = "video/mp4",
        soundId: String? = null,
        isSpoiler: Boolean = false,
        commentsEnabled: Boolean = true
    ): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("title", title)
            put("caption", caption)
            put("category", category)
            put("gameId", gameId)
            put("videoUrl", videoUrl)
            put("storageProvider", storageProvider)
            put("fileSizeBytes", fileSizeBytes)
            put("mimeType", mimeType)
            if (!soundId.isNullOrBlank()) put("soundId", soundId)
            put("isSpoiler", isSpoiler)
            put("commentsEnabled", commentsEnabled)
        }
        executeJson("POST", "/api/videos", body).optString("id")
    }

    suspend fun toggleLikeVideo(videoId: String): Pair<Boolean, Int> = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/videos/$videoId/like", JSONObject())
        obj.optBoolean("liked") to obj.optInt("likesCount")
    }

    suspend fun trackVideoView(videoId: String): Int = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/videos/$videoId/view", JSONObject()).optInt("viewsCount", 0)
    }

    suspend fun togglePinVideo(videoId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/videos/$videoId/pin", JSONObject()).optBoolean("pinned")
    }

    suspend fun deleteVideo(videoId: String) = withContext(Dispatchers.IO) {
        executeJson("DELETE", "/api/videos/$videoId")
        Unit
    }

    suspend fun toggleSaveVideo(videoId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/saved/videos", JSONObject().put("videoId", videoId)).optBoolean("saved")
    }

    suspend fun fetchSavedVideos(): List<ShortVideo> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/saved/videos")
        parseVideos(obj.optJSONArray("videos"))
    }

    suspend fun repostContent(targetType: String, targetId: String): Boolean = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("targetType", targetType)
            put("targetId", targetId)
        }
        executeJson("POST", "/api/reposts", body).optBoolean("reposted")
    }

    suspend fun fetchProfileReposts(userId: String): List<ProfileRepost> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/profiles/${Uri.encode(userId)}")
        val arr = obj.optJSONArray("reposts") ?: JSONArray()
        List(arr.length()) { i ->
            val item = arr.getJSONObject(i)
            ProfileRepost(
                id = item.optString("id"),
                targetType = item.optString("target_type"),
                targetId = item.optString("target_id"),
                title = item.optString("title"),
                caption = item.optString("caption"),
                gameName = item.optString("game_name"),
                originalUsername = item.optString("original_username"),
                originalDisplayName = item.optString("original_display_name")
            )
        }
    }

    suspend fun fetchVideoComments(videoId: String): List<VideoComment> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/videos/$videoId/comments")
        val arr = obj.optJSONArray("comments") ?: JSONArray()
        List(arr.length()) { i ->
            val c = arr.getJSONObject(i)
            VideoComment(
                id = c.optString("id"),
                videoId = c.optString("videoId"),
                authorId = c.optString("authorId"),
                authorUsername = c.optString("authorUsername"),
                authorDisplayName = c.optString("authorDisplayName"),
                authorAvatarColor = c.optString("authorAvatarColor", "#EC4899"),
                authorIsVip = c.optBoolean("authorIsVip"),
                authorPlatforms = jsonList(c.optJSONArray("authorPlatforms")),
                parentId = if (c.isNull("parentId")) null else c.optString("parentId"),
                content = c.optString("content"),
                createdAt = c.optString("createdAt")
            )
        }
    }

    suspend fun addVideoComment(videoId: String, content: String, parentId: String? = null) =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("content", content)
                if (parentId != null) put("parentId", parentId)
            }
            executeJson("POST", "/api/videos/$videoId/comments", body)
            Unit
        }

    suspend fun toggleFollow(userId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/users/$userId/follow", JSONObject()).optBoolean("following")
    }

    suspend fun searchPlayers(query: String = ""): List<PlayerSearchResult> = withContext(Dispatchers.IO) {
        val q = Uri.encode(query.trim())
        val obj = executeJson("GET", "/api/users/search?q=$q")
        val arr = obj.optJSONArray("players") ?: JSONArray()
        List(arr.length()) { i ->
            val p = arr.getJSONObject(i)
            PlayerSearchResult(
                id = p.optString("id"),
                username = p.optString("username"),
                displayName = p.optString("displayName"),
                countryCode = p.optString("countryCode"),
                countryName = p.optString("countryName"),
                platforms = jsonList(p.optJSONArray("platforms")),
                isVip = p.optBoolean("isVip"),
                avatarColor = p.optString("avatarColor", "#EC4899"),
                bio = p.optString("bio"),
                isOnline = p.optBoolean("isOnline"),
                allowFriendRequestsFrom = p.optString("allowFriendRequestsFrom", "everyone"),
                relation = p.optString("relation", "none"),
                requestId = if (p.isNull("requestId")) null else p.optString("requestId")
            )
        }
    }

    suspend fun fetchFriends(): FriendsPayload = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/friends")
        val frArr = obj.optJSONArray("friends") ?: JSONArray()
        val reqArr = obj.optJSONArray("incomingRequests") ?: JSONArray()
        val outArr = obj.optJSONArray("outgoingRequests") ?: JSONArray()
        val friends = List(frArr.length()) { i ->
            val r = frArr.getJSONObject(i)
            FriendItem(
                id = r.optString("id"),
                requestId = r.optString("requestId"),
                username = r.optString("username"),
                displayName = r.optString("displayName"),
                countryCode = r.optString("countryCode"),
                countryName = r.optString("countryName"),
                regionState = r.optString("regionState"),
                platforms = jsonList(r.optJSONArray("platforms")),
                isVip = r.optBoolean("isVip"),
                avatarColor = r.optString("avatarColor", "#EC4899"),
                isOnline = r.optBoolean("isOnline")
            )
        }
        fun parseReqArr(arr: JSONArray): List<FriendRequestItem> = List(arr.length()) { i ->
            val r = arr.getJSONObject(i)
            FriendRequestItem(
                requestId = r.optString("requestId"),
                id = r.optString("id"),
                username = r.optString("username"),
                displayName = r.optString("displayName"),
                countryCode = r.optString("countryCode"),
                countryName = r.optString("countryName"),
                platforms = jsonList(r.optJSONArray("platforms")),
                isVip = r.optBoolean("isVip"),
                avatarColor = r.optString("avatarColor", "#8B5CF6"),
                createdAt = r.optString("createdAt")
            )
        }
        FriendsPayload(
            friends = friends,
            requests = parseReqArr(reqArr),
            outgoingRequests = parseReqArr(outArr)
        )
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

    suspend fun removeFriend(friendId: String) = withContext(Dispatchers.IO) {
        executeJson("DELETE", "/api/friends/${Uri.encode(friendId)}")
        Unit
    }

    suspend fun fetchConversations(): List<ChatConversationItem> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/chat/conversations")
        val arr = obj.optJSONArray("conversations") ?: JSONArray()
        List(arr.length()) { i ->
            val c = arr.getJSONObject(i)
            ChatConversationItem(
                peerId = c.optString("peerId"),
                peerUsername = c.optString("peerUsername"),
                peerDisplayName = c.optString("peerDisplayName"),
                peerAvatarColor = c.optString("peerAvatarColor", "#EC4899"),
                peerIsVip = c.optBoolean("peerIsVip"),
                peerPlatforms = jsonList(c.optJSONArray("peerPlatforms")),
                peerIsOnline = c.optBoolean("peerIsOnline"),
                lastMessageId = if (c.isNull("lastMessageId")) null else c.optString("lastMessageId"),
                lastMessage = c.optString("lastMessage"),
                lastMessageSenderId = if (c.isNull("lastMessageSenderId")) null else c.optString("lastMessageSenderId"),
                lastMessageStatus = if (c.isNull("lastMessageStatus")) null else c.optString("lastMessageStatus"),
                lastMessageAt = c.optString("lastMessageAt"),
                unreadCount = c.optInt("unreadCount", 0)
            )
        }
    }

    suspend fun fetchMessages(peerId: String): List<ChatMessage> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/messages/${Uri.encode(peerId)}")
        val arr = obj.optJSONArray("messages") ?: JSONArray()
        List(arr.length()) { i -> parseChatMessage(arr.getJSONObject(i)) }
    }

    suspend fun sendMessage(peerId: String, content: String): ChatMessage =
        withContext(Dispatchers.IO) {
            val obj = executeJson("POST", "/api/messages/${Uri.encode(peerId)}", JSONObject().put("content", content))
            parseChatMessage(obj)
        }

    suspend fun markMessagesRead(peerId: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/messages/${Uri.encode(peerId)}/read", JSONObject())
        Unit
    }

    suspend fun fetchNotifications(): NotificationsPayload = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/notifications")
        val arr = obj.optJSONArray("notifications") ?: JSONArray()
        val list = List(arr.length()) { i -> parseNotification(arr.getJSONObject(i)) }
        NotificationsPayload(
            notifications = list,
            unreadNotifications = obj.optInt("unreadNotifications", 0),
            unreadMessages = obj.optInt("unreadMessages", 0),
            pendingFriendRequests = obj.optInt("pendingFriendRequests", 0)
        )
    }

    suspend fun markNotificationsRead(notificationId: String? = null) = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            if (!notificationId.isNullOrBlank()) put("notificationId", notificationId)
        }
        executeJson("POST", "/api/notifications/read", body)
        Unit
    }

    fun connectChatWebSocket(
        onEvent: (ChatSocketEvent) -> Unit,
        onClosed: () -> Unit
    ): FicgChatSocketHandle? {
        val token = store.getSessionToken() ?: return null
        val wsBase = baseUrl()
            .replaceFirst("https://", "wss://")
            .replaceFirst("http://", "ws://")
        val wsUrl = "$wsBase/ws/chat"

        val wsClient = client.newBuilder()
            .pingInterval(25, TimeUnit.SECONDS)
            .readTimeout(0, TimeUnit.MILLISECONDS)
            .build()

        val request = Request.Builder()
            .url(wsUrl)
            .header("Authorization", "Bearer $token")
            .build()

        val ws = wsClient.newWebSocket(request, object : WebSocketListener() {
            override fun onOpen(webSocket: WebSocket, response: Response) {
                val authMsg = JSONObject().apply {
                    put("type", "auth")
                    put("token", token)
                }
                webSocket.send(authMsg.toString())
            }

            override fun onMessage(webSocket: WebSocket, text: String) {
                val obj = runCatching { JSONObject(text) }.getOrNull() ?: return
                val event: ChatSocketEvent? = when (obj.optString("type")) {
                    "ws:connected" -> ChatSocketEvent.Connected(obj.optString("userId"))
                    "chat:message" -> obj.optJSONObject("message")?.let {
                        ChatSocketEvent.NewMessage(parseChatMessage(it))
                    }
                    "chat:status" -> ChatSocketEvent.StatusUpdate(
                        peerId = obj.optString("peerId"),
                        status = obj.optString("status"),
                        messageIds = jsonList(obj.optJSONArray("messageIds")),
                        timestamp = obj.optString("timestamp")
                    )
                    "chat:typing" -> ChatSocketEvent.Typing(
                        fromUserId = obj.optString("fromUserId"),
                        isTyping = obj.optBoolean("isTyping")
                    )
                    "presence:update" -> ChatSocketEvent.PresenceUpdate(
                        userId = obj.optString("userId"),
                        online = obj.optBoolean("online")
                    )
                    "friend:request" -> ChatSocketEvent.FriendRequestReceived(obj.optString("requestId"))
                    "friend:accepted" -> ChatSocketEvent.FriendAccepted(
                        peerId = obj.optString("peerId"),
                        requestId = obj.optString("requestId")
                    )
                    "friend:removed" -> ChatSocketEvent.FriendRemoved(obj.optString("peerId"))
                    "notification:new" -> obj.optJSONObject("notification")?.let {
                        ChatSocketEvent.NotificationNew(parseNotification(it))
                    }
                    "chat:error" -> ChatSocketEvent.ChatError(
                        errorCode = obj.optString("errorCode"),
                        error = obj.optString("error")
                    )
                    "live:joined" -> ChatSocketEvent.LiveJoined(obj.optString("roomId"))
                    "live:message" -> obj.optJSONObject("message")?.let { m ->
                        ChatSocketEvent.LiveMessage(
                            LiveMessageItem(
                                id = m.optString("id"),
                                roomId = m.optString("roomId"),
                                senderName = m.optString("senderName"),
                                content = m.optString("content"),
                                createdAt = m.optString("createdAt")
                            )
                        )
                    }
                    "live:error" -> ChatSocketEvent.LiveError(obj.optString("error"))
                    else -> null
                }
                if (event != null) onEvent(event)
            }

            override fun onClosed(webSocket: WebSocket, code: Int, reason: String) {
                onClosed()
            }

            override fun onFailure(webSocket: WebSocket, t: Throwable, response: Response?) {
                onClosed()
            }
        })
        return FicgChatSocketHandle(ws)
    }

    suspend fun fetchBlockedUsers(): List<BlockedUserItem> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/blocks")
        val arr = obj.optJSONArray("blockedUsers") ?: JSONArray()
        List(arr.length()) { i ->
            val b = arr.getJSONObject(i)
            BlockedUserItem(
                id = b.optString("id"),
                username = b.optString("username"),
                displayName = b.optString("displayName"),
                avatarColor = b.optString("avatarColor", "#EF4444"),
                blockedAt = b.optString("blockedAt")
            )
        }
    }

    suspend fun blockUser(targetId: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/users/$targetId/block", JSONObject())
        Unit
    }

    suspend fun unblockUser(targetId: String) = withContext(Dispatchers.IO) {
        executeJson("DELETE", "/api/users/$targetId/block")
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

    suspend fun fetchVipPlans(): VipPlansResponse = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/vip/plans")
        val arr = obj.optJSONArray("plans") ?: JSONArray()
        val plans = List(arr.length()) { i ->
            val p = arr.getJSONObject(i)
            VipPlan(
                code = p.optString("code"),
                nameAr = p.optString("nameAr"),
                nameEn = p.optString("nameEn"),
                priceUsd = p.optDouble("priceUsd", 0.0),
                amountCents = p.optInt("amountCents", 0),
                durationDays = p.optInt("durationDays", 30),
                benefitsAr = jsonList(p.optJSONArray("benefitsAr")),
                benefitsEn = jsonList(p.optJSONArray("benefitsEn"))
            )
        }
        VipPlansResponse(
            plans = plans,
            paymentsActivated = obj.optBoolean("paymentsActivated", false),
            noticeAr = obj.optString("noticeAr"),
            noticeEn = obj.optString("noticeEn")
        )
    }

    suspend fun fetchVipStatus(): VipStatusResponse = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/vip/status")
        val arr = obj.optJSONArray("recentIntents") ?: JSONArray()
        val intents = List(arr.length()) { i ->
            val itObj = arr.getJSONObject(i)
            VipPaymentIntent(
                id = itObj.optString("id"),
                planCode = itObj.optString("planCode"),
                amountCents = itObj.optInt("amountCents"),
                currency = itObj.optString("currency", "USD"),
                status = itObj.optString("status"),
                createdAt = itObj.optString("createdAt")
            )
        }
        VipStatusResponse(
            isVip = obj.optBoolean("isVip"),
            verified = obj.optBoolean("verified", true),
            planCode = if (obj.isNull("planCode")) null else obj.optString("planCode"),
            expiresAt = if (obj.isNull("expiresAt")) null else obj.optString("expiresAt"),
            paymentsActivated = obj.optBoolean("paymentsActivated", false),
            recentIntents = intents
        )
    }

    suspend fun createVipIntent(planCode: String): VipIntentResult = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/vip/intent", JSONObject().put("planCode", planCode))
        VipIntentResult(
            ok = obj.optBoolean("ok"),
            intentId = obj.optString("intentId"),
            planCode = obj.optString("planCode"),
            status = obj.optString("status"),
            paymentsActivated = obj.optBoolean("paymentsActivated", false),
            isVip = obj.optBoolean("isVip", false),
            messageAr = obj.optString("messageAr"),
            messageEn = obj.optString("messageEn")
        )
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
            lastClientSyncedAt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
                .apply { timeZone = TimeZone.getTimeZone("UTC") }
                .format(Date())
        )
        BundlePayload(
            manifest = manifest,
            games = parseGames(obj.optJSONArray("games")),
            news = parseNews(obj.optJSONArray("news")),
            codes = parseCodes(obj.optJSONArray("codes"))
        )
    }

    // --- Stories ---
    suspend fun fetchStories(): List<StoryItem> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/stories")
        val arr = obj.optJSONArray("stories") ?: JSONArray()
        List(arr.length()) { i -> parseStory(arr.getJSONObject(i)) }
    }

    suspend fun createStory(
        type: String,
        textContent: String = "",
        mediaUrl: String = "",
        bgGradient: String = "purple-pink",
        gameId: String = "",
        pollQuestion: String = "",
        pollOptions: List<String> = emptyList(),
        privacy: String = "everyone"
    ): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("type", type)
            put("textContent", textContent)
            put("mediaUrl", mediaUrl)
            put("bgGradient", bgGradient)
            put("gameId", gameId)
            put("pollQuestion", pollQuestion)
            put("pollOptions", JSONArray(pollOptions))
            put("privacy", privacy)
        }
        executeJson("POST", "/api/stories", body).optString("id")
    }

    suspend fun markStoryViewed(storyId: String): Int = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/stories/${Uri.encode(storyId)}/view", JSONObject()).optInt("viewsCount", 0)
    }

    suspend fun toggleStoryLike(storyId: String): Pair<Boolean, Int> = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/stories/${Uri.encode(storyId)}/like", JSONObject())
        obj.optBoolean("liked") to obj.optInt("likesCount")
    }

    suspend fun voteStoryPoll(storyId: String, optionIndex: Int): List<StoryPollOption> = withContext(Dispatchers.IO) {
        val obj = executeJson(
            "POST",
            "/api/stories/${Uri.encode(storyId)}/poll/vote",
            JSONObject().put("optionIndex", optionIndex)
        )
        parseStoryPollOptions(obj.optJSONArray("pollOptions"))
    }

    suspend fun replyToStory(storyId: String, message: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/stories/${Uri.encode(storyId)}/reply", JSONObject().put("message", message))
        Unit
    }

    suspend fun fetchStoryViewers(storyId: String): List<StoryViewerItem> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/stories/${Uri.encode(storyId)}/viewers")
        val arr = obj.optJSONArray("viewers") ?: JSONArray()
        List(arr.length()) { i ->
            val v = arr.getJSONObject(i)
            StoryViewerItem(
                viewerId = v.optString("viewerId"),
                username = v.optString("username"),
                displayName = v.optString("displayName"),
                avatarColor = v.optString("avatarColor", "#7C3AED"),
                viewedAt = v.optString("viewedAt")
            )
        }
    }

    suspend fun toggleStoryHighlight(storyId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/stories/${Uri.encode(storyId)}/highlight", JSONObject()).optBoolean("isHighlight")
    }

    suspend fun deleteStory(storyId: String) = withContext(Dispatchers.IO) {
        executeJson("DELETE", "/api/stories/${Uri.encode(storyId)}")
        Unit
    }

    // --- Sounds, Drafts & Follow Requests ---
    suspend fun fetchSounds(): List<SoundTrackItem> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/sounds")
        val arr = obj.optJSONArray("sounds") ?: JSONArray()
        List(arr.length()) { i ->
            val s = arr.getJSONObject(i)
            SoundTrackItem(
                id = s.optString("id"),
                title = s.optString("title"),
                artist = s.optString("artist"),
                genre = s.optString("genre"),
                durationSec = s.optInt("durationSec", 30),
                usesCount = s.optInt("usesCount", 0),
                audioUrl = resolveMediaUrl(s.optString("audioUrl")),
                savedByMe = s.optBoolean("savedByMe", false)
            )
        }
    }

    suspend fun toggleSaveSound(soundId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/sounds/${Uri.encode(soundId)}/save", JSONObject()).optBoolean("saved")
    }

    suspend fun fetchDrafts(): List<DraftItem> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/creator/studio")
        val arr = obj.optJSONArray("drafts") ?: JSONArray()
        List(arr.length()) { i ->
            val d = arr.getJSONObject(i)
            DraftItem(
                id = d.optString("id"),
                draftType = d.optString("draft_type", d.optString("draftType", "video")),
                title = d.optString("title"),
                content = d.optString("content"),
                gameId = d.optString("game_id", d.optString("gameId", "")),
                mediaUrl = resolveMediaUrl(d.optString("media_url", d.optString("mediaUrl", ""))),
                updatedAt = d.optString("updated_at", d.optString("updatedAt", ""))
            )
        }
    }

    suspend fun saveDraft(draftType: String, title: String, content: String, gameId: String, mediaUrl: String = ""): String =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("draftType", draftType)
                put("title", title)
                put("content", content)
                put("gameId", gameId)
                put("mediaUrl", mediaUrl)
            }
            executeJson("POST", "/api/drafts", body).optString("id")
        }

    suspend fun deleteDraft(draftId: String) = withContext(Dispatchers.IO) {
        executeJson("DELETE", "/api/drafts/${Uri.encode(draftId)}")
        Unit
    }

    suspend fun fetchFollowRequests(): List<FollowRequestItem> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/follow-requests")
        val arr = obj.optJSONArray("requests") ?: JSONArray()
        List(arr.length()) { i ->
            val r = arr.getJSONObject(i)
            FollowRequestItem(
                id = r.optString("id"),
                requesterId = r.optString("requesterId"),
                username = r.optString("username"),
                displayName = r.optString("displayName"),
                avatarColor = r.optString("avatarColor", "#7C3AED"),
                isVip = r.optBoolean("isVip"),
                createdAt = r.optString("createdAt")
            )
        }
    }

    suspend fun respondFollowRequest(requestId: String, accept: Boolean) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/follow-requests/${Uri.encode(requestId)}/respond", JSONObject().put("accept", accept))
        Unit
    }

    // --- Marketplace ---
    suspend fun fetchMarketplace(query: String = "", category: String = "all"): MarketplacePayload =
        withContext(Dispatchers.IO) {
            val path = "/api/stores?q=${Uri.encode(query)}&category=${Uri.encode(category)}"
            val obj = executeJson("GET", path)
            val sArr = obj.optJSONArray("stores") ?: JSONArray()
            val pArr = obj.optJSONArray("products") ?: JSONArray()
            MarketplacePayload(
                stores = List(sArr.length()) { i -> parseStore(sArr.getJSONObject(i)) },
                products = List(pArr.length()) { i -> parseProduct(pArr.getJSONObject(i)) },
                paymentNotice = obj.optString("paymentNotice")
            )
        }

    suspend fun fetchMyStore(): StoreOwnerDashboard = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/stores/me")
        val storeObj = obj.optJSONObject("store")
        val pArr = obj.optJSONArray("products") ?: JSONArray()
        StoreOwnerDashboard(
            store = storeObj?.let { parseStore(it) },
            products = List(pArr.length()) { i -> parseProduct(pArr.getJSONObject(i)) }
        )
    }

    suspend fun createStoreProduct(title: String, description: String, category: String, priceUsd: Double): String =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("title", title)
                put("description", description)
                put("category", category)
                put("priceUsd", priceUsd)
            }
            executeJson("POST", "/api/stores/products", body).optString("id")
        }

    suspend fun deleteStoreProduct(productId: String) = withContext(Dispatchers.IO) {
        executeJson("DELETE", "/api/stores/products/${Uri.encode(productId)}")
        Unit
    }

    suspend fun submitStoreReview(storeId: String, rating: Int, comment: String) = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("rating", rating)
            put("comment", comment)
        }
        executeJson("POST", "/api/stores/${Uri.encode(storeId)}/reviews", body)
        Unit
    }

    // --- Community Hub (Groups, Clans, Tournaments, LFG, Live Rooms) ---
    suspend fun fetchCommunityHub(): CommunityHubPayload = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/community-hub")
        val liveObj = runCatching { executeJson("GET", "/api/live/rooms") }.getOrDefault(JSONObject())
        val gArr = obj.optJSONArray("groups") ?: JSONArray()
        val cArr = obj.optJSONArray("clans") ?: JSONArray()
        val tArr = obj.optJSONArray("tournaments") ?: JSONArray()
        val lArr = obj.optJSONArray("lfg") ?: JSONArray()
        val lrArr = liveObj.optJSONArray("rooms") ?: JSONArray()
        val infraReady = liveObj.optBoolean("liveInfraReady", false)
        CommunityHubPayload(
            groups = List(gArr.length()) { i ->
                val g = gArr.getJSONObject(i)
                GroupItem(
                    id = g.optString("id"),
                    name = g.optString("name"),
                    description = g.optString("description"),
                    gameId = g.optString("game_id", g.optString("gameId")),
                    platform = g.optString("platform", "All"),
                    privacy = g.optString("privacy", "public"),
                    membersCount = g.optInt("members_count", g.optInt("membersCount", 0)),
                    isMember = g.optBoolean("isMember", false)
                )
            },
            clans = List(cArr.length()) { i ->
                val c = cArr.getJSONObject(i)
                ClanItem(
                    id = c.optString("id"),
                    name = c.optString("name"),
                    tag = c.optString("tag"),
                    emblemColor = c.optString("emblem_color", "#7C3AED"),
                    description = c.optString("description"),
                    gameId = c.optString("game_id", c.optString("gameId")),
                    points = c.optInt("points", 0),
                    membersCount = c.optInt("members_count", c.optInt("membersCount", 0)),
                    isMember = c.optBoolean("isMember", false)
                )
            },
            tournaments = List(tArr.length()) { i ->
                val tr = tArr.getJSONObject(i)
                TournamentItem(
                    id = tr.optString("id"),
                    title = tr.optString("title"),
                    gameId = tr.optString("game_id", tr.optString("gameId")),
                    prizeLabel = tr.optString("prize_label", tr.optString("prizeLabel")),
                    startsAt = tr.optString("starts_at", tr.optString("startsAt")),
                    status = tr.optString("status", "open"),
                    participantsCount = tr.optInt("participantsCount", 0),
                    isRegistered = tr.optBoolean("isRegistered", false)
                )
            },
            lfg = List(lArr.length()) { i ->
                val lf = lArr.getJSONObject(i)
                LfgItem(
                    id = lf.optString("id"),
                    creatorDisplayName = lf.optString("creatorName", lf.optString("creatorDisplayName", "Player")),
                    gameId = lf.optString("game_id", lf.optString("gameId")),
                    platform = lf.optString("platform", "PC"),
                    mode = lf.optString("mode", "Ranked"),
                    regionGeneral = lf.optString("region_general", lf.optString("regionGeneral", "MENA")),
                    micRequired = lf.optInt("mic_required", 0) == 1 || lf.optBoolean("micRequired"),
                    note = lf.optString("note"),
                    applicantsCount = lf.optInt("applicantsCount", 0)
                )
            },
            liveRooms = List(lrArr.length()) { i ->
                val lr = lrArr.getJSONObject(i)
                LiveRoomItem(
                    id = lr.optString("id"),
                    hostId = lr.optString("host_id", lr.optString("hostId")),
                    hostDisplayName = lr.optString("hostName", lr.optString("hostDisplayName", "Host")),
                    title = lr.optString("title"),
                    gameId = lr.optString("game_id", lr.optString("gameId")),
                    roomType = lr.optString("room_type", lr.optString("roomType", "audio")),
                    isActive = lr.optInt("is_active", 1) == 1,
                    viewersCount = lr.optInt("viewers_count", lr.optInt("viewersCount", 0)),
                    liveInfraReady = infraReady
                )
            }
        )
    }

    suspend fun createGroup(name: String, description: String, gameId: String, platform: String, privacy: String): String =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("name", name)
                put("description", description)
                put("gameId", gameId)
                put("platform", platform)
                put("privacy", privacy)
            }
            executeJson("POST", "/api/groups", body).optString("id")
        }

    suspend fun joinGroup(groupId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/groups/${Uri.encode(groupId)}/join", JSONObject()).optBoolean("joined")
    }

    suspend fun createClan(name: String, tag: String, description: String, gameId: String): String =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("name", name)
                put("tag", tag)
                put("description", description)
                put("gameId", gameId)
            }
            executeJson("POST", "/api/clans", body).optString("id")
        }

    suspend fun joinClan(clanId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/clans/${Uri.encode(clanId)}/join", JSONObject()).optBoolean("joined")
    }

    suspend fun registerTournament(tournamentId: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/tournaments/${Uri.encode(tournamentId)}/register", JSONObject())
        Unit
    }

    suspend fun createLfg(gameId: String, platform: String, mode: String, regionGeneral: String, note: String, micRequired: Boolean): String =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("gameId", gameId)
                put("platform", platform)
                put("mode", mode)
                put("regionGeneral", regionGeneral)
                put("note", note)
                put("micRequired", micRequired)
            }
            executeJson("POST", "/api/lfg", body).optString("id")
        }

    suspend fun applyLfg(lfgId: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/lfg/${Uri.encode(lfgId)}/apply", JSONObject())
        Unit
    }

    suspend fun createLiveRoom(title: String, gameId: String, roomType: String): String =
        withContext(Dispatchers.IO) {
            val body = JSONObject().apply {
                put("title", title)
                put("gameId", gameId)
                put("roomType", roomType)
            }
            executeJson("POST", "/api/live/rooms", body).optString("id")
        }

    suspend fun joinLiveRoom(roomId: String): List<LiveMessageItem> = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/live/rooms/${Uri.encode(roomId)}/join", JSONObject())
        val arr = obj.optJSONArray("messages") ?: JSONArray()
        List(arr.length()) { i ->
            val m = arr.getJSONObject(i)
            LiveMessageItem(
                id = m.optString("id"),
                roomId = m.optString("roomId"),
                senderName = m.optString("senderName"),
                content = m.optString("content"),
                createdAt = m.optString("createdAt")
            )
        }
    }

    suspend fun sendLiveMessage(roomId: String, content: String): LiveMessageItem = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/live/rooms/${Uri.encode(roomId)}/messages", JSONObject().put("content", content))
        val m = obj.optJSONObject("message") ?: obj
        LiveMessageItem(
            id = m.optString("id"),
            roomId = m.optString("roomId", roomId),
            senderName = m.optString("senderName"),
            content = m.optString("content", content),
            createdAt = m.optString("createdAt")
        )
    }

    // --- Explore, Gamification, Knowledge Hub & AI ---
    suspend fun fetchExplore(): ExplorePayload = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/explore")
        val vArr = obj.optJSONArray("videos") ?: JSONArray()
        val cArr = obj.optJSONArray("creators") ?: JSONArray()
        val hArr = obj.optJSONArray("trendingHashtags") ?: JSONArray()
        ExplorePayload(
            videos = parseVideos(vArr),
            creators = List(cArr.length()) { i ->
                val c = cArr.getJSONObject(i)
                ExploreCreatorItem(
                    id = c.optString("id"),
                    username = c.optString("username"),
                    displayName = c.optString("displayName"),
                    avatarColor = c.optString("avatarColor", "#7C3AED"),
                    isVip = c.optBoolean("isVip"),
                    level = c.optInt("level", 1),
                    followersCount = c.optInt("followersCount", 0)
                )
            },
            trendingHashtags = List(hArr.length()) { i ->
                val h = hArr.getJSONObject(i)
                TrendingHashtag(h.optString("tag"), h.optInt("count", 0))
            }
        )
    }

    suspend fun fetchGamificationOverview(): GamificationOverview = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/gamification/overview")
        val qArr = obj.optJSONArray("quests") ?: JSONArray()
        val chArr = obj.optJSONArray("challenges") ?: JSONArray()
        val coArr = obj.optJSONArray("cosmetics") ?: JSONArray()
        GamificationOverview(
            xp = obj.optInt("xp", 0),
            level = obj.optInt("level", 1),
            dailyStreak = obj.optInt("dailyStreak", 0),
            claimedToday = obj.optBoolean("claimedToday", false),
            quests = List(qArr.length()) { i ->
                val q = qArr.getJSONObject(i)
                QuestItem(
                    id = q.optString("id"),
                    code = q.optString("code"),
                    title = q.optString("title"),
                    targetCount = q.optInt("targetCount", 1),
                    progress = q.optInt("progress", 0),
                    xpReward = q.optInt("xpReward", 10),
                    completed = q.optBoolean("completed", false)
                )
            },
            challenges = List(chArr.length()) { i ->
                val ch = chArr.getJSONObject(i)
                ChallengeItem(
                    id = ch.optString("id"),
                    title = ch.optString("title"),
                    gameId = ch.optString("gameId"),
                    rewardBadge = ch.optString("rewardBadge"),
                    endsAt = ch.optString("endsAt"),
                    joined = ch.optBoolean("joined", false),
                    entriesCount = ch.optInt("entriesCount", 0)
                )
            },
            cosmetics = List(coArr.length()) { i ->
                val co = coArr.getJSONObject(i)
                CosmeticItem(
                    id = co.optString("id"),
                    itemType = co.optString("itemType"),
                    name = co.optString("name"),
                    minLevel = co.optInt("minLevel", 1),
                    vipRequired = co.optBoolean("vipRequired", false),
                    previewColor = co.optString("previewColor", "#7C3AED"),
                    unlocked = co.optBoolean("unlocked", false),
                    equipped = co.optBoolean("equipped", false),
                    celebrityOnly = co.optBoolean("celebrityOnly", false)
                )
            },
            profileTheme = obj.optJSONObject("profileTheme")?.let { theme ->
                ProfileTheme(
                    frameId = theme.optString("frameId"),
                    bgThemeId = theme.optString("bgThemeId"),
                    coverId = theme.optString("coverId"),
                    badgeId = theme.optString("badgeId")
                )
            } ?: ProfileTheme()
        )
    }

    suspend fun claimDailyStreak(): Pair<Int, Int> = withContext(Dispatchers.IO) {
        val obj = executeJson("POST", "/api/gamification/daily-claim", JSONObject())
        obj.optInt("xp") to obj.optInt("level")
    }

    suspend fun enterChallenge(challengeId: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/challenges/${Uri.encode(challengeId)}/enter", JSONObject())
        Unit
    }

    suspend fun equipCosmetic(cosmeticId: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/cosmetics/equip", JSONObject().put("cosmeticId", cosmeticId))
        Unit
    }

    suspend fun fetchKnowledgeHub(): KnowledgeHubPayload = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/knowledge-hub")
        val rArr = obj.optJSONArray("releases") ?: JSONArray()
        val gArr = obj.optJSONArray("guides") ?: JSONArray()
        val tArr = obj.optJSONArray("trivia") ?: JSONArray()
        val sArr = obj.optJSONArray("serverStatusLinks") ?: obj.optJSONArray("serverStatuses") ?: JSONArray()
        val scArr = obj.optJSONArray("screenshots") ?: JSONArray()
        KnowledgeHubPayload(
            releases = List(rArr.length()) { i ->
                val r = rArr.getJSONObject(i)
                ReleaseItem(
                    id = r.optString("id"),
                    gameName = r.optString("game_name", r.optString("gameName")),
                    releaseDate = r.optString("release_date", r.optString("releaseDate")),
                    platforms = r.optString("platforms"),
                    summary = r.optString("summary"),
                    wishlisted = r.optBoolean("wishlisted", false)
                )
            },
            guides = List(gArr.length()) { i ->
                val g = gArr.getJSONObject(i)
                GuideItem(
                    id = g.optString("id"),
                    gameId = g.optString("game_id", g.optString("gameId")),
                    authorName = g.optString("authorName", "Player"),
                    title = g.optString("title"),
                    content = g.optString("content"),
                    createdAt = g.optString("created_at", g.optString("createdAt"))
                )
            },
            trivia = List(tArr.length()) { i ->
                val tr = tArr.getJSONObject(i)
                TriviaItem(
                    id = tr.optString("id"),
                    question = tr.optString("question"),
                    options = jsonList(tr.optJSONArray("options")),
                    xpReward = tr.optInt("xp_reward", tr.optInt("xpReward", 20))
                )
            },
            serverStatuses = List(sArr.length()) { i ->
                val ss = sArr.getJSONObject(i)
                ServerStatusItem(
                    gameName = ss.optString("gameName", ss.optString("name")),
                    officialUrl = ss.optString("officialUrl", ss.optString("url")),
                    note = ss.optString("note")
                )
            },
            screenshots = List(scArr.length()) { i ->
                val sc = scArr.getJSONObject(i)
                ScreenshotItem(
                    id = sc.optString("id"),
                    authorName = sc.optString("authorName", "Player"),
                    gameId = sc.optString("game_id", sc.optString("gameId")),
                    caption = sc.optString("caption"),
                    imageUrl = resolveMediaUrl(sc.optString("image_url", sc.optString("imageUrl")))
                )
            }
        )
    }

    suspend fun toggleWishlist(releaseId: String): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/wishlist/${Uri.encode(releaseId)}", JSONObject()).optBoolean("wishlisted")
    }

    suspend fun createGuide(gameId: String, title: String, content: String): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("gameId", gameId)
            put("title", title)
            put("content", content)
        }
        executeJson("POST", "/api/guides", body).optString("id")
    }

    suspend fun answerTrivia(triviaId: String, optionIndex: Int): Boolean = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/trivia/${Uri.encode(triviaId)}/answer", JSONObject().put("optionIndex", optionIndex))
            .optBoolean("correct")
    }

    suspend fun askAiAssistant(message: String, language: String): String = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("message", message)
            put("language", language)
        }
        executeJson("POST", "/api/ai/chat", body).optString("reply")
    }

    // --- Security Center ---
    suspend fun fetchSessions(): List<UserSessionItem> = withContext(Dispatchers.IO) {
        val obj = executeJson("GET", "/api/security/sessions")
        val arr = obj.optJSONArray("sessions") ?: JSONArray()
        List(arr.length()) { i ->
            val s = arr.getJSONObject(i)
            UserSessionItem(
                id = s.optString("id"),
                userAgent = s.optString("userAgent"),
                ipHint = s.optString("ipHint"),
                isCurrent = s.optBoolean("isCurrent"),
                lastActiveAt = s.optString("lastActiveAt"),
                createdAt = s.optString("createdAt")
            )
        }
    }

    suspend fun revokeSession(sessionId: String) = withContext(Dispatchers.IO) {
        executeJson("POST", "/api/security/sessions/${Uri.encode(sessionId)}/revoke", JSONObject())
        Unit
    }

    suspend fun changePassword(currentPassword: String, newPassword: String) = withContext(Dispatchers.IO) {
        val body = JSONObject().apply {
            put("currentPassword", currentPassword)
            put("newPassword", newPassword)
        }
        executeJson("POST", "/api/security/password", body)
        Unit
    }

    private fun parseUser(u: JSONObject): UserProfile {
        val linksObj = u.optJSONObject("socialLinks")
        val linksMap = mutableMapOf<String, String>()
        if (linksObj != null) {
            linksObj.keys().forEach { k ->
                val v = linksObj.optString(k)
                if (v.isNotBlank()) linksMap[k] = v
            }
        }
        return UserProfile(
            id = u.optString("id"),
            username = u.optString("username"),
            displayName = u.optString("displayName"),
            email = u.optString("email"),
            role = u.optString("role", "user"),
            accountType = u.optString("accountType", "personal"),
            isPrivate = u.optBoolean("isPrivate", false),
            countryCode = u.optString("countryCode", "DZ"),
            countryName = u.optString("countryName", "الجزائر"),
            regionState = u.optString("regionState"),
            language = u.optString("language", "ar"),
            platforms = jsonList(u.optJSONArray("platforms")),
            isMinor = u.optBoolean("isMinor"),
            isVip = u.optBoolean("isVip"),
            isCelebrityVerified = u.optBoolean("isCelebrityVerified", false),
            vipPlanCode = if (u.isNull("vipPlanCode")) null else u.optString("vipPlanCode"),
            vipExpiresAt = if (u.isNull("vipExpiresAt")) null else u.optString("vipExpiresAt"),
            avatarColor = u.optString("avatarColor", "#EC4899"),
            avatarUrl = u.optString("avatarUrl", ""),
            bio = u.optString("bio"),
            xp = u.optInt("xp", 0),
            level = u.optInt("level", 1),
            dailyStreak = u.optInt("dailyStreak", 0),
            socialLinks = linksMap,
            allowDmFrom = u.optString("allowDmFrom", "friends"),
            allowFriendRequestsFrom = u.optString("allowFriendRequestsFrom", "everyone"),
            allowCommentsFrom = u.optString("allowCommentsFrom", "everyone"),
            allowReposts = u.optBoolean("allowReposts", true)
        )
    }

    private fun parseStoryPollOptions(arr: JSONArray?): List<StoryPollOption> {
        if (arr == null) return emptyList()
        return List(arr.length()) { i ->
            val o = arr.optJSONObject(i)
            if (o != null) {
                StoryPollOption(
                    index = o.optInt("index", i),
                    label = o.optString("label", o.optString("text")),
                    votes = o.optInt("votes", 0)
                )
            } else {
                StoryPollOption(index = i, label = arr.optString(i), votes = 0)
            }
        }
    }

    private fun parseStory(s: JSONObject): StoryItem = StoryItem(
        id = s.optString("id"),
        authorId = s.optString("authorId"),
        authorUsername = s.optString("authorUsername"),
        authorDisplayName = s.optString("authorDisplayName"),
        authorAvatarColor = s.optString("authorAvatarColor", "#7C3AED"),
        authorIsVip = s.optBoolean("authorIsVip"),
        isSpecialFollower = s.optBoolean("isSpecialFollower", false),
        type = s.optString("type", "text"),
        textContent = s.optString("textContent"),
        mediaUrl = resolveMediaUrl(s.optString("mediaUrl")),
        bgGradient = s.optString("bgGradient", "purple-pink"),
        gameId = s.optString("gameId"),
        pollQuestion = s.optString("pollQuestion"),
        pollOptions = parseStoryPollOptions(s.optJSONArray("pollOptions")),
        myVoteIndex = if (s.isNull("myVoteIndex")) null else s.optInt("myVoteIndex"),
        isHighlight = s.optBoolean("isHighlight", false),
        privacy = s.optString("privacy", "everyone"),
        viewsCount = s.optInt("viewsCount", 0),
        likesCount = s.optInt("likesCount", 0),
        likedByMe = s.optBoolean("likedByMe", false),
        createdAt = s.optString("createdAt"),
        expiresAt = s.optString("expiresAt")
    )

    private fun parseStore(s: JSONObject): BusinessStoreItem = BusinessStoreItem(
        id = s.optString("id"),
        ownerId = s.optString("owner_id", s.optString("ownerId")),
        storeName = s.optString("store_name", s.optString("storeName")),
        description = s.optString("description"),
        countryCode = s.optString("country_code", s.optString("countryCode")),
        isVerified = s.optInt("is_verified", 1) == 1 || s.optBoolean("isVerified", true),
        ratingAvg = s.optDouble("rating_avg", s.optDouble("ratingAvg", 5.0)),
        ratingCount = s.optInt("rating_count", s.optInt("ratingCount", 0)),
        ownerDisplayName = s.optString("ownerDisplayName"),
        ownerUsername = s.optString("ownerUsername")
    )

    private fun parseProduct(p: JSONObject): StoreProductItem = StoreProductItem(
        id = p.optString("id"),
        storeId = p.optString("store_id", p.optString("storeId")),
        title = p.optString("title"),
        description = p.optString("description"),
        category = p.optString("category"),
        priceUsd = p.optDouble("price_usd", p.optDouble("priceUsd", 0.0)),
        imageUrl = resolveMediaUrl(p.optString("image_url", p.optString("imageUrl"))),
        stockStatus = p.optString("stock_status", p.optString("stockStatus", "available")),
        storeName = p.optString("storeName"),
        isVerified = p.optInt("storeVerified", 1) == 1 || p.optBoolean("isVerified", true)
    )

    private fun parseChatMessage(m: JSONObject): ChatMessage = ChatMessage(
        id = m.optString("id"),
        senderId = m.optString("senderId"),
        receiverId = m.optString("receiverId"),
        content = m.optString("content"),
        status = m.optString("status", "sent"),
        deliveredAt = m.optString("deliveredAt"),
        readAt = m.optString("readAt"),
        createdAt = m.optString("createdAt")
    )

    private fun parseNotification(n: JSONObject): UserNotificationItem = UserNotificationItem(
        id = n.optString("id"),
        actorId = n.optString("actorId"),
        type = n.optString("type"),
        title = n.optString("title"),
        body = n.optString("body"),
        refId = n.optString("refId"),
        isRead = n.optBoolean("isRead"),
        createdAt = n.optString("createdAt")
    )

    private fun parseGame(g: JSONObject): GameInfo = GameInfo(
        id = g.optString("id"),
        slug = g.optString("slug"),
        name = g.optString("name"),
        genre = g.optString("genre"),
        category = g.optString("category", "Action"),
        description = g.optString("description"),
        developer = g.optString("developer"),
        latestUpdateNote = g.optString("latestUpdateNote"),
        followersCount = g.optInt("followersCount", 0),
        isFollowing = g.optBoolean("isFollowing", false),
        newsCount = g.optInt("newsCount", 0),
        postsCount = g.optInt("postsCount", 0),
        videosCount = g.optInt("videosCount", 0),
        codesCount = g.optInt("codesCount", 0),
        coverImage = resolveMediaUrl(g.optString("coverImage")),
        isPopular = g.optBoolean("isPopular")
    )

    private fun parseGames(arr: JSONArray?): List<GameInfo> {
        if (arr == null) return emptyList()
        return List(arr.length()) { i -> parseGame(arr.getJSONObject(i)) }
    }

    private fun parseNews(arr: JSONArray?): List<NewsArticle> {
        if (arr == null) return emptyList()
        return List(arr.length()) { i ->
            val n = arr.getJSONObject(i)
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
    }

    private fun parseCodes(arr: JSONArray?): List<GameCode> {
        if (arr == null) return emptyList()
        return List(arr.length()) { i ->
            val c = arr.getJSONObject(i)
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
    }

    private fun parsePosts(arr: JSONArray?): List<CommunityPost> {
        if (arr == null) return emptyList()
        return List(arr.length()) { i ->
            val p = arr.getJSONObject(i)
            CommunityPost(
                id = p.optString("id"),
                authorId = p.optString("authorId"),
                authorUsername = p.optString("authorUsername"),
                authorDisplayName = p.optString("authorDisplayName"),
                authorAvatarColor = p.optString("authorAvatarColor", "#EC4899"),
                authorIsVip = p.optBoolean("authorIsVip"),
                authorIsCelebrityVerified = p.optBoolean("authorIsCelebrityVerified", false),
                authorIsCreator = p.optBoolean("authorIsCreator", false),
                authorAccountType = p.optString("authorAccountType", "personal"),
                authorLevel = p.optInt("authorLevel", 1),
                isSpecialFollower = p.optBoolean("isSpecialFollower", false),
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
                isSpoiler = p.optBoolean("isSpoiler", false),
                commentsEnabled = p.optBoolean("commentsEnabled", true),
                isPinned = p.optBoolean("isPinned", false),
                repostsCount = p.optInt("repostsCount", 0),
                repostedByName = p.optString("repostedByName"),
                likesCount = p.optInt("likesCount"),
                commentsCount = p.optInt("commentsCount"),
                likedByMe = p.optBoolean("likedByMe", false),
                createdAt = p.optString("createdAt")
            )
        }
    }

    private fun parseVideos(arr: JSONArray?): List<ShortVideo> {
        if (arr == null) return emptyList()
        return List(arr.length()) { i ->
            val v = arr.getJSONObject(i)
            ShortVideo(
                id = v.optString("id"),
                authorId = v.optString("authorId"),
                authorUsername = v.optString("authorUsername"),
                authorDisplayName = v.optString("authorDisplayName"),
                authorAvatarColor = v.optString("authorAvatarColor", "#EC4899"),
                authorIsVip = v.optBoolean("authorIsVip"),
                authorIsCelebrityVerified = v.optBoolean("authorIsCelebrityVerified", false),
                authorIsCreator = v.optBoolean("authorIsCreator", false),
                authorAccountType = v.optString("authorAccountType", "personal"),
                authorLevel = v.optInt("authorLevel", 1),
                isSpecialFollower = v.optBoolean("isSpecialFollower", false),
                authorPlatforms = jsonList(v.optJSONArray("authorPlatforms")),
                gameId = v.optString("gameId"),
                gameName = v.optString("gameName"),
                countryCode = v.optString("countryCode"),
                title = v.optString("title"),
                caption = v.optString("caption"),
                category = v.optString("category", "Gameplay"),
                videoUrl = resolveMediaUrl(v.optString("videoUrl")),
                coverUrl = resolveMediaUrl(v.optString("coverUrl")),
                storageProvider = v.optString("storageProvider", "local"),
                fileSizeBytes = v.optLong("fileSizeBytes", 0L),
                mimeType = v.optString("mimeType", "video/mp4"),
                soundId = if (v.isNull("soundId")) null else v.optString("soundId"),
                soundTitle = v.optString("soundTitle"),
                soundArtist = v.optString("soundArtist"),
                viewsCount = v.optInt("viewsCount", 0),
                repostsCount = v.optInt("repostsCount", 0),
                isSpoiler = v.optBoolean("isSpoiler", false),
                commentsEnabled = v.optBoolean("commentsEnabled", true),
                isPinned = v.optBoolean("isPinned", false),
                savedByMe = v.optBoolean("savedByMe", false),
                likesCount = v.optInt("likesCount"),
                commentsCount = v.optInt("commentsCount"),
                likedByMe = v.optBoolean("likedByMe", false),
                isTrending = v.optBoolean("isTrending"),
                createdAt = v.optString("createdAt")
            )
        }
    }

    private fun jsonList(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        return List(arr.length()) { i -> arr.optString(i) }
    }
}
