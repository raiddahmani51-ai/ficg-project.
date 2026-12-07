package com.faceintel.ficg.ui.components

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.faceintel.ficg.R
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun FaceIntelSplashScreen(
    reducedMotion: Boolean = false,
    onFinished: () -> Unit
) {
    val logoAlpha = remember { Animatable(if (reducedMotion) 1f else 0f) }
    val logoScale = remember { Animatable(if (reducedMotion) 1f else 0.94f) }
    val glowReveal = remember { Animatable(if (reducedMotion) 0.85f else 0f) }

    val infiniteTransition = rememberInfiniteTransition(label = "splashGlowPulse")
    val pulseFactor by infiniteTransition.animateFloat(
        initialValue = 0.82f,
        targetValue = 1.0f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1200, easing = LinearEasing),
            repeatMode = RepeatMode.Reverse
        ),
        label = "splashGlowPulseFactor"
    )

    LaunchedEffect(Unit) {
        if (!reducedMotion) {
            launch {
                logoAlpha.animateTo(
                    targetValue = 1f,
                    animationSpec = tween(durationMillis = 800, easing = FastOutSlowInEasing)
                )
            }
            launch {
                logoScale.animateTo(
                    targetValue = 1f,
                    animationSpec = tween(durationMillis = 900, easing = FastOutSlowInEasing)
                )
            }
            launch {
                glowReveal.animateTo(
                    targetValue = 1f,
                    animationSpec = tween(durationMillis = 950, easing = FastOutSlowInEasing)
                )
            }
        }
        delay(2100L)
        onFinished()
    }

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        BoxWithConstraints(
            modifier = Modifier
                .fillMaxSize()
                .background(Color.Black)
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = null,
                    onClick = {}
                )
                .safeDrawingPadding(),
            contentAlignment = Alignment.Center
        ) {
            val logoAspect = 1672f / 941f
            val maxLogoWidth = (maxWidth * 0.78f).coerceIn(220.dp, 460.dp)
            val maxLogoHeight = (maxHeight * 0.44f).coerceAtLeast(120.dp)
            val logoWidth = if (maxLogoWidth / logoAspect > maxLogoHeight) {
                maxLogoHeight * logoAspect
            } else {
                maxLogoWidth
            }
            val logoHeight = logoWidth / logoAspect
            val effectiveGlow = glowReveal.value * (if (reducedMotion) 0.9f else pulseFactor)

            // Subtle ambient rim illumination rendered on pure black without altering the original logo asset
            Canvas(modifier = Modifier.fillMaxSize()) {
                val center = Offset(size.width / 2f, size.height / 2f)
                val maxGlowRadius = minOf(size.width, size.height) * 0.58f

                drawCircle(
                    brush = Brush.radialGradient(
                        colorStops = arrayOf(
                            0.00f to Color.Transparent,
                            0.38f to Color(0xFFA855F7).copy(alpha = 0.11f * effectiveGlow),
                            0.72f to Color(0xFF0EA5E9).copy(alpha = 0.08f * effectiveGlow),
                            1.00f to Color.Transparent
                        ),
                        center = center,
                        radius = maxGlowRadius
                    ),
                    radius = maxGlowRadius,
                    center = center
                )
            }

            Box(
                modifier = Modifier
                    .size(width = logoWidth, height = logoHeight)
                    .graphicsLayer {
                        alpha = logoAlpha.value
                        scaleX = logoScale.value
                        scaleY = logoScale.value
                    },
                contentAlignment = Alignment.Center
            ) {
                Image(
                    painter = painterResource(id = R.drawable.face_intel_splash_logo),
                    contentDescription = "FACE INTEL",
                    contentScale = ContentScale.Fit,
                    modifier = Modifier.fillMaxSize()
                )

                // Soft edge sheen using Screen blend so black margins blend seamlessly without altering logo colors
                Canvas(modifier = Modifier.fillMaxSize()) {
                    val center = Offset(size.width / 2f, size.height / 2f)
                    val radius = size.width * 0.62f
                    drawCircle(
                        brush = Brush.radialGradient(
                            colorStops = arrayOf(
                                0.00f to Color.Transparent,
                                0.52f to Color.Transparent,
                                0.78f to Color(0xFFC026D3).copy(alpha = 0.08f * effectiveGlow),
                                1.00f to Color.Transparent
                            ),
                            center = center,
                            radius = radius
                        ),
                        radius = radius,
                        center = center,
                        blendMode = BlendMode.Screen
                    )
                }
            }
        }
    }
}
