package com.faceintel.ficg.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.*
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.ui.components.StoriesBar
import com.faceintel.ficg.ui.components.UserBadgesRow
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun HomeScreen(
    language: String,
    user: UserProfile?,
    countries: List<CountryOption>,
    activeCountryCode: String,
    onChangeCountryCode: (String) -> Unit,
    scope: CountryScope,
    onChangeScope: (CountryScope) -> Unit,
    games: List<GameInfo>,
    posts: List<CommunityPost>,
    suggestions: List<FriendSuggestion>,
    communities: List<CountryCommunitySummary>,
    isLoading: Boolean = false,
    feedError: String = "",
    api: FicgApiClient,
    onRefreshFeed: () -> Unit,
    onSelectGame: (String) -> Unit,
    onNavigateToAuth: () -> Unit
) {
    val s = getStrings(language)
    val extra = getExtraStrings(language)
    val context = LocalContext.current
    val coroutine = rememberCoroutineScope()

    var selectedGameFilter by remember { mutableStateOf("all") }
    var postText by remember { mutableStateOf("") }
    var postGameId by remember { mutableStateOf("gta6") }
    var postIsSpoiler by remember { mutableStateOf(false) }
    var selectedImageUri by remember { mutableStateOf<Uri?>(null) }
    var publishing by remember { mutableStateOf(false) }
    var feedbackMsg by remember { mutableStateOf("") }
    var actionNotice by remember { mutableStateOf("") }
    var savedPostIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var postReactions by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var postReactionCounts by remember { mutableStateOf<Map<String, Map<String, Int>>>(emptyMap()) }
    var hiddenPostIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var newPostsCount by remember { mutableIntStateOf(0) }
    var knownPostIds by remember { mutableStateOf<Set<String>?>(null) }
    val listState = rememberLazyListState()

    LaunchedEffect(user?.id) {
        if (user == null) savedPostIds = emptySet()
        else runCatching { api.fetchSavedPostIds() }.onSuccess { savedPostIds = it }
    }
    LaunchedEffect(posts) {
        val incomingIds = posts.map { it.id }.toSet()
        if (incomingIds.isNotEmpty()) {
            val known = knownPostIds
            if (known == null) knownPostIds = incomingIds
            else {
                val added = incomingIds - known
                if (added.isNotEmpty()) newPostsCount += added.size
                knownPostIds = known + incomingIds
            }
        }
    }

    var translatedMap by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var translatingPostKeys by remember { mutableStateOf<Set<String>>(emptySet()) }
    var translatePostErrors by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var translatedCommentsMap by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var translatingCommentKeys by remember { mutableStateOf<Set<String>>(emptySet()) }
    var translateCommentErrors by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    val revealedSpoilers = remember { mutableStateMapOf<String, Boolean>() }
    var activeCommentsPost by remember { mutableStateOf<CommunityPost?>(null) }
    var commentsList by remember { mutableStateOf<List<PostComment>>(emptyList()) }
    var commentsLoading by remember { mutableStateOf(false) }
    var newCommentText by remember { mutableStateOf("") }
    var replyTargetId by remember { mutableStateOf<String?>(null) }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        selectedImageUri = uri
    }

    val visiblePosts = remember(posts, selectedGameFilter, hiddenPostIds) {
        posts.filter { post -> (selectedGameFilter == "all" || post.gameId == selectedGameFilter) && post.id !in hiddenPostIds }
    }

    fun countryDisplay(code: String, fallback: String): String {
        val c = countries.find { it.code == code } ?: return fallback
        return if (language == "ar") c.nameAr else c.nameEn
    }

    LazyColumn(
        state = listState,
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        if (newPostsCount > 0) {
            item {
                Button(
                    onClick = {
                        newPostsCount = 0
                        coroutine.launch { listState.animateScrollToItem(0) }
                    },
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                ) { Text(if (language == "ar") "$newPostsCount منشور جديد — اعرض الأحدث" else "$newPostsCount new posts — show latest") }
            }
        }

        // Hero Banner
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(18.dp))
                    .background(Brush.linearGradient(listOf(FicgSurface, Color(0xFF231333))))
                    .border(1.dp, FicgPink.copy(alpha = 0.35f), RoundedCornerShape(18.dp))
                    .padding(18.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = "FACE INTEL COMMUNITY GAMING",
                        color = FicgPink,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Bold
                    )
                    Text(
                        text = s.heroTitle,
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onSurface
                    )
                    Text(
                        text = s.heroSubtitle,
                        fontSize = 13.sp,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
        }

        // 24h Stories Bar
        item {
            StoriesBar(
                language = language,
                user = user,
                games = games,
                api = api,
                onNavigateToAuth = onNavigateToAuth
            )
        }

        if (isLoading && posts.isEmpty()) {
            item {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    CircularProgressIndicator(modifier = Modifier.size(20.dp), color = FicgPink, strokeWidth = 2.dp)
                    Spacer(Modifier.width(8.dp))
                    Text(s.loadingLabel, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }

        if (feedError.isNotBlank()) {
            item {
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = FicgRose.copy(alpha = 0.14f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(12.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(feedError, color = FicgRose, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        TextButton(onClick = onRefreshFeed) {
                            Text(s.retryLabel, color = FicgPink, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        if (actionNotice.isNotBlank()) {
            item {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = FicgGreen.copy(alpha = 0.15f),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(actionNotice, color = FicgGreen, fontSize = 12.sp)
                        Text("✕", color = FicgMuted, modifier = Modifier.clickable { actionNotice = "" })
                    }
                }
            }
        }

        // Popular Games Horizontal Strip (opens dedicated game section)
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = s.popularGames,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(games, key = { it.id }) { game ->
                        Surface(
                            modifier = Modifier
                                .width(148.dp)
                                .clickable { onSelectGame(game.id) },
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            tonalElevation = 2.dp
                        ) {
                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                if (game.coverImage.isNotBlank()) {
                                    AsyncImage(
                                        model = game.coverImage,
                                        contentDescription = game.name,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .height(72.dp)
                                            .clip(RoundedCornerShape(10.dp))
                                    )
                                }
                                Text(game.name, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(game.category, fontSize = 10.sp, color = FicgPink, maxLines = 1)
                                Text("${game.followersCount} ${s.followersLabel}", fontSize = 10.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
                            }
                        }
                    }
                }
            }
        }

        // Country Scope Selector (My Country / Neighbors / World)
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    listOf(
                        CountryScope.COUNTRY to s.scopeCountry,
                        CountryScope.NEIGHBORS to s.scopeNeighbors,
                        CountryScope.WORLD to s.scopeWorld
                    ).forEach { (itemScope, label) ->
                        val active = scope == itemScope
                        FilterChip(
                            selected = active,
                            onClick = { onChangeScope(itemScope) },
                            label = { Text(label, fontSize = 12.sp) },
                            colors = FilterChipDefaults.filterChipColors(
                                selectedContainerColor = FicgPink,
                                selectedLabelColor = Color.White
                            )
                        )
                    }
                }

                // Game Filter Chips
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        FilterChip(
                            selected = selectedGameFilter == "all",
                            onClick = { selectedGameFilter = "all" },
                            label = { Text(s.allGames, fontSize = 12.sp) }
                        )
                    }
                    items(games, key = { it.id }) { g ->
                        FilterChip(
                            selected = selectedGameFilter == g.id,
                            onClick = { selectedGameFilter = g.id },
                            label = { Text(g.name, fontSize = 12.sp) }
                        )
                    }
                }
            }
        }

        // Create Post Box
        item {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = postText,
                        onValueChange = { postText = it },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = { Text(if (user != null) s.postPlaceholder else s.guestPrompt, fontSize = 13.sp) },
                        minLines = 2,
                        maxLines = 4
                    )

                    if (selectedImageUri != null) {
                        Text(
                            text = "✓ ${selectedImageUri?.lastPathSegment ?: "Photo"}",
                            color = FicgGreen,
                            fontSize = 12.sp
                        )
                    }
                    if (feedbackMsg.isNotBlank()) {
                        Text(feedbackMsg, color = FicgRose, fontSize = 12.sp)
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedButton(
                                onClick = { photoPicker.launch("image/*") },
                                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
                            ) {
                                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text(s.addPhoto, fontSize = 12.sp)
                            }
                            TextButton(onClick = {
                                val idx = games.indexOfFirst { it.id == postGameId }
                                if (games.isNotEmpty()) {
                                    postGameId = games[(idx + 1) % games.size].id
                                }
                            }) {
                                Text(games.find { it.id == postGameId }?.name ?: "GTA 6", color = FicgPink, fontSize = 12.sp)
                            }
                            FilterChip(
                                selected = postIsSpoiler,
                                onClick = { postIsSpoiler = !postIsSpoiler },
                                label = { Text(extra.markSpoilerOption, fontSize = 10.sp) }
                            )
                        }

                        Button(
                            enabled = !publishing,
                            colors = ButtonDefaults.buttonColors(containerColor = FicgPink),
                            onClick = {
                                if (user == null) {
                                    onNavigateToAuth()
                                    return@Button
                                }
                                if (postText.trim().length < 3) return@Button
                                coroutine.launch {
                                    publishing = true
                                    feedbackMsg = ""
                                    try {
                                        var uploadedUrl = ""
                                        selectedImageUri?.let { uri ->
                                            val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                                            val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                                            if (bytes != null && bytes.isNotEmpty()) {
                                                uploadedUrl = api.uploadMediaBinary(mime, bytes) {}.url
                                            }
                                        }
                                        api.createPost(
                                            content = postText.trim(),
                                            gameId = postGameId,
                                            mediaUrl = uploadedUrl,
                                            isSpoiler = postIsSpoiler
                                        )
                                        postText = ""
                                        postIsSpoiler = false
                                        selectedImageUri = null
                                        onRefreshFeed()
                                    } catch (e: Exception) {
                                        val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                        feedbackMsg = translateErrorCode(code, language)
                                    } finally {
                                        publishing = false
                                    }
                                }
                            }
                        ) {
                            Text(if (user != null) s.publishPost else s.loginTitle, fontSize = 12.sp)
                        }
                    }
                }
            }
        }

        // Community Posts
        items(visiblePosts, key = { it.id }) { post ->
            val pKey = "${post.id}:$language"
            val translated = translatedMap[pKey]
            val isTranslating = translatingPostKeys.contains(pKey)
            val translateError = translatePostErrors[pKey]
            val borderColor = if (post.authorIsVip) FicgGold.copy(alpha = 0.55f) else Color.White.copy(alpha = 0.08f)
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier
                    .fillMaxWidth()
                    .border(if (post.authorIsVip) 1.5.dp else 1.dp, borderColor, RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.weight(1f)
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(40.dp)
                                    .clip(CircleShape)
                                    .background(parseHexColor(post.authorAvatarColor))
                                    .then(
                                        if (post.authorIsVip) Modifier.border(2.dp, FicgGold, CircleShape) else Modifier
                                    ),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    post.authorDisplayName.take(2).uppercase(),
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp
                                )
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(post.authorDisplayName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    if (post.isPinned) Text("📌", fontSize = 11.sp)
                                }
                                UserBadgesRow(
                                    isVip = post.authorIsVip,
                                    platforms = post.authorPlatforms,
                                    isSpecialFollower = post.isSpecialFollower,
                                    isCreator = post.authorIsCreator,
                                    accountType = post.authorAccountType,
                                    level = post.authorLevel,
                                    language = language
                                )
                                Text(
                                    "${post.gameName} · ${countryDisplay(post.countryCode, post.countryName)}${if (post.regionState.isNotBlank()) " (${post.regionState})" else ""}",
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        Row {
                            IconButton(
                                enabled = !isTranslating,
                                onClick = {
                                    if (translated != null) {
                                        translatedMap = translatedMap - pKey
                                        translatePostErrors = translatePostErrors - pKey
                                    } else {
                                        coroutine.launch {
                                            translatingPostKeys = translatingPostKeys + pKey
                                            translatePostErrors = translatePostErrors - pKey
                                            try {
                                                val res = api.translateText(post.content, language)
                                                translatedMap = translatedMap + (pKey to res)
                                            } catch (e: Exception) {
                                                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                                translatePostErrors = translatePostErrors + (pKey to translateErrorCode(code, language))
                                            } finally {
                                                translatingPostKeys = translatingPostKeys - pKey
                                            }
                                        }
                                    }
                                }
                            ) {
                                Icon(
                                    Icons.Default.Info,
                                    contentDescription = if (translated != null) s.showOriginal else s.translate,
                                    tint = if (translated != null) FicgPurpleGlow else FicgPink,
                                    modifier = Modifier.size(18.dp)
                                )
                            }
                            if (user != null && user.id == post.authorId) {
                                IconButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.togglePinPost(post.id) }.onSuccess { onRefreshFeed() }
                                    }
                                }) {
                                    Icon(Icons.Default.PushPin, contentDescription = extra.pinAction, tint = FicgGold, modifier = Modifier.size(18.dp))
                                }
                                IconButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.deletePost(post.id) }.onSuccess { onRefreshFeed() }
                                    }
                                }) {
                                    Icon(Icons.Default.Delete, contentDescription = extra.deleteAction, tint = FicgRose, modifier = Modifier.size(18.dp))
                                }
                            } else if (user != null) {
                                IconButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.reportContent("post", post.id, "Reported from Android") }
                                            .onSuccess { actionNotice = s.reportedToast }
                                    }
                                }) {
                                    Icon(Icons.Default.Warning, contentDescription = s.report, tint = FicgGold, modifier = Modifier.size(18.dp))
                                }
                                IconButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.blockUser(post.authorId) }
                                            .onSuccess { onRefreshFeed() }
                                    }
                                }) {
                                    Icon(Icons.Default.Clear, contentDescription = s.block, tint = FicgRose, modifier = Modifier.size(18.dp))
                                }
                                IconButton(onClick = {
                                    hiddenPostIds = hiddenPostIds + post.id
                                    actionNotice = if (language == "ar") "تم إخفاء المنشور من خلاصتك" else "Post hidden from your feed"
                                }) {
                                    Icon(Icons.Default.VisibilityOff, contentDescription = if (language == "ar") "إخفاء المنشور" else "Hide post", tint = FicgMuted, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }

                    val spoilerHidden = post.isSpoiler && revealedSpoilers[post.id] != true
                    if (spoilerHidden) {
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = FicgGold.copy(alpha = 0.14f),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(extra.spoilerWarningLabel, color = FicgGold, fontSize = 12.sp, modifier = Modifier.weight(1f))
                                TextButton(onClick = { revealedSpoilers[post.id] = true }) {
                                    Text(extra.revealSpoilerBtn, color = FicgPink, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                }
                            }
                        }
                    } else {
                        Text(
                            text = translated ?: post.content,
                            fontSize = 14.sp,
                            lineHeight = 20.sp
                        )
                        if (isTranslating) {
                            Text(
                                text = extra.translatingLabel,
                                fontSize = 11.sp,
                                color = FicgPink
                            )
                        } else if (translated != null) {
                            Text(
                                text = s.showOriginal,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = FicgPink,
                                modifier = Modifier.clickable {
                                    translatedMap = translatedMap - pKey
                                    translatePostErrors = translatePostErrors - pKey
                                }
                            )
                        }
                        if (!translateError.isNullOrBlank()) {
                            Text(
                                text = translateError,
                                fontSize = 11.sp,
                                color = FicgRose
                            )
                        }

                        if (post.mediaUrl.isNotBlank()) {
                            AsyncImage(
                                model = post.mediaUrl,
                                contentDescription = post.gameName,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(190.dp)
                                    .clip(RoundedCornerShape(12.dp))
                            )
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        listOf("❤️", "🔥", "😂", "😮").forEach { emoji ->
                            TextButton(
                                onClick = {
                                    if (user == null) onNavigateToAuth()
                                    else coroutine.launch {
                                        runCatching { api.togglePostReaction(post.id, emoji) }
                                            .onSuccess { (reaction, counts) ->
                                                postReactions = postReactions + (post.id to reaction)
                                                postReactionCounts = postReactionCounts + (post.id to counts)
                                            }
                                    }
                                },
                                contentPadding = PaddingValues(horizontal = 6.dp, vertical = 2.dp)
                            ) {
                                Text(
                                    "$emoji ${postReactionCounts[post.id]?.get(emoji) ?: 0}",
                                    fontSize = 11.sp,
                                    color = if (postReactions[post.id] == emoji) FicgPink else MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }

                    HorizontalDivider(color = Color.White.copy(alpha = 0.08f))

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween
                    ) {
                        TextButton(onClick = {
                            if (user == null) { onNavigateToAuth(); return@TextButton }
                            coroutine.launch {
                                runCatching { api.toggleLikePost(post.id) }
                                onRefreshFeed()
                            }
                        }) {
                            Icon(
                                if (post.likedByMe) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                contentDescription = null,
                                tint = FicgPink,
                                modifier = Modifier.size(16.dp)
                            )
                            Spacer(Modifier.width(4.dp))
                            Text("${post.likesCount}", fontSize = 12.sp)
                        }

                        if (post.commentsEnabled) {
                            TextButton(onClick = {
                                activeCommentsPost = post
                                commentsLoading = true
                                coroutine.launch {
                                    commentsList = runCatching { api.fetchComments(post.id) }.getOrDefault(emptyList())
                                    commentsLoading = false
                                }
                            }) {
                                Icon(Icons.Default.Email, contentDescription = null, tint = FicgPurple, modifier = Modifier.size(16.dp))
                                Spacer(Modifier.width(4.dp))
                                Text("${post.commentsCount}", fontSize = 12.sp)
                            }
                        }

                        TextButton(onClick = {
                            if (user == null) { onNavigateToAuth(); return@TextButton }
                            coroutine.launch {
                                runCatching { api.repostContent("post", post.id) }
                                    .onSuccess {
                                        actionNotice = extra.repostBtn
                                        onRefreshFeed()
                                    }
                                    .onFailure { e ->
                                        val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                        actionNotice = translateErrorCode(code, language)
                                    }
                            }
                        }) {
                            Icon(Icons.Default.Repeat, contentDescription = extra.repostBtn, tint = FicgPurpleGlow, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("${post.repostsCount}", fontSize = 12.sp)
                        }

                        TextButton(onClick = {
                            if (user == null) { onNavigateToAuth(); return@TextButton }
                            coroutine.launch {
                                runCatching { api.toggleSavedPost(post.id) }
                                    .onSuccess { saved ->
                                        savedPostIds = if (saved) savedPostIds + post.id else savedPostIds - post.id
                                        actionNotice = if (saved) (if (language == "ar") "تم حفظ المنشور" else "Post saved") else (if (language == "ar") "تمت إزالة المنشور من المحفوظات" else "Post unsaved")
                                    }
                            }
                        }) {
                            Icon(if (post.id in savedPostIds) Icons.Default.Bookmark else Icons.Default.BookmarkBorder, contentDescription = if (language == "ar") "حفظ المنشور" else "Save post", tint = FicgPurpleGlow, modifier = Modifier.size(16.dp))
                        }

                        TextButton(onClick = {
                            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                putExtra(Intent.EXTRA_TEXT, "${post.authorDisplayName} (${post.gameName}): ${post.content}")
                                type = "text/plain"
                            }
                            context.startActivity(Intent.createChooser(sendIntent, s.share))
                        }) {
                            Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                        }
                    }

                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(2.dp), verticalAlignment = Alignment.CenterVertically) {
                        listOf("❤️", "🔥", "😂", "😮").forEach { emoji ->
                            val selected = postReactions[post.id] == emoji
                            val count = postReactionCounts[post.id]?.get(emoji) ?: 0
                            TextButton(
                                onClick = {
                                    if (user == null) { onNavigateToAuth(); return@TextButton }
                                    coroutine.launch {
                                        runCatching { api.togglePostReaction(post.id, emoji) }.onSuccess { result ->
                                            postReactions = if (result.first.isBlank()) postReactions - post.id else postReactions + (post.id to result.first)
                                            postReactionCounts = postReactionCounts + (post.id to result.second)
                                        }
                                    }
                                },
                                colors = ButtonDefaults.textButtonColors(contentColor = if (selected) FicgPink else FicgMuted),
                                contentPadding = PaddingValues(horizontal = 5.dp, vertical = 2.dp)
                            ) { Text("$emoji" + if (count > 0) " $count" else "", fontSize = 11.sp) }
                        }
                    }
                }
            }
        }

        // Friend Suggestions & Communities Discovery
        if (suggestions.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(s.addFriend, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(suggestions, key = { it.id }) { player ->
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier
                                    .width(185.dp)
                                    .border(
                                        1.dp,
                                        if (player.isVip) FicgGold.copy(alpha = 0.5f) else Color.White.copy(alpha = 0.08f),
                                        RoundedCornerShape(14.dp)
                                    )
                            ) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(player.displayName, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                    UserBadgesRow(isVip = player.isVip, platforms = player.platforms, maxPlatforms = 2)
                                    Text(countryDisplay(player.countryCode, player.countryName), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Button(
                                        onClick = {
                                            if (user == null) { onNavigateToAuth(); return@Button }
                                            coroutine.launch {
                                                try {
                                                    api.sendFriendRequest(player.id)
                                                    actionNotice = s.requestSentLabel
                                                } catch (e: Exception) {
                                                    val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                                    feedbackMsg = translateErrorCode(code, language)
                                                }
                                            }
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text(s.addFriend, fontSize = 11.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (communities.isNotEmpty()) {
            item {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(s.scopeCountry, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(communities, key = { it.countryCode }) { c ->
                            AssistChip(
                                onClick = {
                                    onChangeCountryCode(c.countryCode)
                                    onChangeScope(CountryScope.COUNTRY)
                                },
                                label = { Text("${countryDisplay(c.countryCode, c.countryName)} (${c.membersCount})") }
                            )
                        }
                    }
                }
            }
        }
    }

    // Comments & Replies Dialog
    activeCommentsPost?.let { targetPost ->
        AlertDialog(
            onDismissRequest = {
                activeCommentsPost = null
                replyTargetId = null
            },
            title = { Text("${s.comment} (${commentsList.size})", fontSize = 16.sp, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.heightIn(max = 340.dp)) {
                    if (commentsLoading) {
                        CircularProgressIndicator(modifier = Modifier.size(22.dp).align(Alignment.CenterHorizontally), color = FicgPink)
                    }
                    LazyColumn(modifier = Modifier.weight(1f, fill = false), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(commentsList, key = { it.id }) { c ->
                            val cKey = "${c.id}:$language"
                            val cTranslated = translatedCommentsMap[cKey]
                            val cTranslating = translatingCommentKeys.contains(cKey)
                            val cError = translateCommentErrors[cKey]
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth().padding(start = if (c.parentId != null) 16.dp else 0.dp)
                            ) {
                                Column(modifier = Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(c.authorDisplayName, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = FicgPink)
                                    UserBadgesRow(
                                        isVip = c.authorIsVip,
                                        platforms = c.authorPlatforms,
                                        maxPlatforms = 2,
                                        isSpecialFollower = c.isSpecialFollower,
                                        language = language
                                    )
                                    Text(cTranslated ?: c.content, fontSize = 13.sp)
                                    if (!cError.isNullOrBlank()) {
                                        Text(cError, fontSize = 11.sp, color = FicgRose)
                                    }
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(14.dp),
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(
                                            text = "↩",
                                            color = FicgPurple,
                                            fontSize = 12.sp,
                                            modifier = Modifier.clickable { replyTargetId = c.id }
                                        )
                                        Text(
                                            text = if (cTranslating) extra.translatingLabel else if (cTranslated != null) s.showOriginal else s.translate,
                                            color = FicgPink,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Medium,
                                            modifier = Modifier.clickable(enabled = !cTranslating) {
                                                if (cTranslated != null) {
                                                    translatedCommentsMap = translatedCommentsMap - cKey
                                                    translateCommentErrors = translateCommentErrors - cKey
                                                } else {
                                                    coroutine.launch {
                                                        translatingCommentKeys = translatingCommentKeys + cKey
                                                        translateCommentErrors = translateCommentErrors - cKey
                                                        try {
                                                            val res = api.translateText(c.content, language)
                                                            translatedCommentsMap = translatedCommentsMap + (cKey to res)
                                                        } catch (e: Exception) {
                                                            val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                                            translateCommentErrors = translateCommentErrors + (cKey to translateErrorCode(code, language))
                                                        } finally {
                                                            translatingCommentKeys = translatingCommentKeys - cKey
                                                        }
                                                    }
                                                }
                                            }
                                        )
                                    }
                                }
                            }
                        }
                    }
                    OutlinedTextField(
                        value = newCommentText,
                        onValueChange = { newCommentText = it },
                        placeholder = { Text(s.comment, fontSize = 12.sp) },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    colors = ButtonDefaults.buttonColors(containerColor = FicgPink),
                    onClick = {
                        if (user == null) {
                            activeCommentsPost = null
                            onNavigateToAuth()
                            return@Button
                        }
                        if (newCommentText.isBlank()) return@Button
                        coroutine.launch {
                            runCatching { api.addComment(targetPost.id, newCommentText.trim(), replyTargetId) }
                            newCommentText = ""
                            replyTargetId = null
                            commentsList = runCatching { api.fetchComments(targetPost.id) }.getOrDefault(emptyList())
                            onRefreshFeed()
                        }
                    }
                ) {
                    Text(s.send)
                }
            },
            dismissButton = {
                TextButton(onClick = { activeCommentsPost = null }) { Text("✕") }
            }
        )
    }
}
