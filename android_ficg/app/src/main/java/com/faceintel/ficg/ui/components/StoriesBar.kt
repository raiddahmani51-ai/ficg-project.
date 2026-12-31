package com.faceintel.ficg.ui.components

import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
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
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.model.GameInfo
import com.faceintel.ficg.model.StoryItem
import com.faceintel.ficg.model.StoryViewerItem
import com.faceintel.ficg.model.UserProfile
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun StoriesBar(
    language: String,
    user: UserProfile?,
    games: List<GameInfo>,
    api: FicgApiClient,
    onNavigateToAuth: () -> Unit
) {
    val s = getStrings(language)
    val extra = getExtraStrings(language)
    val context = LocalContext.current
    val coroutine = rememberCoroutineScope()

    var stories by remember { mutableStateOf<List<StoryItem>>(emptyList()) }
    var activeStory by remember { mutableStateOf<StoryItem?>(null) }
    var showCreateDialog by remember { mutableStateOf(false) }

    var storyType by remember { mutableStateOf("text") }
    var storyText by remember { mutableStateOf("") }
    var pollQuestion by remember { mutableStateOf("") }
    var pollOptA by remember { mutableStateOf("") }
    var pollOptB by remember { mutableStateOf("") }
    var storyPrivacy by remember { mutableStateOf("everyone") }
    var pickedMediaUri by remember { mutableStateOf<Uri?>(null) }
    var creating by remember { mutableStateOf(false) }

    var replyInput by remember { mutableStateOf("") }
    var viewers by remember { mutableStateOf<List<StoryViewerItem>>(emptyList()) }
    var showViewers by remember { mutableStateOf(false) }
    var storyNotice by remember { mutableStateOf("") }

    fun refreshStories() {
        coroutine.launch {
            runCatching { api.fetchStories() }.onSuccess { stories = it }
        }
    }

    LaunchedEffect(user?.id) {
        refreshStories()
    }

    val mediaPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        pickedMediaUri = uri
    }

    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(
            text = extra.storiesTitle,
            fontWeight = FontWeight.Bold,
            fontSize = 14.sp,
            color = MaterialTheme.colorScheme.onSurface
        )

        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            item {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .width(72.dp)
                        .clickable {
                            if (user == null) onNavigateToAuth()
                            else {
                                storyPrivacy = if (user.isMinor || user.accountType == "child") "friends" else "everyone"
                                showCreateDialog = true
                            }
                        }
                ) {
                    Box(
                        modifier = Modifier
                            .size(58.dp)
                            .clip(CircleShape)
                            .background(MaterialTheme.colorScheme.surfaceVariant)
                            .border(2.dp, Brush.linearGradient(listOf(FicgViolet, FicgPink)), CircleShape),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Default.Add, contentDescription = extra.addStoryBtn, tint = FicgPurpleGlow)
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = extra.addStoryBtn,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }

            items(stories, key = { it.id }) { st ->
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier
                        .width(72.dp)
                        .clickable {
                            activeStory = st
                            viewers = emptyList()
                            showViewers = false
                            coroutine.launch {
                                runCatching { api.markStoryViewed(st.id) }.onSuccess { cnt ->
                                    stories = stories.map { if (it.id == st.id) it.copy(viewsCount = cnt) else it }
                                }
                            }
                        }
                ) {
                    Box(
                        modifier = Modifier
                            .size(58.dp)
                            .clip(CircleShape)
                            .border(
                                width = 2.5.dp,
                                brush = Brush.linearGradient(
                                    if (st.isHighlight) listOf(FicgGold, FicgPink) else listOf(FicgViolet, FicgPurpleGlow, FicgPink)
                                ),
                                shape = CircleShape
                            )
                            .padding(3.dp)
                            .clip(CircleShape)
                            .background(FicgSurface),
                        contentAlignment = Alignment.Center
                    ) {
                        if (st.mediaUrl.isNotBlank() && st.type == "image") {
                            AsyncImage(
                                model = st.mediaUrl,
                                contentDescription = st.authorDisplayName,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.fillMaxSize()
                            )
                        } else {
                            Text(
                                text = st.authorDisplayName.take(1).uppercase(),
                                color = Color.White,
                                fontWeight = FontWeight.Bold,
                                fontSize = 18.sp
                            )
                        }
                    }
                    Spacer(Modifier.height(4.dp))
                    Text(
                        text = st.authorDisplayName,
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                }
            }
        }
    }

    // Active Story Viewer Dialog
    activeStory?.let { st ->
        AlertDialog(
            onDismissRequest = { activeStory = null },
            title = {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(st.authorDisplayName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        UserBadgesRow(
                            isVip = st.authorIsVip,
                            platforms = emptyList(),
                            isSpecialFollower = st.isSpecialFollower,
                            language = language
                        )
                    }
                    Text("${st.viewsCount} ${extra.storyViewsLabel}", fontSize = 11.sp, color = FicgMuted)
                }
            },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .heightIn(min = 160.dp, max = 260.dp)
                            .clip(RoundedCornerShape(16.dp))
                            .background(Brush.linearGradient(listOf(FicgViolet, FicgPurple, FicgPink)))
                            .padding(14.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        when {
                            st.type == "image" && st.mediaUrl.isNotBlank() -> {
                                AsyncImage(
                                    model = st.mediaUrl,
                                    contentDescription = st.textContent,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxSize().clip(RoundedCornerShape(12.dp))
                                )
                            }
                            st.type == "poll" -> {
                                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(
                                        text = st.pollQuestion.ifBlank { st.textContent },
                                        color = Color.White,
                                        fontWeight = FontWeight.Bold,
                                        fontSize = 14.sp
                                    )
                                    st.pollOptions.forEach { opt ->
                                        val isMyVote = st.myVoteIndex == opt.index
                                        Button(
                                            onClick = {
                                                if (user == null) {
                                                    activeStory = null
                                                    onNavigateToAuth()
                                                } else {
                                                    coroutine.launch {
                                                        runCatching { api.voteStoryPoll(st.id, opt.index) }
                                                            .onSuccess { updated ->
                                                                val next = st.copy(pollOptions = updated, myVoteIndex = opt.index)
                                                                activeStory = next
                                                                stories = stories.map { if (it.id == st.id) next else it }
                                                            }
                                                    }
                                                }
                                            },
                                            colors = ButtonDefaults.buttonColors(
                                                containerColor = if (isMyVote) FicgGold else Color.Black.copy(alpha = 0.35f)
                                            ),
                                            modifier = Modifier.fillMaxWidth()
                                        ) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween
                                            ) {
                                                Text(opt.label, color = if (isMyVote) Color.Black else Color.White)
                                                Text("${opt.votes}", color = if (isMyVote) Color.Black else Color.White)
                                            }
                                        }
                                    }
                                }
                            }
                            else -> {
                                Text(
                                    text = st.textContent,
                                    color = Color.White,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 16.sp
                                )
                            }
                        }
                    }

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        TextButton(onClick = {
                            if (user == null) {
                                activeStory = null
                                onNavigateToAuth()
                            } else {
                                coroutine.launch {
                                    runCatching { api.toggleStoryLike(st.id) }.onSuccess { (liked, count) ->
                                        val next = st.copy(likedByMe = liked, likesCount = count)
                                        activeStory = next
                                        stories = stories.map { if (it.id == st.id) next else it }
                                    }
                                }
                            }
                        }) {
                            Icon(
                                if (st.likedByMe) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                contentDescription = null,
                                tint = if (st.likedByMe) FicgPink else MaterialTheme.colorScheme.onSurface
                            )
                            Spacer(Modifier.width(4.dp))
                            Text("${st.likesCount}")
                        }

                        if (user?.id == st.authorId) {
                            Row {
                                TextButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.fetchStoryViewers(st.id) }.onSuccess {
                                            viewers = it
                                            showViewers = !showViewers
                                        }
                                    }
                                }) {
                                    Text("${st.viewsCount} 👁", fontSize = 12.sp)
                                }
                                TextButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.toggleStoryHighlight(st.id) }.onSuccess { hl ->
                                            val next = st.copy(isHighlight = hl)
                                            activeStory = next
                                            stories = stories.map { if (it.id == st.id) next else it }
                                        }
                                    }
                                }) {
                                    Text(if (st.isHighlight) "★" else "☆", color = FicgGold)
                                }
                                IconButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.deleteStory(st.id) }.onSuccess {
                                            activeStory = null
                                            refreshStories()
                                        }
                                    }
                                }) {
                                    Icon(Icons.Default.Delete, contentDescription = null, tint = FicgRose)
                                }
                            }
                        }
                    }

                    if (showViewers && viewers.isNotEmpty()) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            viewers.take(5).forEach { v ->
                                Text("• ${v.displayName} (@${v.username})", fontSize = 11.sp, color = FicgMuted)
                            }
                        }
                    }

                    if (user != null && user.id != st.authorId) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            OutlinedTextField(
                                value = replyInput,
                                onValueChange = { replyInput = it },
                                placeholder = { Text(extra.storyRepliesLabel, fontSize = 11.sp) },
                                singleLine = true,
                                modifier = Modifier.weight(1f)
                            )
                            Button(
                                enabled = replyInput.isNotBlank(),
                                onClick = {
                                    val msg = replyInput.trim()
                                    replyInput = ""
                                    coroutine.launch {
                                        runCatching { api.replyToStory(st.id, msg) }.onSuccess {
                                            storyNotice = s.statusSent
                                        }
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                            ) {
                                Text(s.send, fontSize = 11.sp)
                            }
                        }
                    }

                    if (storyNotice.isNotBlank()) {
                        Text(storyNotice, fontSize = 11.sp, color = FicgGreen)
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { activeStory = null }) { Text("✕") }
            }
        )
    }

    // Create Story Dialog
    if (showCreateDialog) {
        AlertDialog(
            onDismissRequest = { if (!creating) showCreateDialog = false },
            title = { Text(extra.addStoryBtn, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("text" to "Aa", "image" to s.addPhoto, "poll" to "Poll").forEach { (code, lbl) ->
                            FilterChip(
                                selected = storyType == code,
                                onClick = { storyType = code },
                                label = { Text(lbl, fontSize = 11.sp) }
                            )
                        }
                    }

                    if (storyType == "poll") {
                        OutlinedTextField(
                            value = pollQuestion,
                            onValueChange = { pollQuestion = it },
                            label = { Text("Question", fontSize = 11.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = pollOptA,
                            onValueChange = { pollOptA = it },
                            label = { Text("Option 1", fontSize = 11.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = pollOptB,
                            onValueChange = { pollOptB = it },
                            label = { Text("Option 2", fontSize = 11.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                    } else {
                        OutlinedTextField(
                            value = storyText,
                            onValueChange = { storyText = it },
                            label = { Text(s.postPlaceholder, fontSize = 11.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                    }

                    if (storyType == "image") {
                        OutlinedButton(
                            onClick = { mediaPicker.launch("image/*") },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(if (pickedMediaUri != null) "✓ Media Selected" else s.addPhoto)
                        }
                    }

                    if (user?.isMinor != true && user?.accountType != "child") {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            FilterChip(
                                selected = storyPrivacy == "everyone",
                                onClick = { storyPrivacy = "everyone" },
                                label = { Text(s.everyone, fontSize = 11.sp) }
                            )
                            FilterChip(
                                selected = storyPrivacy == "friends",
                                onClick = { storyPrivacy = "friends" },
                                label = { Text(if (language == "ar") "الأصدقاء المقربون" else "Close friends", fontSize = 11.sp) }
                            )
                        }
                        if (storyNotice.isNotBlank()) {
                            Text(storyNotice, color = FicgRose, fontSize = 11.sp)
                        }
                    }
                }
            },
            confirmButton = {
                Button(
                    enabled = !creating,
                    onClick = {
                        coroutine.launch {
                            creating = true
                            storyNotice = ""
                            try {
                                var mediaUrl = ""
                                if (storyType == "image" && pickedMediaUri != null) {
                                    val bytes = context.contentResolver.openInputStream(pickedMediaUri!!)?.use { it.readBytes() }
                                    val mime = context.contentResolver.getType(pickedMediaUri!!) ?: "image/jpeg"
                                    if (bytes != null && bytes.isNotEmpty()) {
                                        mediaUrl = api.uploadMediaBinary(mime, bytes) {}.url
                                    }
                                }
                                api.createStory(
                                    type = storyType,
                                    textContent = storyText.ifBlank { pollQuestion },
                                    mediaUrl = mediaUrl,
                                    gameId = games.firstOrNull()?.id ?: "gta6",
                                    pollQuestion = pollQuestion,
                                    pollOptions = if (storyType == "poll") listOf(pollOptA, pollOptB).filter { it.isNotBlank() } else emptyList(),
                                    privacy = storyPrivacy
                                )
                                showCreateDialog = false
                                storyText = ""
                                pollQuestion = ""
                                pollOptA = ""
                                pollOptB = ""
                                pickedMediaUri = null
                                refreshStories()
                            } catch (e: Exception) {
                                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                storyNotice = com.faceintel.ficg.i18n.translateErrorCode(code, language)
                            } finally {
                                creating = false
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = FicgPink)
                ) {
                    Text(s.publishPost)
                }
            },
            dismissButton = {
                TextButton(onClick = { showCreateDialog = false }) { Text("✕") }
            }
        )
    }
}
