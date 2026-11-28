package com.faceintel.ficg.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color

val FicgBlack = Color(0xFF0D0D10)
val FicgSurface = Color(0xFF18181D)
val FicgSurfaceAlt = Color(0xFF22222A)
val FicgPink = Color(0xFFEC4899)
val FicgPurple = Color(0xFF8B5CF6)
val FicgRose = Color(0xFFF43F5E)
val FicgGold = Color(0xFFF59E0B)
val FicgGreen = Color(0xFF10B981)
val FicgTextLight = Color(0xFFF4F2ED)
val FicgMuted = Color(0xFF9CA3AF)

private val DarkColors = darkColorScheme(
    primary = FicgPink,
    secondary = FicgPurple,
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
    primary = FicgPink,
    secondary = FicgPurple,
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

@Composable
fun FicgTheme(
    darkTheme: Boolean,
    content: @Composable () -> Unit
) {
    MaterialTheme(
        colorScheme = if (darkTheme) DarkColors else LightColors,
        content = content
    )
}

fun parseHexColor(hex: String, fallback: Color = FicgPink): Color {
    return try {
        Color(android.graphics.Color.parseColor(hex))
    } catch (_: Exception) {
        fallback
    }
}
