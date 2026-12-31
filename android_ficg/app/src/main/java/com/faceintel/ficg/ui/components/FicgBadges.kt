package com.faceintel.ficg.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Shield
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Storefront
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Icon
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.ui.theme.FicgGold
import com.faceintel.ficg.ui.theme.FicgGreen
import com.faceintel.ficg.ui.theme.FicgPurple

@Composable
fun VipBadge(
    language: String = "ar",
    modifier: Modifier = Modifier
) {
    var showNote by remember { mutableStateOf(false) }
    val extra = getExtraStrings(language)

    Surface(
        modifier = modifier
            .border(1.dp, Color(0xFF38BDF8).copy(alpha = 0.75f), RoundedCornerShape(6.dp))
            .clickable { showNote = true },
        shape = RoundedCornerShape(6.dp),
        color = Color.Transparent
    ) {
        Row(
            modifier = Modifier
                .background(Brush.horizontalGradient(listOf(Color(0xFF0284C7), Color(0xFF2563EB))))
                .padding(horizontal = 6.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.Default.Verified,
                contentDescription = "VIP",
                tint = Color.White,
                modifier = Modifier.size(11.dp)
            )
            Spacer(Modifier.width(3.dp))
            Text(
                text = "★ VIP",
                color = Color.White,
                fontSize = 10.sp,
                fontWeight = FontWeight.ExtraBold
            )
        }
    }

    if (showNote) {
        AlertDialog(
            onDismissRequest = { showNote = false },
            title = { Text("VIP ★", fontWeight = FontWeight.Bold) },
            text = { Text(extra.vipBadgeNote, fontSize = 13.sp) },
            confirmButton = {
                TextButton(onClick = { showNote = false }) { Text("OK") }
            }
        )
    }
}

@Composable
fun SpecialFollowerBadge(modifier: Modifier = Modifier) {
    Surface(
        modifier = modifier.border(1.dp, FicgGold.copy(alpha = 0.7f), RoundedCornerShape(6.dp)),
        shape = RoundedCornerShape(6.dp),
        color = FicgGold.copy(alpha = 0.16f)
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = Icons.Default.Star,
                contentDescription = "Special Follower",
                tint = FicgGold,
                modifier = Modifier.size(11.dp)
            )
            Spacer(Modifier.width(2.dp))
            Text(
                text = "★",
                color = FicgGold,
                fontSize = 10.sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
fun AccountTypeBadge(accountType: String, language: String = "ar") {
    val clean = accountType.lowercase()
    if (clean != "business" && clean != "child") return
    val isBusiness = clean == "business"
    val accent = if (isBusiness) Color(0xFF10B981) else Color(0xFFF59E0B)
    val label = when {
        isBusiness && language == "ar" -> "متجر"
        isBusiness && language == "fr" -> "Boutique"
        isBusiness -> "Store"
        language == "ar" -> "حساب محمي"
        language == "fr" -> "Enfant"
        else -> "Child Safe"
    }
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = accent.copy(alpha = 0.15f),
        modifier = Modifier.border(1.dp, accent.copy(alpha = 0.45f), RoundedCornerShape(6.dp))
    ) {
        Row(
            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Icon(
                imageVector = if (isBusiness) Icons.Default.Storefront else Icons.Default.Shield,
                contentDescription = label,
                tint = accent,
                modifier = Modifier.size(10.dp)
            )
            Spacer(Modifier.width(2.dp))
            Text(
                text = label,
                color = accent,
                fontSize = 9.sp,
                fontWeight = FontWeight.Bold
            )
        }
    }
}

@Composable
fun LevelBadge(level: Int) {
    if (level <= 1) return
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = FicgPurple.copy(alpha = 0.18f),
        modifier = Modifier.border(1.dp, FicgPurple.copy(alpha = 0.45f), RoundedCornerShape(6.dp))
    ) {
        Text(
            text = "Lv.$level",
            color = Color(0xFFC4B5FD),
            fontSize = 9.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp)
        )
    }
}

@Composable
fun PlatformBadge(platform: String) {
    val clean = platform.trim()
    val (label, accent) = when (clean.lowercase()) {
        "pc" -> "PC" to Color(0xFF38BDF8)
        "mobile" -> "Mobile" to FicgGreen
        "playstation", "ps5", "ps4" -> "PlayStation" to Color(0xFF3B82F6)
        "xbox" -> "Xbox" to Color(0xFF22C55E)
        else -> clean to FicgPurple
    }
    Surface(
        shape = RoundedCornerShape(6.dp),
        color = accent.copy(alpha = 0.14f),
        modifier = Modifier.border(1.dp, accent.copy(alpha = 0.45f), RoundedCornerShape(6.dp))
    ) {
        Text(
            text = label,
            color = accent,
            fontSize = 9.sp,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp)
        )
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun UserBadgesRow(
    isVip: Boolean,
    platforms: List<String>,
    maxPlatforms: Int = 3,
    isSpecialFollower: Boolean = false,
    isCelebrityVerified: Boolean = false,
    isCreator: Boolean = false,
    accountType: String = "personal",
    level: Int = 1,
    language: String = "ar",
    modifier: Modifier = Modifier
) {
    val visiblePlatforms = platforms.filter { it.isNotBlank() }.distinct().take(maxPlatforms)
    if (!isVip && !isSpecialFollower && !isCelebrityVerified && !isCreator && accountType == "personal" && level <= 1 && visiblePlatforms.isEmpty()) return
    FlowRow(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        if (isVip) {
            VipBadge(language = language)
        }
        if (isSpecialFollower) {
            SpecialFollowerBadge()
        }
        if (isCelebrityVerified) {
            Surface(shape = RoundedCornerShape(6.dp), color = Color(0xFF38BDF8).copy(alpha = 0.14f), modifier = Modifier.border(1.dp, Color(0xFF38BDF8).copy(alpha = 0.55f), RoundedCornerShape(6.dp))) {
                Row(modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Verified, contentDescription = "Celebrity verified", tint = Color(0xFF38BDF8), modifier = Modifier.size(10.dp))
                    Spacer(Modifier.width(3.dp))
                    Text(if (language == "ar") "مشهور موثق" else "Celebrity", color = Color(0xFF38BDF8), fontSize = 9.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
        if (isCreator) {
            Surface(shape = RoundedCornerShape(6.dp), color = Color(0xFFEC4899).copy(alpha = 0.12f), modifier = Modifier.border(1.dp, Color(0xFFEC4899).copy(alpha = 0.45f), RoundedCornerShape(6.dp))) {
                Row(modifier = Modifier.padding(horizontal = 5.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Default.Star, contentDescription = "Creator", tint = Color(0xFFEC4899), modifier = Modifier.size(10.dp))
                    Spacer(Modifier.width(3.dp))
                    Text(if (language == "ar") "صانع محتوى" else "Creator", color = Color(0xFFEC4899), fontSize = 9.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
        AccountTypeBadge(accountType = accountType, language = language)
        LevelBadge(level = level)
        visiblePlatforms.forEach { p ->
            PlatformBadge(p)
        }
    }
}
