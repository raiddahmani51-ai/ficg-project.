package com.faceintel.ficg.ui.screens

import android.content.Intent
import android.net.Uri
import android.util.Base64
import android.view.ViewGroup
import android.widget.FrameLayout
import android.widget.VideoView
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.model.GameInfo
import com.faceintel.ficg.model.ShortVideo
import com.faceintel.ficg.model.UserProfile
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun ReelsScreen(
    language: String,
    user: UserProfile?,
    games: List<GameInfo>,
    videos: List<ShortVideo>,
    api: FicgApiClient,
    onRefreshVideos: (Boolean) -> Unit,
    onNavigateToAuth: () -> Unit
) {
    val s = getStrings(language)
    val context = LocalContext.current
    val coroutine = rememberCoroutineScope()

    var trendingOnly by remember { mutableStateOf(false) }
    var showUploadDialog by remember { mutableStateOf(false) }
    var uploadTitle by remember { mutableStateOf("") }
    var uploadGameId by remember { mutableStateOf("gta6") }
    var selectedVideoUri by remember { mutableStateOf<Uri?>(null) }
    var uploading by remember { mutableStateOf(false) }

    val videoPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri ->
        selectedVideoUri = uri
    }

    val pagerState = rememberPagerState(pageCount = { videos.size.coerceAtLeast(1) })

    Box(modifier = Modifier.fillMaxSize().background(FicgBlack)) {
        if (videos.isEmpty()) {
            Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Text(s.navReels, color = FicgMuted)
            }
        } else {
            VerticalPager(
                state = pagerState,
                modifier = Modifier.fillMaxSize()
            ) { page ->
                val video = videos[page]
                val isCurrentPage = pagerState.currentPage == page
                ReelPageItem(
                    video = video,
                    isActive = isCurrentPage,
                    likeLabel = s.like,
                    shareLabel = s.share,
                    onLike = {
                        if (user == null) { onNavigateToAuth(); return@ReelPageItem }
                        coroutine.launch {
                            runCatching { api.toggleLikeVideo(video.id) }
                            onRefreshVideos(trendingOnly)
                        }
                    },
                    onShare = {
                        val sendIntent = Intent(Intent.ACTION_SEND).apply {
                            putExtra(Intent.EXTRA_TEXT, "${video.title} - ${video.videoUrl}")
                            type = "text/plain"
                        }
                        context.startActivity(Intent.createChooser(sendIntent, s.share))
                    }
                )
            }
        }

        // Top overlay filter & Upload Video button
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp)
                .align(Alignment.TopCenter),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = !trendingOnly,
                    onClick = {
                        trendingOnly = false
                        onRefreshVideos(false)
                    },
                    label = { Text(s.allVideos, fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
                )
                FilterChip(
                    selected = trendingOnly,
                    onClick = {
                        trendingOnly = true
                        onRefreshVideos(true)
                    },
                    label = { Text(s.trending, fontSize = 12.sp) },
                    colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPurple, selectedLabelColor = Color.White)
                )
            }

            Button(
                onClick = {
                    if (user == null) onNavigateToAuth() else showUploadDialog = true
                },
                colors = ButtonDefaults.buttonColors(containerColor = FicgPink),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp)
            ) {
                Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(4.dp))
                Text(s.uploadVideo, fontSize = 12.sp)
            }
        }
    }

    if (showUploadDialog) {
        AlertDialog(
            onDismissRequest = { showUploadDialog = false },
            title = { Text(s.uploadVideo, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = uploadTitle,
                        onValueChange = { uploadTitle = it },
                        label = { Text(s.postPlaceholder, fontSize = 12.sp) },
                        modifier = Modifier.fillMaxWidth()
                    )
                    Button(
                        onClick = { videoPicker.launch("video/*") },
                        colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                    ) {
                        Text(selectedVideoUri?.lastPathSegment ?: s.uploadVideo)
                    }
                    Text(games.find { it.id == uploadGameId }?.name ?: "GTA 6", color = FicgPink, fontSize = 12.sp)
                }
            },
            confirmButton = {
                Button(
                    enabled = !uploading && uploadTitle.trim().length >= 3 && selectedVideoUri != null,
                    colors = ButtonDefaults.buttonColors(containerColor = FicgPink),
                    onClick = {
                        val uri = selectedVideoUri ?: return@Button
                        coroutine.launch {
                            uploading = true
                            try {
                                val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                                if (bytes != null && bytes.isNotEmpty()) {
                                    val b64 = Base64.encodeToString(bytes, Base64.NO_WRAP)
                                    val mime = context.contentResolver.getType(uri) ?: "video/mp4"
                                    val uploadedUrl = api.uploadMedia(mime, b64)
                                    api.createVideo(uploadTitle.trim(), uploadGameId, uploadedUrl)
                                    uploadTitle = ""
                                    selectedVideoUri = null
                                    showUploadDialog = false
                                    onRefreshVideos(trendingOnly)
                                }
                            } finally {
                                uploading = false
                            }
                        }
                    }
                ) {
                    Text(s.publishPost)
                }
            },
            dismissButton = {
                TextButton(onClick = { showUploadDialog = false }) { Text("✕") }
            }
        )
    }
}

@Composable
private fun ReelPageItem(
    video: ShortVideo,
    isActive: Boolean,
    likeLabel: String,
    shareLabel: String,
    onLike: () -> Unit,
    onShare: () -> Unit
) {
    var videoViewRef by remember { mutableStateOf<VideoView?>(null) }
    var isPaused by remember { mutableStateOf(false) }

    LaunchedEffect(isActive, isPaused, videoViewRef) {
        val vv = videoViewRef ?: return@LaunchedEffect
        if (isActive && !isPaused) {
            if (!vv.isPlaying) vv.start()
        } else {
            if (vv.isPlaying) vv.pause()
        }
    }

    DisposableEffect(video.id) {
        onDispose {
            videoViewRef?.stopPlayback()
        }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(FicgBlack)
            .clickable { isPaused = !isPaused }
    ) {
        AndroidView(
            modifier = Modifier.fillMaxSize(),
            factory = { ctx ->
                VideoView(ctx).apply {
                    layoutParams = FrameLayout.LayoutParams(
                        ViewGroup.LayoutParams.MATCH_PARENT,
                        ViewGroup.LayoutParams.MATCH_PARENT
                    )
                    setOnPreparedListener { mp ->
                        mp.isLooping = true
                        if (isActive && !isPaused) start()
                    }
                    setOnErrorListener { _, _, _ -> true }
                    setVideoURI(Uri.parse(video.videoUrl))
                    videoViewRef = this
                }
            }
        )

        Box(
            modifier = Modifier
                .fillMaxSize()
                .background(
                    Brush.verticalGradient(
                        listOf(Color.Black.copy(alpha = 0.35f), Color.Transparent, Color.Black.copy(alpha = 0.8f))
                    )
                )
        )

        // Right-side engagement actions
        Column(
            modifier = Modifier
                .align(Alignment.BottomEnd)
                .padding(16.dp, 28.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(18.dp)
        ) {
            IconButton(onClick = onLike) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Default.Favorite, contentDescription = likeLabel, tint = FicgPink, modifier = Modifier.size(30.dp))
                    Text("${video.likesCount}", color = Color.White, fontSize = 11.sp)
                }
            }
            IconButton(onClick = onShare) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Icon(Icons.Default.Share, contentDescription = shareLabel, tint = Color.White, modifier = Modifier.size(28.dp))
                    Text(shareLabel, color = Color.White, fontSize = 11.sp)
                }
            }
        }

        // Bottom-left creator & video title
        Column(
            modifier = Modifier
                .align(Alignment.BottomStart)
                .padding(16.dp, 28.dp)
                .fillMaxWidth(0.75f),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    modifier = Modifier
                        .size(34.dp)
                        .clip(CircleShape)
                        .background(parseHexColor(video.authorAvatarColor)),
                    contentAlignment = Alignment.Center
                ) {
                    Text(video.authorDisplayName.take(2).uppercase(), color = Color.White, fontSize = 11.sp, fontWeight = FontWeight.Bold)
                }
                Text(video.authorDisplayName, color = Color.White, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                Surface(shape = RoundedCornerShape(6.dp), color = FicgPink.copy(alpha = 0.25f)) {
                    Text(video.gameName, color = FicgPink, fontSize = 10.sp, modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                }
            }
            Text(video.title, color = Color.White, fontSize = 14.sp, lineHeight = 20.sp)
        }
    }
}
