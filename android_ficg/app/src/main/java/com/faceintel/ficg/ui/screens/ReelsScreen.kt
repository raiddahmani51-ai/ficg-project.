package com.faceintel.ficg.ui.screens

import android.content.Intent
import android.net.Uri
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.KeyboardArrowRight
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.AspectRatioFrameLayout
import androidx.media3.ui.PlayerView
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.GameInfo
import com.faceintel.ficg.model.ShortVideo
import com.faceintel.ficg.model.SoundTrackItem
import com.faceintel.ficg.model.UserProfile
import com.faceintel.ficg.model.VideoComment
import com.faceintel.ficg.ui.components.UserBadgesRow
import com.faceintel.ficg.ui.components.VideoEditorCameraDialog
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

private const val MAX_VIDEO_BYTES = 25L * 1024L * 1024L

private fun formatCompactCount(count: Int): String {
    return when {
        count >= 1_000_000 -> String.format("%.1fM", count / 1_000_000.0).replace(".0M", "M")
        count >= 1_000 -> String.format("%.1fK", count / 1_000.0).replace(".0K", "K")
        else -> count.toString()
    }
}

@Composable
fun ReelsScreen(
    language: String,
    user: UserProfile?,
    games: List<GameInfo>,
    videos: List<ShortVideo>,
    isLoading: Boolean = false,
    videosError: String = "",
    api: FicgApiClient,
    onRefreshVideos: (Boolean) -> Unit,
    onNavigateToAuth: () -> Unit,
    openUploadSignal: Int = 0,
    onOpenGameHub: (String) -> Unit = {}
) {
    val s = getStrings(language)
    val extra = getExtraStrings(language)
    val context = LocalContext.current
    val coroutine = rememberCoroutineScope()

    var trendingOnly by remember { mutableStateOf(false) }
    var activeSoundFilterId by remember { mutableStateOf<String?>(null) }
    var sounds by remember { mutableStateOf<List<SoundTrackItem>>(emptyList()) }

    var showUploadDialog by remember { mutableStateOf(false) }
    var showVideoEditorDialog by remember { mutableStateOf(false) }
    var uploadTitle by remember { mutableStateOf("") }
    var uploadCaption by remember { mutableStateOf("") }
    var uploadGameId by remember { mutableStateOf("gta6") }
    var uploadCategory by remember { mutableStateOf("Gameplay") }
    var uploadSoundId by remember { mutableStateOf<String?>(null) }
    var uploadIsSpoiler by remember { mutableStateOf(false) }
    var selectedVideoUri by remember { mutableStateOf<Uri?>(null) }
    var selectedVideoSizeBytes by remember { mutableStateOf(0L) }
    var uploading by remember { mutableStateOf(false) }
    var uploadProgress by remember { mutableStateOf(0) }
    var uploadError by remember { mutableStateOf("") }
    var actionNotice by remember { mutableStateOf("") }

    val followedGames = remember { mutableStateMapOf<String, Boolean>() }
    val sentFriendIds = remember { mutableStateMapOf<String, Boolean>() }
    val savedVideosMap = remember { mutableStateMapOf<String, Boolean>() }
    val revealedSpoilers = remember { mutableStateMapOf<String, Boolean>() }

    LaunchedEffect(Unit) {
        runCatching { api.fetchSounds() }.onSuccess { sounds = it }
    }

    LaunchedEffect(games) {
        games.forEach { g ->
            if (g.isFollowing && !followedGames.containsKey(g.id)) {
                followedGames[g.id] = true
            }
        }
    }

    LaunchedEffect(openUploadSignal) {
        if (openUploadSignal > 0) {
            if (user == null) {
                onNavigateToAuth()
            } else {
                uploadError = ""
                uploadProgress = 0
                showUploadDialog = true
            }
        }
    }

    var activeCommentsVideo by remember { mutableStateOf<ShortVideo?>(null) }
    var commentsList by remember { mutableStateOf<List<VideoComment>>(emptyList()) }
    var commentsLoading by remember { mutableStateOf(false) }
    var newCommentText by remember { mutableStateOf("") }
    var translatedVideoComments by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var translatingVideoCommentKeys by remember { mutableStateOf<Set<String>>(emptySet()) }
    var translateVideoCommentErrors by remember { mutableStateOf<Map<String, String>>(emptyMap()) }

    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        selectedVideoUri = uri
        uploadError = ""
        selectedVideoSizeBytes = if (uri != null) {
            context.contentResolver.openAssetFileDescriptor(uri, "r")?.use { it.length } ?: 0L
        } else 0L
        if (selectedVideoSizeBytes > MAX_VIDEO_BYTES) {
            uploadError = s.errVideoTooLarge
        }
    }

    val filteredVideos = remember(videos, activeSoundFilterId) {
        if (activeSoundFilterId == null) videos else videos.filter { it.soundId == activeSoundFilterId }
    }

    val pagerState = rememberPagerState(pageCount = { filteredVideos.size.coerceAtLeast(1) })

    Column(
        modifier = Modifier
            .fillMaxSize()
            .background(MaterialTheme.colorScheme.background)
            .padding(horizontal = 10.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp)
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                FilterChip(
                    selected = !trendingOnly && activeSoundFilterId == null,
                    onClick = {
                        trendingOnly = false
                        activeSoundFilterId = null
                        onRefreshVideos(false)
                    },
                    label = { Text(s.allVideos, fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = FicgPurple,
                        selectedLabelColor = Color.White
                    )
                )
                FilterChip(
                    selected = trendingOnly,
                    onClick = {
                        trendingOnly = true
                        onRefreshVideos(true)
                    },
                    label = { Text(s.trending, fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
                    colors = FilterChipDefaults.filterChipColors(
                        selectedContainerColor = FicgPink,
                        selectedLabelColor = Color.White
                    )
                )
                if (activeSoundFilterId != null) {
                    FilterChip(
                        selected = true,
                        onClick = { activeSoundFilterId = null },
                        label = { Text("♫ ✕", fontSize = 11.sp) }
                    )
                }
            }

            Button(
                onClick = {
                    if (user == null) onNavigateToAuth() else {
                        uploadError = ""
                        uploadProgress = 0
                        showUploadDialog = true
                    }
                },
                shape = RoundedCornerShape(50),
                colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 4.dp),
                modifier = Modifier.height(34.dp)
            ) {
                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(4.dp))
                Text(s.uploadVideo, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }
        }

        if (actionNotice.isNotBlank()) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = FicgPurple.copy(alpha = 0.88f),
                modifier = Modifier.fillMaxWidth().clickable { actionNotice = "" }
            ) {
                Text(
                    text = actionNotice,
                    color = Color.White,
                    fontSize = 12.sp,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp)
                )
            }
        }

        Box(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth()
                .clip(RoundedCornerShape(24.dp))
                .background(Color(0xFF0B0816))
                .border(1.2.dp, FicgPurpleGlow.copy(alpha = 0.38f), RoundedCornerShape(24.dp))
        ) {
            when {
                isLoading && filteredVideos.isEmpty() -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(8.dp)
                        ) {
                            CircularProgressIndicator(color = FicgPurpleGlow)
                            Text(s.loadingLabel, color = FicgMuted, fontSize = 12.sp)
                        }
                    }
                }

                videosError.isNotBlank() && filteredVideos.isEmpty() -> {
                    Box(
                        modifier = Modifier.fillMaxSize().padding(24.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Column(
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp)
                        ) {
                            Text(videosError, color = FicgRose, fontSize = 13.sp)
                            Button(
                                onClick = { onRefreshVideos(trendingOnly) },
                                colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                            ) {
                                Text(s.retryLabel)
                            }
                        }
                    }
                }

                filteredVideos.isEmpty() -> {
                    Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                        Text(s.navReelsFull, color = FicgMuted)
                    }
                }

                else -> {
                    VerticalPager(
                        state = pagerState,
                        modifier = Modifier.fillMaxSize()
                    ) { page ->
                        val video = filteredVideos[page]
                        val isCurrentPage = pagerState.currentPage == page
                        val isFollowed = followedGames[video.gameId] ?: false
                        val friendSent = sentFriendIds[video.authorId] ?: false
                        val isSaved = savedVideosMap[video.id] ?: video.savedByMe
                        val spoilerHidden = video.isSpoiler && revealedSpoilers[video.id] != true

                        LaunchedEffect(isCurrentPage, video.id) {
                            if (isCurrentPage) {
                                runCatching { api.trackVideoView(video.id) }
                            }
                        }

                        ReelPageItem(
                            language = language,
                            video = video,
                            pageIndex = page,
                            totalCount = filteredVideos.size,
                            isActive = isCurrentPage,
                            isAuthor = user?.id == video.authorId,
                            canModerate = user != null && user.id != video.authorId,
                            isGameFollowed = isFollowed,
                            isSaved = isSaved,
                            spoilerHidden = spoilerHidden,
                            friendRequestSent = friendSent,
                            followLabel = s.follow,
                            followingLabel = s.following,
                            originalSoundLabel = s.originalSoundLabel,
                            likeLabel = s.like,
                            commentLabel = s.comment,
                            shareLabel = s.share,
                            reportLabel = s.report,
                            blockLabel = s.block,
                            onRevealSpoiler = { revealedSpoilers[video.id] = true },
                            onOpenGameHub = { onOpenGameHub(video.gameId) },
                            onToggleFollowGame = {
                                if (user == null) {
                                    onNavigateToAuth()
                                    return@ReelPageItem
                                }
                                coroutine.launch {
                                    runCatching { api.toggleFollowGame(video.gameId) }
                                        .onSuccess { (following, _) ->
                                            followedGames[video.gameId] = following
                                        }
                                }
                            },
                            onQuickAddFriend = {
                                if (user == null) {
                                    onNavigateToAuth()
                                    return@ReelPageItem
                                }
                                if (video.authorId != user.id) {
                                    coroutine.launch {
                                        runCatching { api.sendFriendRequest(video.authorId) }
                                            .onSuccess {
                                                sentFriendIds[video.authorId] = true
                                                actionNotice = s.requestSentLabel
                                            }
                                            .onFailure { err ->
                                                val code = if (err is ApiException) err.errorCode else (err.message ?: "")
                                                actionNotice = translateErrorCode(code, language)
                                            }
                                    }
                                }
                            },
                            onLike = {
                                if (user == null) {
                                    onNavigateToAuth()
                                    return@ReelPageItem
                                }
                                coroutine.launch {
                                    runCatching { api.toggleLikeVideo(video.id) }
                                    onRefreshVideos(trendingOnly)
                                }
                            },
                            onOpenComments = {
                                activeCommentsVideo = video
                                commentsLoading = true
                                coroutine.launch {
                                    commentsList = runCatching { api.fetchVideoComments(video.id) }.getOrDefault(emptyList())
                                    commentsLoading = false
                                }
                            },
                            onSave = {
                                if (user == null) {
                                    onNavigateToAuth()
                                    return@ReelPageItem
                                }
                                coroutine.launch {
                                    runCatching { api.toggleSaveVideo(video.id) }.onSuccess { saved ->
                                        savedVideosMap[video.id] = saved
                                        actionNotice = if (saved) extra.savedBtn else extra.saveBtn
                                    }
                                }
                            },
                            onRepost = {
                                if (user == null) {
                                    onNavigateToAuth()
                                    return@ReelPageItem
                                }
                                coroutine.launch {
                                    runCatching { api.repostContent("video", video.id) }
                                        .onSuccess {
                                            actionNotice = extra.repostBtn
                                            onRefreshVideos(trendingOnly)
                                        }
                                        .onFailure { err ->
                                            val code = if (err is ApiException) err.errorCode else (err.message ?: "")
                                            actionNotice = translateErrorCode(code, language)
                                        }
                                }
                            },
                            onUseSound = {
                                if (!video.soundId.isNullOrBlank()) {
                                    uploadSoundId = video.soundId
                                    activeSoundFilterId = video.soundId
                                }
                            },
                            onPin = {
                                coroutine.launch {
                                    runCatching { api.togglePinVideo(video.id) }.onSuccess { onRefreshVideos(trendingOnly) }
                                }
                            },
                            onDelete = {
                                coroutine.launch {
                                    runCatching { api.deleteVideo(video.id) }.onSuccess { onRefreshVideos(trendingOnly) }
                                }
                            },
                            onShare = {
                                val sendIntent = Intent(Intent.ACTION_SEND).apply {
                                    putExtra(Intent.EXTRA_TEXT, "${video.title} - ${video.videoUrl}")
                                    type = "text/plain"
                                }
                                context.startActivity(Intent.createChooser(sendIntent, s.share))
                            },
                            onReport = {
                                coroutine.launch {
                                    runCatching { api.reportContent("video", video.id, "Reported from Android Reels") }
                                        .onSuccess { actionNotice = s.reportedToast }
                                }
                            },
                            onBlock = {
                                coroutine.launch {
                                    runCatching { api.blockUser(video.authorId) }
                                        .onSuccess { onRefreshVideos(trendingOnly) }
                                }
                            }
                        )
                    }
                }
            }
        }
    }

    if (showUploadDialog) {
        AlertDialog(
            onDismissRequest = { if (!uploading) showUploadDialog = false },
            title = { Text(s.uploadVideo, fontWeight = FontWeight.Bold) },
            text = {
                Column(
                    modifier = Modifier.heightIn(max = 460.dp).verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    OutlinedTextField(
                        value = uploadTitle,
                        onValueChange = { uploadTitle = it },
                        label = { Text(s.videoTitleLabel, fontSize = 12.sp) },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
                    OutlinedTextField(
                        value = uploadCaption,
                        onValueChange = { uploadCaption = it },
                        label = { Text(s.videoCaptionLabel, fontSize = 12.sp) },
                        maxLines = 2,
                        modifier = Modifier.fillMaxWidth()
                    )
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(games, key = { it.id }) { g ->
                            FilterChip(
                                selected = uploadGameId == g.id,
                                onClick = { uploadGameId = g.id },
                                label = { Text(g.name, fontSize = 11.sp) }
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf("Gameplay", "Guide", "Highlight").forEach { cat ->
                            FilterChip(
                                selected = uploadCategory == cat,
                                onClick = { uploadCategory = cat },
                                label = { Text(cat, fontSize = 10.sp) }
                            )
                        }
                    }

                    if (sounds.isNotEmpty()) {
                        Text(extra.soundsLibraryTitle, fontSize = 11.sp, fontWeight = FontWeight.Bold, color = FicgPurpleGlow)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            items(sounds, key = { it.id }) { snd ->
                                FilterChip(
                                    selected = uploadSoundId == snd.id,
                                    onClick = { uploadSoundId = if (uploadSoundId == snd.id) null else snd.id },
                                    label = { Text("♫ ${snd.title}", fontSize = 10.sp) }
                                )
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            enabled = !uploading,
                            onClick = { videoPicker.launch("video/*") },
                            colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text(selectedVideoUri?.lastPathSegment ?: s.uploadVideo, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                        OutlinedButton(
                            enabled = !uploading,
                            onClick = { showVideoEditorDialog = true },
                            modifier = Modifier.weight(1f)
                        ) {
                            Icon(Icons.Default.Tune, contentDescription = null, modifier = Modifier.size(16.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(extra.cameraRecordBtn, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }

                    FilterChip(
                        selected = uploadIsSpoiler,
                        onClick = { uploadIsSpoiler = !uploadIsSpoiler },
                        label = { Text(extra.markSpoilerOption, fontSize = 11.sp) }
                    )

                    if (selectedVideoSizeBytes > 0) {
                        val mb = String.format("%.2f MB", selectedVideoSizeBytes / (1024.0 * 1024.0))
                        Text(
                            text = "$mb · ${s.uploadSizeHint}",
                            color = if (selectedVideoSizeBytes > MAX_VIDEO_BYTES) FicgRose else FicgGreen,
                            fontSize = 11.sp
                        )
                    } else {
                        Text(s.uploadSizeHint, color = FicgMuted, fontSize = 11.sp)
                    }

                    if (uploading) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text(
                                "${s.uploadProgressLabel} $uploadProgress%",
                                color = FicgPink,
                                fontSize = 12.sp,
                                fontWeight = FontWeight.Bold
                            )
                            LinearProgressIndicator(
                                progress = { uploadProgress / 100f },
                                modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)),
                                color = FicgPink
                            )
                        }
                    }

                    if (uploadError.isNotBlank()) {
                        Text(uploadError, color = FicgRose, fontSize = 12.sp)
                    }
                }
            },
            confirmButton = {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    TextButton(
                        enabled = !uploading && uploadTitle.trim().length >= 3,
                        onClick = {
                            coroutine.launch {
                                uploadError = ""
                                try {
                                    api.saveDraft("video", uploadTitle.trim(), uploadCaption.trim(), uploadGameId)
                                    showUploadDialog = false
                                    actionNotice = extra.saveDraftBtn
                                } catch (e: Exception) {
                                    val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                    uploadError = translateErrorCode(code, language)
                                }
                            }
                        }
                    ) {
                        Text(extra.saveDraftBtn, fontSize = 11.sp)
                    }

                    Button(
                        enabled = !uploading &&
                            uploadTitle.trim().length >= 3 &&
                            selectedVideoUri != null &&
                            selectedVideoSizeBytes <= MAX_VIDEO_BYTES,
                        colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                        onClick = {
                            val uri = selectedVideoUri ?: return@Button
                            coroutine.launch {
                                uploading = true
                                uploadError = ""
                                uploadProgress = 2
                                try {
                                    val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                                    if (bytes == null || bytes.isEmpty()) {
                                        uploadError = s.errInvalidMediaSignature
                                    } else if (bytes.size.toLong() > MAX_VIDEO_BYTES) {
                                        uploadError = s.errVideoTooLarge
                                    } else {
                                        val mime = context.contentResolver.getType(uri) ?: "video/mp4"
                                        val uploaded = api.uploadMediaBinary(mime, bytes) { pct: Int ->
                                            uploadProgress = pct
                                        }
                                        api.createVideo(
                                            title = uploadTitle.trim(),
                                            gameId = uploadGameId,
                                            videoUrl = uploaded.url,
                                            caption = uploadCaption.trim(),
                                            category = uploadCategory,
                                            storageProvider = uploaded.storageProvider,
                                            fileSizeBytes = uploaded.fileSizeBytes,
                                            mimeType = uploaded.mimeType,
                                            soundId = uploadSoundId,
                                            isSpoiler = uploadIsSpoiler
                                        )
                                        uploadTitle = ""
                                        uploadCaption = ""
                                        selectedVideoUri = null
                                        selectedVideoSizeBytes = 0L
                                        uploadProgress = 100
                                        uploadIsSpoiler = false
                                        showUploadDialog = false
                                        onRefreshVideos(trendingOnly)
                                    }
                                } catch (e: Exception) {
                                    val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                    uploadError = translateErrorCode(code, language)
                                } finally {
                                    uploading = false
                                }
                            }
                        }
                    ) {
                        Text(s.publishPost)
                    }
                }
            },
            dismissButton = {
                TextButton(enabled = !uploading, onClick = { showUploadDialog = false }) { Text("✕") }
            }
        )
    }

    if (showVideoEditorDialog) {
        VideoEditorCameraDialog(
            language = language,
            initialUri = selectedVideoUri,
            onDismiss = { showVideoEditorDialog = false },
            onExported = { exportedUri, sizeBytes ->
                selectedVideoUri = exportedUri
                selectedVideoSizeBytes = sizeBytes
                uploadError = if (sizeBytes > MAX_VIDEO_BYTES) s.errVideoTooLarge else ""
                showVideoEditorDialog = false
            }
        )
    }

    activeCommentsVideo?.let { targetVideo ->
        AlertDialog(
            onDismissRequest = { activeCommentsVideo = null },
            title = { Text("${s.comment} (${commentsList.size})", fontSize = 16.sp, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.heightIn(max = 340.dp)) {
                    if (commentsLoading) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(22.dp).align(Alignment.CenterHorizontally),
                            color = FicgPurple
                        )
                    }
                    LazyColumn(modifier = Modifier.weight(1f, fill = false), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(commentsList, key = { it.id }) { c ->
                            val cKey = "${c.id}:$language"
                            val cTranslated = translatedVideoComments[cKey]
                            val cTranslating = translatingVideoCommentKeys.contains(cKey)
                            val cError = translateVideoCommentErrors[cKey]
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(8.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(c.authorDisplayName, fontWeight = FontWeight.Bold, fontSize = 12.sp, color = FicgPurpleGlow)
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
                                    Text(
                                        text = if (cTranslating) extra.translatingLabel else if (cTranslated != null) s.showOriginal else s.translate,
                                        color = FicgPink,
                                        fontSize = 11.sp,
                                        fontWeight = FontWeight.Medium,
                                        modifier = Modifier.clickable(enabled = !cTranslating) {
                                            if (cTranslated != null) {
                                                translatedVideoComments = translatedVideoComments - cKey
                                                translateVideoCommentErrors = translateVideoCommentErrors - cKey
                                            } else {
                                                coroutine.launch {
                                                    translatingVideoCommentKeys = translatingVideoCommentKeys + cKey
                                                    translateVideoCommentErrors = translateVideoCommentErrors - cKey
                                                    try {
                                                        val res = api.translateText(c.content, language)
                                                        translatedVideoComments = translatedVideoComments + (cKey to res)
                                                    } catch (e: Exception) {
                                                        val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                                        translateVideoCommentErrors = translateVideoCommentErrors + (cKey to translateErrorCode(code, language))
                                                    } finally {
                                                        translatingVideoCommentKeys = translatingVideoCommentKeys - cKey
                                                    }
                                                }
                                            }
                                        }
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
                    colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                    onClick = {
                        if (user == null) {
                            activeCommentsVideo = null
                            onNavigateToAuth()
                            return@Button
                        }
                        if (newCommentText.isBlank()) return@Button
                        coroutine.launch {
                            runCatching { api.addVideoComment(targetVideo.id, newCommentText.trim()) }
                            newCommentText = ""
                            commentsList = runCatching { api.fetchVideoComments(targetVideo.id) }.getOrDefault(emptyList())
                            onRefreshVideos(trendingOnly)
                        }
                    }
                ) {
                    Text(s.send)
                }
            },
            dismissButton = {
                TextButton(onClick = { activeCommentsVideo = null }) { Text("✕") }
            }
        )
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun ReelPageItem(
    language: String,
    video: ShortVideo,
    pageIndex: Int,
    totalCount: Int,
    isActive: Boolean,
    isAuthor: Boolean,
    canModerate: Boolean,
    isGameFollowed: Boolean,
    isSaved: Boolean,
    spoilerHidden: Boolean,
    friendRequestSent: Boolean,
    followLabel: String,
    followingLabel: String,
    originalSoundLabel: String,
    likeLabel: String,
    commentLabel: String,
    shareLabel: String,
    reportLabel: String,
    blockLabel: String,
    onRevealSpoiler: () -> Unit,
    onOpenGameHub: () -> Unit,
    onToggleFollowGame: () -> Unit,
    onQuickAddFriend: () -> Unit,
    onLike: () -> Unit,
    onOpenComments: () -> Unit,
    onSave: () -> Unit,
    onRepost: () -> Unit,
    onUseSound: () -> Unit,
    onPin: () -> Unit,
    onDelete: () -> Unit,
    onShare: () -> Unit,
    onReport: () -> Unit,
    onBlock: () -> Unit
) {
    val context = LocalContext.current
    val extra = getExtraStrings(language)
    var isPaused by remember { mutableStateOf(false) }

    val exoPlayer = remember(video.id, video.videoUrl) {
        ExoPlayer.Builder(context).build().apply {
            repeatMode = Player.REPEAT_MODE_ONE
            setMediaItem(MediaItem.fromUri(Uri.parse(video.videoUrl)))
            prepare()
        }
    }

    LaunchedEffect(isActive, isPaused, spoilerHidden, exoPlayer) {
        exoPlayer.playWhenReady = isActive && !isPaused && !spoilerHidden
    }

    DisposableEffect(video.id, exoPlayer) {
        onDispose {
            exoPlayer.release()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(Color(0xFF0B0816))
            .clickable { if (!spoilerHidden) isPaused = !isPaused }
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                PlayerView(ctx).apply {
                    layoutParams = FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    useController = false
                    resizeMode = AspectRatioFrameLayout.RESIZE_MODE_ZOOM
                    player = exoPlayer
                }
            },
            update = { view -> view.player = exoPlayer }
        )

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        listOf(
                            Color.Black.copy(alpha = 0.45f),
                            Color.Transparent,
                            Color.Black.copy(alpha = 0.88f)
                        )
                    )
                )
        )

        if (spoilerHidden) {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(Color.Black.copy(alpha = 0.88f)),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.padding(24.dp)
                ) {
                    Icon(Icons.Default.VisibilityOff, contentDescription = null, tint = FicgGold, modifier = Modifier.size(36.dp))
                    Text(extra.spoilerWarningLabel, color = FicgGold, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Button(
                        onClick = onRevealSpoiler,
                        colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                    ) {
                        Text(extra.revealSpoilerBtn)
                    }
                }
            }
        }

        // Top-Start Clickable Game Pill & Top-End Counter + Views
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .align(Alignment.TopCenter)
                .padding(horizontal = 14.dp, vertical = 14.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Surface(
                shape = RoundedCornerShape(50),
                color = Color.Black.copy(alpha = 0.56f),
                modifier = Modifier
                    .border(1.dp, Color.White.copy(alpha = 0.22f), RoundedCornerShape(50))
                    .clickable(onClick = onOpenGameHub)
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp)
                ) {
                    Text("🎮", fontSize = 12.sp)
                    Text(
                        text = video.gameName,
                        color = Color.White,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1
                    )
                    Icon(
                        Icons.AutoMirrored.Filled.KeyboardArrowRight,
                        contentDescription = null,
                        tint = Color.White.copy(alpha = 0.8f),
                        modifier = Modifier.size(16.dp)
                    )
                }
            }

            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Surface(
                    shape = RoundedCornerShape(50),
                    color = Color.Black.copy(alpha = 0.56f),
                    modifier = Modifier.border(1.dp, Color.White.copy(alpha = 0.22f), RoundedCornerShape(50))
                ) {
                    Text(
                        text = "👁 ${formatCompactCount(video.viewsCount)}",
                        color = Color.White,
                        fontSize = 11.sp,
                        modifier = Modifier.padding(horizontal = 9.dp, vertical = 5.dp)
                    )
                }
                Surface(
                    shape = RoundedCornerShape(50),
                    color = Color.Black.copy(alpha = 0.56f),
                    modifier = Modifier.border(1.dp, Color.White.copy(alpha = 0.22f), RoundedCornerShape(50))
                ) {
                    Text(
                        text = "${pageIndex + 1} / $totalCount",
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 11.dp, vertical = 5.dp)
                    )
                }
            }
        }

        // Trailing Vertical Engagement Rail
        Column(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(horizontal = 12.dp, vertical = 18.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Box(
                modifier = Modifier.size(width = 46.dp, height = 52.dp),
                contentAlignment = Alignment.TopCenter
            ) {
                Box(
                    modifier = Modifier
                        .size(44.dp)
                        .clip(CircleShape)
                        .background(parseHexColor(video.authorAvatarColor))
                        .border(
                            width = 2.dp,
                            color = if (video.authorIsVip) FicgGold else FicgPurpleGlow,
                            shape = CircleShape
                        ),
                    contentAlignment = Alignment.Center
                ) {
                    Text(
                        text = video.authorDisplayName.take(2).uppercase(),
                        color = Color.White,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Bold
                    )
                }

                if (canModerate) {
                    Box(
                        modifier = Modifier
                            .align(Alignment.BottomCenter)
                            .size(20.dp)
                            .clip(CircleShape)
                            .background(if (friendRequestSent) FicgGreen else FicgPink)
                            .border(1.5.dp, Color(0xFF0B0816), CircleShape)
                            .clickable(enabled = !friendRequestSent, onClick = onQuickAddFriend),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(
                            if (friendRequestSent) Icons.Default.Check else Icons.Default.Add,
                            contentDescription = null,
                            tint = Color.White,
                            modifier = Modifier.size(12.dp)
                        )
                    }
                }
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.clickable(onClick = onLike)
            ) {
                Icon(
                    if (video.likedByMe) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                    contentDescription = likeLabel,
                    tint = if (video.likedByMe) FicgPink else Color.White,
                    modifier = Modifier.size(28.dp)
                )
                Text(formatCompactCount(video.likesCount), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
            }

            if (video.commentsEnabled) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.clickable(onClick = onOpenComments)
                ) {
                    Icon(Icons.Default.Email, contentDescription = commentLabel, tint = Color.White, modifier = Modifier.size(26.dp))
                    Text(formatCompactCount(video.commentsCount), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.clickable(onClick = onSave)
            ) {
                Icon(
                    if (isSaved) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                    contentDescription = extra.saveBtn,
                    tint = if (isSaved) FicgGold else Color.White,
                    modifier = Modifier.size(26.dp)
                )
                Text(if (isSaved) extra.savedBtn else extra.saveBtn, color = Color.White, fontSize = 9.sp)
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.clickable(onClick = onRepost)
            ) {
                Icon(Icons.Default.Repeat, contentDescription = extra.repostBtn, tint = Color.White, modifier = Modifier.size(24.dp))
                Text(formatCompactCount(video.repostsCount), color = Color.White, fontSize = 10.sp)
            }

            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                modifier = Modifier.clickable(onClick = onShare)
            ) {
                Icon(Icons.Default.Share, contentDescription = shareLabel, tint = Color.White, modifier = Modifier.size(24.dp))
            }

            if (isAuthor) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.55f))
                            .clickable(onClick = onPin),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Default.PushPin, contentDescription = extra.pinAction, tint = FicgGold, modifier = Modifier.size(15.dp))
                    }
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.55f))
                            .clickable(onClick = onDelete),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Default.Delete, contentDescription = extra.deleteAction, tint = FicgRose, modifier = Modifier.size(15.dp))
                    }
                }
            } else if (canModerate) {
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.55f))
                            .clickable(onClick = onReport),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Default.Warning, contentDescription = reportLabel, tint = FicgGold, modifier = Modifier.size(15.dp))
                    }
                    Box(
                        modifier = Modifier
                            .size(28.dp)
                            .clip(CircleShape)
                            .background(Color.Black.copy(alpha = 0.55f))
                            .clickable(onClick = onBlock),
                        contentAlignment = Alignment.Center
                    ) {
                        Icon(Icons.Default.Clear, contentDescription = blockLabel, tint = FicgRose, modifier = Modifier.size(15.dp))
                    }
                }
            }

            Box(
                modifier = Modifier
                    .size(38.dp)
                    .clip(CircleShape)
                    .background(Brush.radialGradient(listOf(FicgPurple.copy(alpha = 0.55f), Color(0xFF140E26))))
                    .border(2.dp, FicgPurpleGlow, CircleShape)
                    .clickable(onClick = onUseSound),
                contentAlignment = Alignment.Center
            ) {
                Text("♫", color = Color.White, fontSize = 15.sp, fontWeight = FontWeight.Bold)
            }
        }

        // Bottom-Start Creator & Details
        Column(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(start = 16.dp, end = 78.dp, bottom = 18.dp)
                .fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                Text(
                    text = "@${video.authorUsername.ifBlank { video.authorDisplayName }}",
                    color = Color.White,
                    fontWeight = FontWeight.Bold,
                    fontSize = 14.sp,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis
                )
                if (video.isPinned) {
                    Text("📌", fontSize = 12.sp)
                }

                Surface(
                    shape = RoundedCornerShape(50),
                    color = if (isGameFollowed) FicgPurple.copy(alpha = 0.65f) else FicgPurple.copy(alpha = 0.25f),
                    modifier = Modifier
                        .border(1.2.dp, FicgPurpleGlow, RoundedCornerShape(50))
                        .clickable(onClick = onToggleFollowGame)
                ) {
                    Text(
                        text = if (isGameFollowed) followingLabel else followLabel,
                        color = Color.White,
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 4.dp)
                    )
                }
            }

            UserBadgesRow(
                isVip = video.authorIsVip,
                isCelebrityVerified = video.authorIsCelebrityVerified,
                platforms = video.authorPlatforms,
                maxPlatforms = 3,
                isSpecialFollower = video.isSpecialFollower,
                isCreator = video.authorIsCreator,
                accountType = video.authorAccountType,
                level = video.authorLevel,
                language = language
            )

            Text(
                text = video.title,
                color = Color.White,
                fontWeight = FontWeight.Bold,
                fontSize = 14.sp,
                lineHeight = 19.sp
            )

            if (video.caption.isNotBlank()) {
                Text(
                    text = video.caption,
                    color = FicgTextLight.copy(alpha = 0.88f),
                    fontSize = 12.sp,
                    lineHeight = 17.sp,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis
                )
            }

            val gameTag = video.gameName.replace(" ", "")
            Text(
                text = "#$gameTag  #FICG  #Gaming  #Shorts",
                color = FicgPurpleGlow,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold
            )

            val soundLabel = if (video.soundTitle.isNotBlank()) {
                "♫ ${video.soundTitle} - ${video.soundArtist}"
            } else {
                "♫ $originalSoundLabel - ${video.authorDisplayName}"
            }
            Text(
                text = soundLabel,
                color = FicgTextLight.copy(alpha = 0.85f),
                fontSize = 11.sp,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.clickable(onClick = onUseSound)
            )
        }
    }
}
