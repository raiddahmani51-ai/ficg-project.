package com.viceintel.gta6.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.viceintel.gta6.data.CheatCategory
import com.viceintel.gta6.data.Gta6Repository
import com.viceintel.gta6.data.PlatformType
import com.viceintel.gta6.data.SecretCodeItem
import com.viceintel.gta6.ui.components.ControllerKeyRow
import com.viceintel.gta6.ui.components.HairlineCard
import com.viceintel.gta6.ui.components.MetadataLine
import com.viceintel.gta6.ui.components.SegmentedFilterRow
import com.viceintel.gta6.ui.components.ViceSearchBar
import com.viceintel.gta6.ui.theme.VicePalette

@Composable
fun SecretCodesScreen(
    savedCodeIds: Set<String>,
    onToggleSaveCode: (String) -> Unit,
    onCopyCode: (SecretCodeItem, PlatformType) -> Unit
) {
    var platform by remember { mutableStateOf(PlatformType.PS5) }
    var category by remember { mutableStateOf(CheatCategory.ALL) }
    var query by remember { mutableStateOf("") }
    var copiedId by remember { mutableStateOf<String?>(null) }
    var expandedMysteryId by remember { mutableStateOf(Gta6Repository.hiddenMysteries.first().id) }

    val filteredCodes = remember(category, query) {
        val q = query.trim().lowercase()
        Gta6Repository.secretCodes.filter { code ->
            val matchCat = category == CheatCategory.ALL || code.category == category
            val matchQ = q.isEmpty() ||
                code.name.lowercase().contains(q) ||
                code.effect.lowercase().contains(q) ||
                code.pc.lowercase().contains(q) ||
                code.phone.contains(q)
            matchCat && matchQ
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "موسوعة الأكواد السرية والشفرات",
                    fontSize = 24.sp,
                    fontWeight = FontWeight.Bold,
                    color = VicePalette.IvoryText
                )
                Text(
                    text = "جميع رموز التحكم، أوامر الحاسب، وأرقام الهاتف السرية لـ GTA 6 مرتبة حسب المنصة، بالإضافة إلى الألغاز الخفية.",
                    fontSize = 13.sp,
                    lineHeight = 20.sp,
                    color = VicePalette.MutedText
                )
            }
        }

        item {
            ViceSearchBar(
                query = query,
                onQueryChange = { query = it },
                placeholder = "ابحث عن كود سري أو مركبة..."
            )
        }

        item {
            SegmentedFilterRow(
                items = PlatformType.entries,
                selectedItem = platform,
                labelProvider = { it.label },
                onSelect = { platform = it }
            )
        }

        item {
            SegmentedFilterRow(
                items = CheatCategory.entries,
                selectedItem = category,
                labelProvider = { it.label },
                onSelect = { category = it },
                activeColor = VicePalette.HairlineStrong
            )
        }

        items(filteredCodes, key = { it.id }) { code ->
            val isSaved = code.id in savedCodeIds
            val isCopied = copiedId == code.id

            HairlineCard {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.Top
                    ) {
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(4.dp)
                        ) {
                            MetadataLine(
                                primary = code.category.label,
                                secondary = code.status,
                                primaryColor = VicePalette.GoldAccent
                            )
                            Text(
                                text = code.name,
                                fontSize = 16.sp,
                                fontWeight = FontWeight.Bold,
                                color = VicePalette.IvoryText
                            )
                        }

                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { onToggleSaveCode(code.id) }) {
                                Icon(
                                    imageVector = if (isSaved) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                                    contentDescription = if (isSaved) "إزالة الكود" else "حفظ الكود",
                                    tint = if (isSaved) VicePalette.CoralSoft else VicePalette.MutedText
                                )
                            }
                            Surface(
                                onClick = {
                                    onCopyCode(code, platform)
                                    copiedId = code.id
                                },
                                shape = RoundedCornerShape(8.dp),
                                color = VicePalette.Obsidian,
                                border = BorderStroke(1.dp, VicePalette.HairlineStrong)
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp)
                                ) {
                                    Icon(
                                        imageVector = if (isCopied) Icons.Default.Check else Icons.Default.ContentCopy,
                                        contentDescription = "نسخ",
                                        tint = if (isCopied) VicePalette.EmeraldSuccess else VicePalette.IvoryText,
                                        modifier = Modifier.size(14.dp)
                                    )
                                    Text(
                                        text = if (isCopied) "تم" else "نسخ",
                                        fontSize = 12.sp,
                                        color = VicePalette.IvoryText
                                    )
                                }
                            }
                        }
                    }

                    Text(
                        text = code.effect,
                        fontSize = 13.sp,
                        lineHeight = 20.sp,
                        color = VicePalette.BodyText
                    )

                    HorizontalDivider(color = VicePalette.Hairline)

                    when (platform) {
                        PlatformType.PS5 -> ControllerKeyRow(code.ps5)
                        PlatformType.XBOX -> ControllerKeyRow(code.xbox)
                        PlatformType.PC -> {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(VicePalette.Obsidian)
                                    .border(1.dp, VicePalette.Hairline, RoundedCornerShape(8.dp))
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "أمر لوحة التحكم (~):",
                                    fontSize = 12.sp,
                                    color = VicePalette.MutedText
                                )
                                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                    Text(
                                        text = code.pc,
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = VicePalette.CoralSoft
                                    )
                                }
                            }
                        }
                        PlatformType.PHONE -> {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(8.dp))
                                    .background(VicePalette.Obsidian)
                                    .border(1.dp, VicePalette.Hairline, RoundedCornerShape(8.dp))
                                    .padding(horizontal = 12.dp, vertical = 10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "اتصل من هاتف الشخصية:",
                                    fontSize = 12.sp,
                                    color = VicePalette.MutedText
                                )
                                CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
                                    Text(
                                        text = code.phone,
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 14.sp,
                                        fontWeight = FontWeight.Bold,
                                        color = VicePalette.GoldAccent
                                    )
                                }
                            }
                        }
                    }

                    if (code.note != null) {
                        Text(
                            text = code.note,
                            fontSize = 12.sp,
                            color = VicePalette.MutedText
                        )
                    }
                }
            }
        }

        // Hidden Mysteries & Easter Eggs Section
        item {
            Column(
                modifier = Modifier.padding(top = 12.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                Text(
                    text = "الأسرار والألغاز الخفية في ليونيدا",
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    color = VicePalette.IvoryText
                )
                Text(
                    text = "مواقع سرية، إشارات إلى الأجزاء الكلاسيكية، وإحداثيات غامضة تم رصدها عبر التحليلات.",
                    fontSize = 13.sp,
                    color = VicePalette.MutedText
                )
            }
        }

        items(Gta6Repository.hiddenMysteries, key = { it.id }) { mystery ->
            val expanded = expandedMysteryId == mystery.id
            HairlineCard {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    MetadataLine(
                        primary = mystery.discoveryType,
                        secondary = mystery.coordinates
                    )
                    Text(
                        text = mystery.title,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = VicePalette.IvoryText
                    )
                    Text(
                        text = "الموقع: ${mystery.region}",
                        fontSize = 12.sp,
                        color = VicePalette.GoldAccent
                    )
                    Text(
                        text = mystery.summary,
                        fontSize = 13.sp,
                        lineHeight = 20.sp,
                        color = VicePalette.BodyText
                    )
                    TextButton(
                        onClick = {
                            expandedMysteryId = if (expanded) "" else mystery.id
                        },
                        contentPadding = PaddingValues(0.dp)
                    ) {
                        Text(
                            text = if (expanded) "إخفاء دليل الوصول" else "كشف دليل الوصول والسر",
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = VicePalette.CoralSoft
                        )
                    }
                    if (expanded) {
                        HorizontalDivider(color = VicePalette.Hairline)
                        Text(
                            text = mystery.clue,
                            fontSize = 13.sp,
                            lineHeight = 21.sp,
                            color = VicePalette.IvoryText
                        )
                    }
                }
            }
        }
    }
}
