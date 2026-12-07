package com.faceintel.ficg.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import com.faceintel.ficg.R

@Composable
fun FaceIntelHeaderBadge(
    darkTheme: Boolean,
    modifier: Modifier = Modifier
) {
    val screenWidthDp = LocalConfiguration.current.screenWidthDp
    val badgeWidth = when {
        screenWidthDp < 360 -> 36.dp
        screenWidthDp >= 600 -> 48.dp
        else -> 42.dp
    }
    val badgeHeight = when {
        screenWidthDp < 360 -> 20.dp
        screenWidthDp >= 600 -> 27.dp
        else -> 24.dp
    }

    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        Box(
            modifier = modifier
                .size(width = badgeWidth, height = badgeHeight)
                .clip(RoundedCornerShape(6.dp))
                .background(if (darkTheme) Color.Black else Color.Black.copy(alpha = 0.92f))
                .padding(horizontal = 2.dp, vertical = 1.dp),
            contentAlignment = Alignment.Center
        ) {
            Image(
                painter = painterResource(id = R.drawable.face_intel_splash_logo),
                contentDescription = "FACE INTEL",
                contentScale = ContentScale.Fit,
                modifier = Modifier.fillMaxSize()
            )
        }
    }
}
