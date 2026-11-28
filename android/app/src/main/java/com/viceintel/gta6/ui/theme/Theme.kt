package com.viceintel.gta6.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.sp

object VicePalette {
    val Obsidian = Color(0xFF0D0D10)
    val SurfaceDark = Color(0xFF141418)
    val CardSurface = Color(0xFF18181D)
    val Hairline = Color(0x1AFFFFFF)
    val HairlineStrong = Color(0x2EFFFFFF)
    val CoralPrimary = Color(0xFFF43F5E)
    val CoralHover = Color(0xFFE11D48)
    val CoralSoft = Color(0xFFFB7185)
    val GoldAccent = Color(0xFFF59E0B)
    val EmeraldSuccess = Color(0xFF34D399)
    val IvoryText = Color(0xFFF4F2ED)
    val BodyText = Color(0xFFD1D5DB)
    val MutedText = Color(0xFF9CA3AF)
}

private val ViceDarkColorScheme = darkColorScheme(
    primary = VicePalette.CoralPrimary,
    onPrimary = Color.White,
    secondary = VicePalette.GoldAccent,
    onSecondary = Color.Black,
    background = VicePalette.Obsidian,
    onBackground = VicePalette.IvoryText,
    surface = VicePalette.CardSurface,
    onSurface = VicePalette.IvoryText,
    surfaceVariant = VicePalette.SurfaceDark,
    onSurfaceVariant = VicePalette.MutedText,
    outline = VicePalette.HairlineStrong,
    error = VicePalette.CoralPrimary,
    onError = Color.White,
)

private val ViceTypography = Typography(
    headlineLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        lineHeight = 36.sp,
        color = VicePalette.IvoryText
    ),
    headlineMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 22.sp,
        lineHeight = 30.sp,
        color = VicePalette.IvoryText
    ),
    titleLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Bold,
        fontSize = 18.sp,
        lineHeight = 26.sp,
        color = VicePalette.IvoryText
    ),
    titleMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.SemiBold,
        fontSize = 16.sp,
        lineHeight = 24.sp,
        color = VicePalette.IvoryText
    ),
    bodyLarge = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 15.sp,
        lineHeight = 24.sp,
        color = VicePalette.BodyText
    ),
    bodyMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Normal,
        fontSize = 13.sp,
        lineHeight = 20.sp,
        color = VicePalette.MutedText
    ),
    labelMedium = TextStyle(
        fontFamily = FontFamily.SansSerif,
        fontWeight = FontWeight.Medium,
        fontSize = 12.sp,
        lineHeight = 16.sp,
        color = VicePalette.MutedText
    ),
)

@Composable
fun ViceIntelTheme(content: @Composable () -> Unit) {
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Rtl) {
        MaterialTheme(
            colorScheme = ViceDarkColorScheme,
            typography = ViceTypography,
            content = content
        )
    }
}
