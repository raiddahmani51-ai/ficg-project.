package com.faceintel.ficg.ui.components

import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import android.net.Uri
import android.view.ViewGroup
import android.widget.FrameLayout
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.view.PreviewView
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CameraAlt
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Stop
import androidx.compose.material.icons.filled.Videocam
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.media3.common.Effect
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.effect.Brightness
import androidx.media3.effect.Contrast
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import androidx.media3.ui.PlayerView
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.ui.theme.*
import java.io.File
import kotlin.math.roundToLong

@OptIn(UnstableApi::class)
@Composable
fun VideoEditorCameraDialog(
    language: String,
    initialUri: Uri?,
    onDismiss: () -> Unit,
    onExported: (Uri, Long) -> Unit
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val s = getStrings(language)
    val extra = getExtraStrings(language)

    var workingUri by remember { mutableStateOf(initialUri) }
    var showCameraRecorder by remember { mutableStateOf(initialUri == null) }
    var hasCameraPerm by remember {
        mutableStateOf(
            ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED &&
                ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        )
    }
    val permLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestMultiplePermissions()
    ) { res ->
        hasCameraPerm = res[Manifest.permission.CAMERA] == true && res[Manifest.permission.RECORD_AUDIO] == true
    }

    var isRecording by remember { mutableStateOf(false) }
    var activeRecording by remember { mutableStateOf<Recording?>(null) }
    var videoCaptureUseCase by remember { mutableStateOf<VideoCapture<Recorder>?>(null) }

    // Editor controls
    var durationMs by remember { mutableStateOf(15_000L) }
    var trimStartFraction by remember { mutableStateOf(0f) }
    var trimEndFraction by remember { mutableStateOf(1f) }
    var brightness by remember { mutableStateOf(0f) } // -0.5f..0.5f
    var contrast by remember { mutableStateOf(0f) } // -0.5f..0.5f
    var muteAudio by remember { mutableStateOf(false) }

    var exporting by remember { mutableStateOf(false) }
    var exportError by remember { mutableStateOf("") }

    val exoPlayer = remember(workingUri) {
        workingUri?.let { uri ->
            ExoPlayer.Builder(context).build().apply {
                setMediaItem(MediaItem.fromUri(uri))
                repeatMode = Player.REPEAT_MODE_ONE
                prepare()
                playWhenReady = true
            }
        }
    }

    DisposableEffect(exoPlayer) {
        val listener = object : Player.Listener {
            override fun onPlaybackStateChanged(playbackState: Int) {
                val d = exoPlayer?.duration ?: 0L
                if (d > 0L) durationMs = d
            }
        }
        exoPlayer?.addListener(listener)
        onDispose {
            exoPlayer?.removeListener(listener)
            exoPlayer?.release()
        }
    }

    DisposableEffect(Unit) {
        onDispose {
            runCatching { activeRecording?.stop() }
        }
    }

    @SuppressLint("MissingPermission")
    fun toggleRecording() {
        val vc = videoCaptureUseCase ?: return
        if (isRecording) {
            activeRecording?.stop()
            activeRecording = null
            isRecording = false
        } else {
            val outDir = File(context.cacheDir, "ficg_cam").apply { mkdirs() }
            val outFile = File(outDir, "cam_${System.currentTimeMillis()}.mp4")
            val opts = FileOutputOptions.Builder(outFile).build()
            isRecording = true
            activeRecording = vc.output
                .prepareRecording(context, opts)
                .apply {
                    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
                        withAudioEnabled()
                    }
                }
                .start(ContextCompat.getMainExecutor(context)) { event ->
                    if (event is VideoRecordEvent.Finalize) {
                        isRecording = false
                        if (!event.hasError()) {
                            workingUri = Uri.fromFile(outFile)
                            showCameraRecorder = false
                        } else {
                            exportError = "Camera capture failed (${event.error})"
                        }
                    }
                }
        }
    }

    fun startMedia3Transform() {
        val uri = workingUri ?: return
        exporting = true
        exportError = ""
        val outDir = File(context.cacheDir, "ficg_exports").apply { mkdirs() }
        val outFile = File(outDir, "ficg_clip_${System.currentTimeMillis()}.mp4")
        if (outFile.exists()) outFile.delete()

        val safeStart = (trimStartFraction.coerceIn(0f, 0.9f) * durationMs).roundToLong()
        val safeEnd = (trimEndFraction.coerceIn(trimStartFraction + 0.05f, 1f) * durationMs).roundToLong()
            .coerceAtLeast(safeStart + 500L)

        val clipItem = MediaItem.Builder()
            .setUri(uri)
            .setClippingConfiguration(
                MediaItem.ClippingConfiguration.Builder()
                    .setStartPositionMs(safeStart)
                    .setEndPositionMs(safeEnd)
                    .build()
            )
            .build()

        val effects = buildList<Effect> {
            if (kotlin.math.abs(brightness) > 0.02f) add(Brightness(brightness))
            if (kotlin.math.abs(contrast) > 0.02f) add(Contrast(contrast))
        }

        val edited = EditedMediaItem.Builder(clipItem)
            .setRemoveAudio(muteAudio)
            .setEffects(Effects(emptyList(), effects))
            .build()

        val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                    exporting = false
                    val finalSize = outFile.length()
                    onExported(Uri.fromFile(outFile), finalSize)
                }

                override fun onError(
                    composition: Composition,
                    exportResult: ExportResult,
                    exportException: ExportException
                ) {
                    exporting = false
                    exportError = exportException.localizedMessage ?: "Export error"
                }
            })
            .build()

        runCatching {
            transformer.start(edited, outFile.absolutePath)
        }.onFailure {
            exporting = false
            exportError = it.localizedMessage ?: "Unable to start video compression"
        }
    }

    AlertDialog(
        onDismissRequest = { if (!exporting) onDismiss() },
        title = {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(extra.videoEditorTitle, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                IconButton(onClick = { if (!exporting) onDismiss() }) {
                    Icon(Icons.Default.Close, contentDescription = null)
                }
            }
        },
        text = {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(max = 520.dp)
                    .verticalScroll(rememberScrollState()),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    FilterChip(
                        selected = showCameraRecorder,
                        onClick = {
                            if (!hasCameraPerm) {
                                permLauncher.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
                            }
                            showCameraRecorder = true
                        },
                        leadingIcon = { Icon(Icons.Default.CameraAlt, contentDescription = null, modifier = Modifier.size(16.dp)) },
                        label = { Text(extra.cameraRecordBtn, fontSize = 11.sp) }
                    )
                    if (workingUri != null) {
                        FilterChip(
                            selected = !showCameraRecorder,
                            onClick = { showCameraRecorder = false },
                            leadingIcon = { Icon(Icons.Default.Videocam, contentDescription = null, modifier = Modifier.size(16.dp)) },
                            label = { Text(extra.trimStartEndLabel.take(14), fontSize = 11.sp) }
                        )
                    }
                }

                if (showCameraRecorder) {
                    if (!hasCameraPerm) {
                        Button(
                            onClick = {
                                permLauncher.launch(arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO))
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(extra.cameraRecordBtn)
                        }
                    } else {
                        Box(
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(250.dp)
                                .clip(RoundedCornerShape(16.dp))
                                .background(Color.Black)
                        ) {
                            AndroidView(
                                factory = { ctx ->
                                    PreviewView(ctx).apply {
                                        layoutParams = FrameLayout.LayoutParams(
                                            ViewGroup.LayoutParams.MATCH_PARENT,
                                            ViewGroup.LayoutParams.MATCH_PARENT
                                        )
                                    }.also { previewView ->
                                        val future = ProcessCameraProvider.getInstance(ctx)
                                        future.addListener({
                                            val provider = future.get()
                                            val preview = Preview.Builder().build().also {
                                                it.setSurfaceProvider(previewView.surfaceProvider)
                                            }
                                            val recorder = Recorder.Builder()
                                                .setQualitySelector(QualitySelector.from(Quality.SD))
                                                .build()
                                            val vc = VideoCapture.withOutput(recorder)
                                            videoCaptureUseCase = vc
                                            runCatching {
                                                provider.unbindAll()
                                                provider.bindToLifecycle(
                                                    lifecycleOwner,
                                                    CameraSelector.DEFAULT_BACK_CAMERA,
                                                    preview,
                                                    vc
                                                )
                                            }
                                        }, ContextCompat.getMainExecutor(ctx))
                                    }
                                },
                                modifier = Modifier.fillMaxSize()
                            )

                            FloatingActionButton(
                                onClick = { toggleRecording() },
                                containerColor = if (isRecording) FicgRose else FicgPurple,
                                shape = CircleShape,
                                modifier = Modifier
                                    .align(Alignment.BottomCenter)
                                    .padding(bottom = 12.dp)
                                    .size(52.dp)
                            ) {
                                Icon(
                                    imageVector = if (isRecording) Icons.Default.Stop else Icons.Default.Videocam,
                                    contentDescription = null,
                                    tint = Color.White
                                )
                            }
                        }
                    }
                } else if (exoPlayer != null) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(220.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(Color.Black)
                            .border(1.dp, FicgPurpleGlow.copy(alpha = 0.4f), RoundedCornerShape(14.dp))
                    ) {
                        AndroidView(
                            factory = { ctx ->
                                PlayerView(ctx).apply {
                                    useController = true
                                    player = exoPlayer
                                }
                            },
                            update = { view -> view.player = exoPlayer },
                            modifier = Modifier.fillMaxSize()
                        )
                    }

                    Text(
                        text = "${extra.trimStartEndLabel}: ${(trimStartFraction * 100).toInt()}% - ${(trimEndFraction * 100).toInt()}%",
                        fontSize = 11.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                    Slider(
                        value = trimStartFraction,
                        onValueChange = { trimStartFraction = it.coerceAtMost(trimEndFraction - 0.1f) },
                        valueRange = 0f..0.9f
                    )
                    Slider(
                        value = trimEndFraction,
                        onValueChange = { trimEndFraction = it.coerceAtLeast(trimStartFraction + 0.1f) },
                        valueRange = 0.1f..1f
                    )

                    Text("Brightness (${String.format("%.2f", brightness)})", fontSize = 11.sp)
                    Slider(value = brightness, onValueChange = { brightness = it }, valueRange = -0.5f..0.5f)

                    Text("Contrast (${String.format("%.2f", contrast)})", fontSize = 11.sp)
                    Slider(value = contrast, onValueChange = { contrast = it }, valueRange = -0.5f..0.5f)

                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text("Mute Audio", fontSize = 12.sp)
                        Switch(checked = muteAudio, onCheckedChange = { muteAudio = it })
                    }
                }

                if (exportError.isNotBlank()) {
                    Text(exportError, color = FicgRose, fontSize = 11.sp)
                }

                if (exporting) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                        Text(s.loadingLabel, fontSize = 12.sp, color = FicgPurpleGlow)
                    }
                }
            }
        },
        confirmButton = {
            if (workingUri != null && !showCameraRecorder) {
                Button(
                    enabled = !exporting,
                    onClick = { startMedia3Transform() },
                    colors = ButtonDefaults.buttonColors(containerColor = FicgPink)
                ) {
                    Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(extra.compressExportBtn, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                }
            }
        },
        dismissButton = {
            TextButton(enabled = !exporting, onClick = onDismiss) {
                Text(s.decline)
            }
        }
    )
}
