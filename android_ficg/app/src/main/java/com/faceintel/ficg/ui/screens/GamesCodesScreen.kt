package com.faceintel.ficg.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.GameCode
import com.faceintel.ficg.model.GameInfo
import com.faceintel.ficg.model.GameSectionDetail
import com.faceintel.ficg.model.NewsArticle
import com.faceintel.ficg.model.SyncManifest
import com.faceintel.ficg.model.UserProfile
import com.faceintel.ficg.ui.components.UserBadgesRow
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun GamesCodesScreen(
    language: String,
    user: UserProfile?,
    games: List<GameInfo>,
    news: List<NewsArticle>,
    codes: List<GameCode>,
    savedKeys: Set<String>,
    manifest: SyncManifest?,
    initialGameFilter: String,
    api: FicgApiClient,
    onToggleSaveOffline: (String) -> Unit,
    onSyncNow: () -> Unit,
    onNavigateToAuth: () -> Unit,
    onGameFollowChanged: () -> Unit
) {
    val s = getStrings(language)
    val extra = getExtraStrings(language)
    val context = LocalContext.current
    val coroutine = rememberCoroutineScope()

    var topMode by remember { mutableStateOf("sections") } // "sections" or "offline"
    var directoryGames by remember(games) { mutableStateOf(games) }
    var selectedCategory by remember { mutableStateOf("all") }
    var directoryQuery by remember { mutableStateOf("") }
    var activeSectionId by remember(initialGameFilter) {
        mutableStateOf(if (initialGameFilter != "all") initialGameFilter else null)
    }

    var sectionDetail by remember { mutableStateOf<GameSectionDetail?>(null) }
    var sectionLoading by remember { mutableStateOf(false) }
    var sectionError by remember { mutableStateOf("") }
    var sectionTab by remember { mutableStateOf("news") } // news, discussions, videos, codes
    var sectionPostText by remember { mutableStateOf("") }
    var sectionPostBusy by remember { mutableStateOf(false) }

    // Offline Archive state
    var subTab by remember { mutableStateOf("news") }
    var selectedGame by remember(initialGameFilter) { mutableStateOf(initialGameFilter) }
    var searchQuery by remember { mutableStateOf("") }
    var onlySaved by remember { mutableStateOf(false) }
    var codePlatform by remember { mutableStateOf("ps5") }
    var copiedId by remember { mutableStateOf<String?>(null) }
    var readingArticle by remember { mutableStateOf<NewsArticle?>(null) }
    var translatedTitles by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var translatedSummaries by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var translatingNewsKeys by remember { mutableStateOf<Set<String>>(emptySet()) }
    var translateNewsErrors by remember { mutableStateOf<Map<String, String>>(emptyMap()) }

    fun loadDirectory() {
        coroutine.launch {
            runCatching { api.fetchGames("all", "") }.onSuccess {
                if (it.games.isNotEmpty()) directoryGames = it.games
            }
        }
    }

    fun loadSection(gameIdOrSlug: String) {
        coroutine.launch {
            sectionLoading = true
            sectionError = ""
            try {
                sectionDetail = api.fetchGameDetail(gameIdOrSlug)
            } catch (e: Exception) {
                val fallbackGame = directoryGames.find { it.id == gameIdOrSlug || it.slug == gameIdOrSlug }
                if (fallbackGame != null) {
                    sectionDetail = GameSectionDetail(
                        game = fallbackGame,
                        news = news.filter { it.gameId == fallbackGame.id },
                        codes = codes.filter { it.gameId == fallbackGame.id },
                        posts = emptyList(),
                        videos = emptyList()
                    )
                }
                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                sectionError = translateErrorCode(code, language)
            } finally {
                sectionLoading = false
            }
        }
    }

    LaunchedEffect(Unit) {
        loadDirectory()
    }

    LaunchedEffect(initialGameFilter) {
        if (initialGameFilter != "all") {
            topMode = "sections"
            activeSectionId = initialGameFilter
        }
    }

    LaunchedEffect(activeSectionId) {
        val target = activeSectionId
        if (target != null) {
            loadSection(target)
        } else {
            sectionDetail = null
        }
    }

    val categories = remember(directoryGames) {
        listOf("all") + directoryGames.map { it.category }.filter { it.isNotBlank() }.distinct()
    }

    val visibleDirectoryGames = remember(directoryGames, selectedCategory, directoryQuery) {
        val q = directoryQuery.trim().lowercase()
        directoryGames.filter { g ->
            (selectedCategory == "all" || g.category == selectedCategory) &&
                (q.isEmpty() || g.name.lowercase().contains(q) || g.genre.lowercase().contains(q) || g.category.lowercase().contains(q))
        }
    }

    val filteredNews = remember(news, selectedGame, searchQuery, onlySaved, savedKeys) {
        val q = searchQuery.trim().lowercase()
        news.filter { n ->
            (selectedGame == "all" || n.gameId == selectedGame) &&
                (!onlySaved || savedKeys.contains("news:${n.id}")) &&
                (q.isEmpty() || n.title.lowercase().contains(q) || n.summary.lowercase().contains(q))
        }
    }

    val filteredCodes = remember(codes, selectedGame, searchQuery, onlySaved, savedKeys) {
        val q = searchQuery.trim().lowercase()
        codes.filter { c ->
            (selectedGame == "all" || c.gameId == selectedGame) &&
                (!onlySaved || savedKeys.contains("code:${c.id}")) &&
                (q.isEmpty() || c.title.lowercase().contains(q) || c.effect.lowercase().contains(q) || c.pcCode.lowercase().contains(q))
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(10.dp))

        // Top Mode Switcher: Game Sections Hub vs Offline Archive
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            FilterChip(
                selected = topMode == "sections",
                onClick = { topMode = "sections" },
                label = { Text(s.gameSectionsTab, fontSize = 12.sp) },
                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
            )
            FilterChip(
                selected = topMode == "offline",
                onClick = { topMode = "offline" },
                label = { Text(s.offlineHubTab, fontSize = 12.sp) },
                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPurple, selectedLabelColor = Color.White)
            )
        }

        Spacer(Modifier.height(8.dp))

        if (topMode == "sections") {
            val currentId = activeSectionId
            if (currentId == null) {
                // Game Sections Directory
                OutlinedTextField(
                    value = directoryQuery,
                    onValueChange = { directoryQuery = it },
                    leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                    placeholder = { Text(s.searchGames, fontSize = 12.sp) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )

                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = 8.dp)) {
                    items(categories) { cat ->
                        FilterChip(
                            selected = selectedCategory == cat,
                            onClick = { selectedCategory = cat },
                            label = { Text(if (cat == "all") s.allGames else cat, fontSize = 11.sp) },
                            colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
                        )
                    }
                }

                LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                    items(visibleDirectoryGames, key = { it.id }) { g ->
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(16.dp))
                                .clickable { activeSectionId = g.id }
                        ) {
                            Column {
                                if (g.coverImage.isNotBlank()) {
                                    AsyncImage(
                                        model = g.coverImage,
                                        contentDescription = g.name,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxWidth().height(120.dp).clip(RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp))
                                    )
                                }
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text("${g.category} · ${g.developer}", fontSize = 10.sp, color = FicgPink, fontWeight = FontWeight.Bold)
                                            Text(g.name, fontWeight = FontWeight.ExtraBold, fontSize = 17.sp)
                                        }
                                        Button(
                                            onClick = {
                                                if (user == null) { onNavigateToAuth(); return@Button }
                                                coroutine.launch {
                                                    runCatching { api.toggleFollowGame(g.id) }.onSuccess { (following, count) ->
                                                        directoryGames = directoryGames.map {
                                                            if (it.id == g.id) it.copy(isFollowing = following, followersCount = count) else it
                                                        }
                                                        onGameFollowChanged()
                                                    }
                                                }
                                            },
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = if (g.isFollowing) FicgPurple else FicgPink
                                            ),
                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                                        ) {
                                            Text(if (g.isFollowing) s.following else s.follow, fontSize = 11.sp)
                                        }
                                    }

                                    if (g.description.isNotBlank()) {
                                        Text(g.description, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2, overflow = TextOverflow.Ellipsis)
                                    }

                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text("${g.followersCount} ${s.followersLabel} · ${g.genre}", fontSize = 11.sp, color = FicgGold)
                                        Text("${s.enterSection} →", fontSize = 11.sp, color = FicgPink, fontWeight = FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                // Dedicated Game Section Page
                val detail = sectionDetail
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    TextButton(onClick = { activeSectionId = null }) {
                        Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(s.backToGames, fontSize = 12.sp, color = FicgPink)
                    }
                    if (detail != null) {
                        Button(
                            onClick = {
                                if (user == null) { onNavigateToAuth(); return@Button }
                                coroutine.launch {
                                    runCatching { api.toggleFollowGame(detail.game.id) }.onSuccess { (following, count) ->
                                        sectionDetail = detail.copy(game = detail.game.copy(isFollowing = following, followersCount = count))
                                        onGameFollowChanged()
                                    }
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = if (detail.game.isFollowing) FicgPurple else FicgPink),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp)
                        ) {
                            Text("${if (detail.game.isFollowing) s.following else s.follow} (${detail.game.followersCount})", fontSize = 11.sp)
                        }
                    }
                }

                if (sectionLoading && detail == null) {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        CircularProgressIndicator(color = FicgPink)
                    }
                } else if (detail != null) {
                    LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                        item {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().border(1.dp, FicgPink.copy(alpha = 0.3f), RoundedCornerShape(16.dp))
                            ) {
                                Column {
                                    if (detail.game.coverImage.isNotBlank()) {
                                        AsyncImage(
                                            model = detail.game.coverImage,
                                            contentDescription = detail.game.name,
                                            contentScale = ContentScale.Crop,
                                            modifier = Modifier.fillMaxWidth().height(140.dp).clip(RoundedCornerShape(topStart = 16.dp, topEnd = 16.dp))
                                        )
                                    }
                                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text("${detail.game.category} · ${detail.game.developer}", fontSize = 11.sp, color = FicgPink, fontWeight = FontWeight.Bold)
                                        Text(detail.game.name, fontSize = 20.sp, fontWeight = FontWeight.ExtraBold)
                                        if (detail.game.description.isNotBlank()) {
                                            Text(detail.game.description, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                        if (detail.game.latestUpdateNote.isNotBlank()) {
                                            Surface(shape = RoundedCornerShape(8.dp), color = FicgPurple.copy(alpha = 0.14f), modifier = Modifier.fillMaxWidth()) {
                                                Text(
                                                    "${s.latestUpdateLabel}: ${detail.game.latestUpdateNote}",
                                                    color = FicgGold,
                                                    fontSize = 11.sp,
                                                    modifier = Modifier.padding(8.dp)
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        if (sectionError.isNotBlank()) {
                            item {
                                Surface(color = FicgRose.copy(alpha = 0.14f), shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                                    Row(
                                        modifier = Modifier.padding(10.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text(sectionError, color = FicgRose, fontSize = 11.sp, modifier = Modifier.weight(1f))
                                        TextButton(onClick = { loadSection(currentId) }) { Text(s.retryLabel, color = FicgPink, fontSize = 11.sp) }
                                    }
                                }
                            }
                        }

                        item {
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                item {
                                    FilterChip(
                                        selected = sectionTab == "news",
                                        onClick = { sectionTab = "news" },
                                        label = { Text("${s.newsTab} (${detail.news.size})", fontSize = 11.sp) }
                                    )
                                }
                                item {
                                    FilterChip(
                                        selected = sectionTab == "discussions",
                                        onClick = { sectionTab = "discussions" },
                                        label = { Text("${s.discussionsTab} (${detail.posts.size})", fontSize = 11.sp) }
                                    )
                                }
                                item {
                                    FilterChip(
                                        selected = sectionTab == "videos",
                                        onClick = { sectionTab = "videos" },
                                        label = { Text("${s.videosTab} (${detail.videos.size})", fontSize = 11.sp) }
                                    )
                                }
                                item {
                                    FilterChip(
                                        selected = sectionTab == "codes",
                                        onClick = { sectionTab = "codes" },
                                        label = { Text("${s.codesTab} (${detail.codes.size})", fontSize = 11.sp) }
                                    )
                                }
                            }
                        }

                        when (sectionTab) {
                            "news" -> {
                                items(detail.news, key = { it.id }) { article ->
                                    Surface(
                                        shape = RoundedCornerShape(14.dp),
                                        color = MaterialTheme.colorScheme.surface,
                                        modifier = Modifier.fillMaxWidth().clickable { readingArticle = article }
                                    ) {
                                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Text("${article.category} · ${article.publishedAt}", fontSize = 11.sp, color = FicgPink)
                                            Text(article.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                            Text(article.summary, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 3)
                                        }
                                    }
                                }
                            }
                            "discussions" -> {
                                item {
                                    Surface(
                                        shape = RoundedCornerShape(14.dp),
                                        color = MaterialTheme.colorScheme.surface,
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                            OutlinedTextField(
                                                value = sectionPostText,
                                                onValueChange = { sectionPostText = it },
                                                placeholder = { Text(if (user != null) s.postPlaceholder else s.guestPrompt, fontSize = 12.sp) },
                                                modifier = Modifier.fillMaxWidth()
                                            )
                                            Button(
                                                enabled = !sectionPostBusy && sectionPostText.trim().length >= 3,
                                                colors = ButtonDefaults.buttonColors(containerColor = FicgPink),
                                                onClick = {
                                                    if (user == null) { onNavigateToAuth(); return@Button }
                                                    coroutine.launch {
                                                        sectionPostBusy = true
                                                        runCatching { api.createPost(sectionPostText.trim(), detail.game.id) }
                                                            .onSuccess {
                                                                sectionPostText = ""
                                                                loadSection(detail.game.id)
                                                            }
                                                        sectionPostBusy = false
                                                    }
                                                }
                                            ) {
                                                Text(s.publishPost, fontSize = 12.sp)
                                            }
                                        }
                                    }
                                }
                                items(detail.posts, key = { it.id }) { post ->
                                    Surface(
                                        shape = RoundedCornerShape(14.dp),
                                        color = MaterialTheme.colorScheme.surface,
                                        modifier = Modifier.fillMaxWidth().border(
                                            1.dp,
                                            if (post.authorIsVip) FicgGold.copy(alpha = 0.5f) else Color.White.copy(alpha = 0.08f),
                                            RoundedCornerShape(14.dp)
                                        )
                                    ) {
                                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                                Box(
                                                    modifier = Modifier.size(32.dp).clip(CircleShape).background(parseHexColor(post.authorAvatarColor)),
                                                    contentAlignment = Alignment.Center
                                                ) {
                                                    Text(post.authorDisplayName.take(2).uppercase(), color = Color.White, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                                }
                                                Column {
                                                    Text(post.authorDisplayName, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                                    UserBadgesRow(isVip = post.authorIsVip, platforms = post.authorPlatforms, maxPlatforms = 2)
                                                }
                                            }
                                            Text(post.content, fontSize = 13.sp)
                                            Row(horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                                                Text("♥ ${post.likesCount}", color = FicgPink, fontSize = 12.sp, modifier = Modifier.clickable {
                                                    if (user == null) onNavigateToAuth() else coroutine.launch {
                                                        runCatching { api.toggleLikePost(post.id) }
                                                        loadSection(detail.game.id)
                                                    }
                                                })
                                                Text("💬 ${post.commentsCount}", color = FicgPurple, fontSize = 12.sp)
                                            }
                                        }
                                    }
                                }
                            }
                            "videos" -> {
                                items(detail.videos, key = { it.id }) { vid ->
                                    Surface(
                                        shape = RoundedCornerShape(14.dp),
                                        color = MaterialTheme.colorScheme.surface,
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                            Text(vid.authorDisplayName, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = FicgPink)
                                            UserBadgesRow(isVip = vid.authorIsVip, platforms = vid.authorPlatforms, maxPlatforms = 2)
                                            Text(vid.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                            if (vid.caption.isNotBlank()) {
                                                Text(vid.caption, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                            Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                                                Text("♥ ${vid.likesCount} · 💬 ${vid.commentsCount}", fontSize = 11.sp, color = FicgMuted)
                                                TextButton(onClick = {
                                                    val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                                        putExtra(Intent.EXTRA_TEXT, "${vid.title} - ${vid.videoUrl}")
                                                        type = "text/plain"
                                                    }
                                                    context.startActivity(Intent.createChooser(sendIntent, s.share))
                                                }) {
                                                    Text(s.share, fontSize = 11.sp, color = FicgPink)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                            "codes" -> {
                                items(detail.codes, key = { it.id }) { code ->
                                    val displayValue = code.pcCode.ifBlank { code.ps5.joinToString(" ") }
                                    Surface(
                                        shape = RoundedCornerShape(14.dp),
                                        color = MaterialTheme.colorScheme.surface,
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Text(code.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                            Text(code.effect, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            Text(displayValue, fontFamily = FontFamily.Monospace, color = FicgPink, fontSize = 13.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else {
            // Preserved Offline News & Cheat Codes Archive
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(manifest?.releaseLabel ?: "FICG Offline Bundle", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = FicgPink)
                    Text("${s.savedOffline}: ${savedKeys.size}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = onlySaved,
                        onClick = { onlySaved = !onlySaved },
                        label = { Text(s.savedOffline, fontSize = 11.sp) }
                    )
                    OutlinedButton(
                        onClick = onSyncNow,
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                    ) {
                        Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(s.syncNow, fontSize = 11.sp)
                    }
                }
            }

            Spacer(Modifier.height(8.dp))

            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                placeholder = { Text(s.searchOffline, fontSize = 13.sp) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth()
            )

            Spacer(Modifier.height(8.dp))

            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = subTab == "news",
                    onClick = { subTab = "news" },
                    label = { Text("${s.newsTab} (${filteredNews.size})", fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
                )
                FilterChip(
                    selected = subTab == "codes",
                    onClick = { subTab = "codes" },
                    label = { Text("${s.codesTab} (${filteredCodes.size})", fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
                )
                FilterChip(
                    selected = selectedGame == "gta6",
                    onClick = { selectedGame = if (selectedGame == "gta6") "all" else "gta6" },
                    label = { Text(s.gta6Only, fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPurple, selectedLabelColor = Color.White)
                )
            }

            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = 6.dp)) {
                item {
                    FilterChip(
                        selected = selectedGame == "all",
                        onClick = { selectedGame = "all" },
                        label = { Text(s.allGames, fontSize = 11.sp) }
                    )
                }
                items(games, key = { it.id }) { g ->
                    FilterChip(
                        selected = selectedGame == g.id,
                        onClick = { selectedGame = g.id },
                        label = { Text(g.name, fontSize = 11.sp) }
                    )
                }
            }

            if (subTab == "news") {
                LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                    items(filteredNews, key = { it.id }) { article ->
                        val isSaved = savedKeys.contains("news:${article.id}")
                        val nKey = "${article.id}:$language"
                        val translatedTitle = translatedTitles[nKey]
                        val translatedSummary = translatedSummaries[nKey]
                        val isTranslating = translatingNewsKeys.contains(nKey)
                        val translateErr = translateNewsErrors[nKey]
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(14.dp))
                                .clickable { readingArticle = article }
                        ) {
                            Column {
                                if (article.imageUrl.isNotBlank()) {
                                    AsyncImage(
                                        model = article.imageUrl,
                                        contentDescription = article.title,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.fillMaxWidth().height(150.dp).clip(RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp))
                                    )
                                }
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text("${article.gameId.uppercase()} · ${article.category} · ${article.publishedAt}", fontSize = 11.sp, color = FicgPink)
                                    Text(translatedTitle ?: article.title, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                    Text(translatedSummary ?: article.summary, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 3)
                                    if (!translateErr.isNullOrBlank()) {
                                        Text(translateErr, fontSize = 11.sp, color = FicgRose)
                                    }
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween
                                    ) {
                                        TextButton(
                                            enabled = !isTranslating,
                                            onClick = {
                                                if (translatedTitle != null) {
                                                    translatedTitles = translatedTitles - nKey
                                                    translatedSummaries = translatedSummaries - nKey
                                                    translateNewsErrors = translateNewsErrors - nKey
                                                } else {
                                                    coroutine.launch {
                                                        translatingNewsKeys = translatingNewsKeys + nKey
                                                        translateNewsErrors = translateNewsErrors - nKey
                                                        try {
                                                            val trTitle = api.translateText(article.title, language)
                                                            val trSummary = api.translateText(article.summary, language)
                                                            translatedTitles = translatedTitles + (nKey to trTitle)
                                                            translatedSummaries = translatedSummaries + (nKey to trSummary)
                                                        } catch (e: Exception) {
                                                            val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                                            translateNewsErrors = translateNewsErrors + (nKey to translateErrorCode(code, language))
                                                        } finally {
                                                            translatingNewsKeys = translatingNewsKeys - nKey
                                                        }
                                                    }
                                                }
                                            }
                                        ) {
                                            Icon(Icons.Default.Info, contentDescription = null, modifier = Modifier.size(16.dp))
                                            Spacer(Modifier.width(4.dp))
                                            Text(
                                                if (isTranslating) extra.translatingLabel
                                                else if (translatedTitle != null) s.showOriginal
                                                else s.translate,
                                                fontSize = 12.sp
                                            )
                                        }
                                        IconButton(onClick = { onToggleSaveOffline("news:${article.id}") }) {
                                            Icon(
                                                if (isSaved) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                                contentDescription = s.savedOffline,
                                                tint = if (isSaved) FicgPink else MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(bottom = 8.dp)) {
                    listOf("ps5" to "PS5", "xbox" to "Xbox", "pc" to "PC", "mobile" to "Mobile").forEach { (id, label) ->
                        FilterChip(
                            selected = codePlatform == id,
                            onClick = { codePlatform = id },
                            label = { Text(label, fontSize = 11.sp) },
                            colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPurple, selectedLabelColor = Color.White)
                        )
                    }
                }

                LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                    items(filteredCodes, key = { it.id }) { code ->
                        val isSaved = savedKeys.contains("code:${code.id}")
                        val displayValue = when (codePlatform) {
                            "ps5" -> code.ps5.joinToString("  ")
                            "xbox" -> code.xbox.joinToString("  ")
                            "pc" -> code.pcCode
                            else -> code.mobileCode
                        }
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier
                                .fillMaxWidth()
                                .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(14.dp))
                        ) {
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("${code.gameId.uppercase()} · ${code.status}", fontSize = 11.sp, color = FicgGold)
                                        Text(code.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    }
                                    Row {
                                        IconButton(onClick = { onToggleSaveOffline("code:${code.id}") }) {
                                            Icon(
                                                if (isSaved) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                                contentDescription = null,
                                                tint = if (isSaved) FicgPink else MaterialTheme.colorScheme.onSurfaceVariant
                                            )
                                        }
                                        TextButton(onClick = {
                                            val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                            cm.setPrimaryClip(ClipData.newPlainText(code.title, displayValue))
                                            copiedId = code.id
                                        }) {
                                            Text(if (copiedId == code.id) s.copied else s.copy, color = FicgPink, fontSize = 12.sp)
                                        }
                                    }
                                }
                                Text(code.effect, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Surface(
                                    shape = RoundedCornerShape(10.dp),
                                    color = FicgBlack,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Text(
                                        text = displayValue,
                                        fontFamily = FontFamily.Monospace,
                                        fontWeight = FontWeight.Bold,
                                        color = FicgPink,
                                        fontSize = 13.sp,
                                        modifier = Modifier.padding(10.dp)
                                    )
                                }
                                code.note?.let {
                                    Text(it, fontSize = 11.sp, color = FicgMuted)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    readingArticle?.let { article ->
        AlertDialog(
            onDismissRequest = { readingArticle = null },
            title = { Text(article.title, fontWeight = FontWeight.Bold, fontSize = 16.sp) },
            text = {
                LazyColumn(modifier = Modifier.heightIn(max = 360.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        Text("${article.source} · ${article.publishedAt}", fontSize = 11.sp, color = FicgPink)
                        Spacer(Modifier.height(6.dp))
                        Text(article.summary, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                    }
                    items(article.fullContent) { paragraph ->
                        Text(paragraph, fontSize = 13.sp, lineHeight = 20.sp)
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { readingArticle = null }) { Text("✕") }
            }
        )
    }
}
