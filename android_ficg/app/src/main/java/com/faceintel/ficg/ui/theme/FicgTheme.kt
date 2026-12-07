package com.faceintel.ficg.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val FicgBlack = Color(0xFF08060F)
val FicgSurface = Color(0xFF130F21)
val FicgSurfaceAlt = Color(0xFF1C1632)
val FicgViolet = Color(0xFF7C3AED)
val FicgPurple = Color(0xFF9333EA)
val FicgPurpleGlow = Color(0xFFA855F7)
val FicgPink = Color(0xFFEC4899)
val FicgRose = Color(0xFFF43F5E)
val FicgGold = Color(0xFFF59E0B)
val FicgGreen = Color(0xFF10B981)
val FicgTextLight = Color(0xFFF4F2ED)
val FicgMuted = Color(0xFFA1A1AA)

private val DarkColors = darkColorScheme(
    primary = FicgPurple,
    secondary = FicgPink,
    tertiary = FicgGold,
    background = FicgBlack,
    surface = FicgSurface,
    surfaceVariant = FicgSurfaceAlt,
    onPrimary = Color.White,
    onSecondary = Color.White,
    onBackground = FicgTextLight,
    onSurface = FicgTextLight,
    onSurfaceVariant = FicgMuted,
    error = FicgRose
)

private val LightColors = lightColorScheme(
    primary = FicgViolet,
    secondary = FicgPink,
    tertiary = FicgGold,
    background = Color(0xFFF8FAFC),
    surface = Color.White,
    surfaceVariant = Color(0xFFF1F5F9),
    onPrimary = Color.White,
    onSecondary = Color.White,
    onBackground = Color(0xFF0F172A),
    onSurface = Color(0xFF0F172A),
    onSurfaceVariant = Color(0xFF475569),
    error = FicgRose
)

private val HighContrastDarkColors = DarkColors.copy(
    background = Color.Black,
    surface = Color(0xFF0A0812),
    surfaceVariant = Color(0xFF1A142D),
    onBackground = Color.White,
    onSurface = Color.White,
    onSurfaceVariant = Color(0xFFE4E4E7)
)

private val HighContrastLightColors = LightColors.copy(
    background = Color.White,
    surface = Color.White,
    surfaceVariant = Color(0xFFE2E8F0),
    onBackground = Color.Black,
    onSurface = Color.Black,
    onSurfaceVariant = Color(0xFF1E293B)
)

@Composable
fun FicgTheme(
    darkTheme: Boolean,
    highContrast: Boolean = false,
    content: @Composable () -> Unit
) {
    val scheme = when {
        darkTheme && highContrast -> HighContrastDarkColors
        darkTheme -> DarkColors
        highContrast -> HighContrastLightColors
        else -> LightColors
    }
    MaterialTheme(
        colorScheme = scheme,
        content = content
    )
}

fun parseHexColor(hex: String, fallback: Color = FicgPurple): Color {
    return try {
        Color(android.graphics.Color.parseColor(hex))
    } catch (_: Exception) {
        fallback
    }
}
