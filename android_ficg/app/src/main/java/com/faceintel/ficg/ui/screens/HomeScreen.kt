package com.faceintel.ficg.ui.screens

import android.content.Intent
import android.net.Uri
import android.util.Base64
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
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
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.*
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
    api: FicgApiClient,
    onRefreshFeed: () -> Unit,
    onSelectGame: (String) -> Unit,
    onNavigateToAuth: () -> Unit
) {
    val s = getStrings(language)
    val context = LocalContext.current
    val coroutine = rememberCoroutineScope()

    var selectedGameFilter by remember { mutableStateOf("all") }
    var postText by remember { mutableStateOf("") }
    var postGameId by remember { mutableStateOf("gta6") }
    var selectedImageUri by remember { mutableStateOf<Uri?>(null) }
    var publishing by remember { mutableStateOf(false) }
    var feedbackMsg by remember { mutableStateOf("") }

    var translatedMap by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var activeCommentsPost by remember { mutableStateOf<CommunityPost?>(null) }
    var commentsList by remember { mutableStateOf<List<PostComment>>(emptyList()) }
    var newCommentText by remember { mutableStateOf("") }
    var replyTargetId by remember { mutableStateOf<String?>(null) }

    val photoPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        selectedImageUri = uri
    }

    val visiblePosts = remember(posts, selectedGameFilter) {
        if (selectedGameFilter == "all") posts else posts.filter { it.gameId == selectedGameFilter }
    }

    fun countryDisplay(code: String, fallback: String): String {
        val c = countries.find { it.code == code } ?: return fallback
        return if (language == "ar") c.nameAr else c.nameEn
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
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

        // Popular Games Horizontal Strip
        item {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = s.popularGames,
                    fontWeight = FontWeight.Bold,
                    fontSize = 16.sp
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    items(games) { game ->
                        Surface(
                            modifier = Modifier
                                .width(136.dp)
                                .clickable { onSelectGame(game.id) },
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            tonalElevation = 2.dp
                        ) {
                            Column(modifier = Modifier.padding(10.dp)) {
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
                                    Spacer(Modifier.height(6.dp))
                                }
                                Text(game.name, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Text(game.genre, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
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
                    items(games) { g ->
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
                                                val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                                                uploadedUrl = api.uploadMedia(mime, b64)
                                            }
                                        }
                                        api.createPost(postText.trim(), postGameId, uploadedUrl)
                                        postText = ""
                                        selectedImageUri = null
                                        onRefreshFeed()
                                    } catch (e: Exception) {
                                        feedbackMsg = translateErrorCode(e.message ?: "", language)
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
            val translated = translatedMap[post.id]
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            Box(
                                modifier = Modifier
                                    .size(38.dp)
                                    .clip(CircleShape)
                                    .background(parseHexColor(post.authorAvatarColor)),
                                contentAlignment = Alignment.Center
                            ) {
                                Text(
                                    post.authorDisplayName.take(2).uppercase(),
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 12.sp
                                )
                            }
                            Column {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(post.authorDisplayName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    if (post.authorIsVip) {
                                        Text(" · VIP", color = FicgGold, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                                    }
                                }
                                Text(
                                    "${post.gameName} · ${countryDisplay(post.countryCode, post.countryName)}${if (post.regionState.isNotBlank()) " (${post.regionState})" else ""}",
                                    fontSize = 11.sp,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }

                        Row {
                            IconButton(onClick = {
                                if (translated != null) {
                                    translatedMap = translatedMap - post.id
                                } else {
                                    coroutine.launch {
                                        val res = runCatching { api.translateText(post.content, language) }.getOrNull()
                                        if (res != null) {
                                            translatedMap = translatedMap + (post.id to res)
                                        }
                                    }
                                }
                            }) {
                                Icon(Icons.Default.Info, contentDescription = s.translate, tint = FicgPink, modifier = Modifier.size(18.dp))
                            }
                            if (user != null && user.id != post.authorId) {
                                IconButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.reportContent("post", post.id, "Reported from Android") }
                                    }
                                }) {
                                    Icon(Icons.Default.Warning, contentDescription = s.report, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
                                }
                            }
                        }
                    }

                    Text(
                        text = translated ?: post.content,
                        fontSize = 14.sp,
                        lineHeight = 20.sp
                    )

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
                            Icon(Icons.Default.FavoriteBorder, contentDescription = null, tint = FicgPink, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("${post.likesCount} ${s.like}", fontSize = 12.sp)
                        }

                        TextButton(onClick = {
                            activeCommentsPost = post
                            coroutine.launch {
                                commentsList = runCatching { api.fetchComments(post.id) }.getOrDefault(emptyList())
                            }
                        }) {
                            Icon(Icons.Default.Email, contentDescription = null, tint = FicgPurple, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("${post.commentsCount} ${s.comment}", fontSize = 12.sp)
                        }

                        TextButton(onClick = {
                            val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                putExtra(Intent.EXTRA_TEXT, "${post.authorDisplayName} (${post.gameName}): ${post.content}")
                                type = "text/plain"
                            }
                            context.startActivity(Intent.createChooser(sendIntent, s.share))
                        }) {
                            Icon(Icons.Default.Share, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(s.share, fontSize = 12.sp)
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
                        items(suggestions) { player ->
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.width(170.dp)
                            ) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(player.displayName, fontWeight = FontWeight.Bold, fontSize = 13.sp, maxLines = 1)
                                    Text(countryDisplay(player.countryCode, player.countryName), fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    Text(player.platforms.joinToString(" · "), fontSize = 10.sp, color = FicgPurple, maxLines = 1)
                                    Button(
                                        onClick = {
                                            if (user == null) { onNavigateToAuth(); return@Button }
                                            coroutine.launch { runCatching { api.sendFriendRequest(player.id) } }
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
                        items(communities) { c ->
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
                Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.heightIn(max = 320.dp)) {
                    LazyColumn(modifier = Modifier.weight(1f, fill = false), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(commentsList) { c ->
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth().padding(start = if (c.parentId != null) 16.dp else 0.dp)
                            ) {
                                Column(modifier = Modifier.padding(8.dp)) {
                                    Text(c.authorDisplayName, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = FicgPink)
                                    Text(c.content, fontSize = 13.sp)
                                    Text(
                                        text = "↩",
                                        color = FicgPurple,
                                        fontSize = 12.sp,
                                        modifier = Modifier.clickable { replyTargetId = c.id }
                                    )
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
