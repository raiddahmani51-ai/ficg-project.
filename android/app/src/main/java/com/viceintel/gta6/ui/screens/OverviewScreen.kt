package com.viceintel.gta6.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowForward
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.viceintel.gta6.data.AppSection
import com.viceintel.gta6.data.DossierItem
import com.viceintel.gta6.data.Gta6Repository
import com.viceintel.gta6.data.SecretCodeItem
import com.viceintel.gta6.ui.components.HairlineCard
import com.viceintel.gta6.ui.components.MetadataLine
import com.viceintel.gta6.ui.theme.VicePalette

@Composable
fun OverviewScreen(
    savedDossierIds: Set<String>,
    onToggleSaveDossier: (String) -> Unit,
    onOpenDossier: (DossierItem) -> Unit,
    onNavigate: (AppSection) -> Unit,
    onCopyCode: (SecretCodeItem) -> Unit
) {
    val leadStory = Gta6Repository.dossierItems.first()
    val secondaryStories = Gta6Repository.dossierItems.drop(1).take(3)
    val recentEvents = Gta6Repository.timelineEvents.takeLast(3).reversed()
    val featuredCodes = Gta6Repository.secretCodes.take(4)
    var copiedId by remember { mutableStateOf<String?>(null) }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(20.dp)
    ) {
        // Editorial Hero Block
        item {
            Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Text(
                    text = "أرشيف ليونيدا الشامل · تحديثات 2026",
                    fontSize = 12.sp,
                    fontWeight = FontWeight.Medium,
                    color = VicePalette.GoldAccent
                )
                Text(
                    text = "كل تسريبات وأخبار جي تي اي 6 والأكواد السرية في ملف واحد",
                    fontSize = 26.sp,
                    lineHeight = 34.sp,
                    fontWeight = FontWeight.Bold,
                    color = VicePalette.IvoryText
                )
                Text(
                    text = "منصة عربية متخصصة توثّق الأخبار الرسمية من روكستار، تحلّل التسريبات التقنية، تستعرض خريطة ولاية ليونيدا، وتجمع الأكواد السرية لكل المنصات.",
                    fontSize = 14.sp,
                    lineHeight = 22.sp,
                    color = VicePalette.MutedText
                )

                Row(
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Button(
                        onClick = { onNavigate(AppSection.NEWS) },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = VicePalette.CoralPrimary,
                            contentColor = Color.White
                        ),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(
                            text = "الأخبار والتسريبات",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1
                        )
                    }
                    OutlinedButton(
                        onClick = { onNavigate(AppSection.CODES) },
                        border = BorderStroke(1.dp, VicePalette.HairlineStrong),
                        colors = ButtonDefaults.outlinedButtonColors(
                            contentColor = VicePalette.IvoryText
                        ),
                        shape = RoundedCornerShape(10.dp),
                        modifier = Modifier.weight(1f)
                    ) {
                        Text(
                            text = "الأكواد السرية",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            maxLines = 1
                        )
                    }
                }

                // Hero Artwork with Scrim & Caption
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(16f / 9f)
                        .clip(RoundedCornerShape(16.dp))
                        .border(1.dp, VicePalette.Hairline, RoundedCornerShape(16.dp))
                ) {
                    Image(
                        painter = painterResource(id = Gta6Repository.HERO_IMAGE_RES),
                        contentDescription = Gta6Repository.HERO_CAPTION,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize()
                    )
                    Box(
                        modifier = Modifier
                            .fillMaxSize()
                            .background(
                                Brush.verticalGradient(
                                    colors = listOf(
                                        Color.Transparent,
                                        VicePalette.Obsidian.copy(alpha = 0.88f)
                                    )
                                )
                            )
                    )
                    Text(
                        text = Gta6Repository.HERO_CAPTION,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.Medium,
                        color = VicePalette.IvoryText,
                        modifier = Modifier
                            .align(Alignment.BottomStart)
                            .padding(14.dp)
                    )
                }
            }
        }

        // 2x2 Quantitative Strip
        item {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(12.dp))
                    .border(1.dp, VicePalette.Hairline, RoundedCornerShape(12.dp))
                    .background(VicePalette.SurfaceDark)
            ) {
                Row(modifier = Modifier.fillMaxWidth()) {
                    KpiCell(
                        value = "90+",
                        label = "مقطع تسريب محلل وموثق",
                        modifier = Modifier.weight(1f)
                    )
                    Box(
                        modifier = Modifier
                            .size(width = 1.dp, height = 74.dp)
                            .background(VicePalette.Hairline)
                    )
                    KpiCell(
                        value = "${Gta6Repository.leonidaRegions.size}",
                        label = "أقاليم كبرى في ليونيدا",
                        modifier = Modifier.weight(1f)
                    )
                }
                HorizontalDivider(color = VicePalette.Hairline)
                Row(modifier = Modifier.fillMaxWidth()) {
                    KpiCell(
                        value = "${Gta6Repository.secretCodes.size}",
                        label = "كود سري لـ PS5 وXbox وPC",
                        modifier = Modifier.weight(1f)
                    )
                    Box(
                        modifier = Modifier
                            .size(width = 1.dp, height = 74.dp)
                            .background(VicePalette.Hairline)
                    )
                    KpiCell(
                        value = "2026",
                        label = "تغطية مستمرة للإطلاق والأحداث",
                        valueColor = VicePalette.CoralSoft,
                        modifier = Modifier.weight(1f)
                    )
                }
            }
        }

        // Lead Story
        item {
            SectionHeaderRow(
                title = "الملف الرئيسي",
                actionLabel = "كل الأخبار",
                onAction = { onNavigate(AppSection.NEWS) }
            )
            Spacer(modifier = Modifier.height(10.dp))
            HairlineCard(modifier = Modifier.clickable { onOpenDossier(leadStory) }) {
                Image(
                    painter = painterResource(id = leadStory.imageRes),
                    contentDescription = leadStory.title,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(16f / 9f)
                )
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    MetadataLine(
                        primary = leadStory.category.label,
                        secondary = leadStory.credibility.label,
                        tertiary = leadStory.date
                    )
                    Text(
                        text = leadStory.title,
                        fontSize = 18.sp,
                        lineHeight = 26.sp,
                        fontWeight = FontWeight.Bold,
                        color = VicePalette.IvoryText
                    )
                    Text(
                        text = leadStory.summary,
                        fontSize = 14.sp,
                        lineHeight = 22.sp,
                        color = VicePalette.BodyText
                    )
                    HorizontalDivider(color = VicePalette.Hairline)
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "اقرأ التحليل الكامل",
                            fontSize = 13.sp,
                            fontWeight = FontWeight.SemiBold,
                            color = VicePalette.CoralSoft
                        )
                        val isSaved = leadStory.id in savedDossierIds
                        IconButton(onClick = { onToggleSaveDossier(leadStory.id) }) {
                            Icon(
                                imageVector = if (isSaved) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                                contentDescription = "حفظ",
                                tint = if (isSaved) VicePalette.CoralSoft else VicePalette.MutedText
                            )
                        }
                    }
                }
            }
        }

        // Secondary Stories
        item {
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                secondaryStories.forEach { story ->
                    HairlineCard(modifier = Modifier.clickable { onOpenDossier(story) }) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Image(
                                painter = painterResource(id = story.imageRes),
                                contentDescription = story.title,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier
                                    .size(92.dp)
                                    .clip(RoundedCornerShape(10.dp))
                            )
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                MetadataLine(
                                    primary = story.category.label,
                                    secondary = story.credibility.label
                                )
                                Text(
                                    text = story.title,
                                    fontSize = 14.sp,
                                    lineHeight = 20.sp,
                                    fontWeight = FontWeight.Bold,
                                    color = VicePalette.IvoryText,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis
                                )
                            }
                        }
                    }
                }
            }
        }

        // Recent Timeline Events Preview
        item {
            SectionHeaderRow(
                title = "أحدث المحطات والأحداث",
                actionLabel = "الخريطة والجدول",
                onAction = { onNavigate(AppSection.EVENTS) }
            )
            Spacer(modifier = Modifier.height(10.dp))
            HairlineCard {
                recentEvents.forEachIndexed { idx, ev ->
                    Column(
                        modifier = Modifier.padding(16.dp),
                        verticalArrangement = Arrangement.spacedBy(4.dp)
                    ) {
                        Text(
                            text = "${ev.dateLabel} · ${ev.phase.label}",
                            fontSize = 12.sp,
                            fontFamily = FontFamily.Monospace,
                            color = VicePalette.GoldAccent
                        )
                        Text(
                            text = ev.title,
                            fontSize = 15.sp,
                            fontWeight = FontWeight.Bold,
                            color = VicePalette.IvoryText
                        )
                        Text(
                            text = ev.description,
                            fontSize = 13.sp,
                            lineHeight = 20.sp,
                            color = VicePalette.MutedText
                        )
                    }
                    if (idx < recentEvents.lastIndex) {
                        HorizontalDivider(color = VicePalette.Hairline)
                    }
                }
            }
        }

        // Quick Secret Codes Preview
        item {
            SectionHeaderRow(
                title = "أشهر الأكواد السرية السريعة",
                actionLabel = "جميع الأكواد",
                onAction = { onNavigate(AppSection.CODES) }
            )
            Spacer(modifier = Modifier.height(10.dp))
            HairlineCard {
                featuredCodes.forEachIndexed { idx, code ->
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(14.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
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
                                fontSize = 14.sp,
                                fontWeight = FontWeight.Bold,
                                color = VicePalette.IvoryText
                            )
                            Text(
                                text = code.pc,
                                fontFamily = FontFamily.Monospace,
                                fontSize = 12.sp,
                                color = VicePalette.CoralSoft
                            )
                        }
                        Surface(
                            onClick = {
                                onCopyCode(code)
                                copiedId = code.id
                            },
                            shape = RoundedCornerShape(8.dp),
                            color = VicePalette.Obsidian,
                            border = BorderStroke(1.dp, VicePalette.HairlineStrong)
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                Icon(
                                    imageVector = if (copiedId == code.id) Icons.Default.Check else Icons.Default.ContentCopy,
                                    contentDescription = "نسخ",
                                    tint = if (copiedId == code.id) VicePalette.EmeraldSuccess else VicePalette.IvoryText,
                                    modifier = Modifier.size(14.dp)
                                )
                                Text(
                                    text = if (copiedId == code.id) "تم" else "نسخ",
                                    fontSize = 12.sp,
                                    color = VicePalette.IvoryText
                                )
                            }
                        }
                    }
                    if (idx < featuredCodes.lastIndex) {
                        HorizontalDivider(color = VicePalette.Hairline)
                    }
                }
            }
        }
    }
}

@Composable
private fun KpiCell(
    value: String,
    label: String,
    valueColor: Color = VicePalette.IvoryText,
    modifier: Modifier = Modifier
) {
    Column(
        modifier = modifier.padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        Text(
            text = value,
            fontFamily = FontFamily.Monospace,
            fontSize = 20.sp,
            fontWeight = FontWeight.Bold,
            color = valueColor
        )
        Text(
            text = label,
            fontSize = 12.sp,
            color = VicePalette.MutedText,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
    }
}

@Composable
private fun SectionHeaderRow(
    title: String,
    actionLabel: String,
    onAction: () -> Unit
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.SpaceBetween,
        verticalAlignment = Alignment.CenterVertically
    ) {
        Text(
            text = title,
            fontSize = 19.sp,
            fontWeight = FontWeight.Bold,
            color = VicePalette.IvoryText
        )
        TextButton(onClick = onAction) {
            Text(
                text = actionLabel,
                fontSize = 12.sp,
                fontWeight = FontWeight.SemiBold,
                color = VicePalette.CoralSoft
            )
            Spacer(modifier = Modifier.size(4.dp))
            Icon(
                imageVector = Icons.AutoMirrored.Filled.ArrowForward,
                contentDescription = null,
                tint = VicePalette.CoralSoft,
                modifier = Modifier.size(14.dp)
            )
        }
    }
}
