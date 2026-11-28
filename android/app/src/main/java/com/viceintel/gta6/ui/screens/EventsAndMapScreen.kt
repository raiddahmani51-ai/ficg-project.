package com.viceintel.gta6.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.viceintel.gta6.data.Gta6Repository
import com.viceintel.gta6.data.TimelinePhase
import com.viceintel.gta6.ui.components.HairlineCard
import com.viceintel.gta6.ui.components.MetadataLine
import com.viceintel.gta6.ui.components.SegmentedFilterRow
import com.viceintel.gta6.ui.theme.VicePalette

@Composable
fun EventsAndMapScreen() {
    var selectedRegionId by remember { mutableStateOf(Gta6Repository.leonidaRegions.first().id) }
    var selectedPhase by remember { mutableStateOf(TimelinePhase.ALL) }

    val activeRegion = remember(selectedRegionId) {
        Gta6Repository.leonidaRegions.find { it.id == selectedRegionId }
            ?: Gta6Repository.leonidaRegions.first()
    }

    val filteredEvents = remember(selectedPhase) {
        Gta6Repository.timelineEvents.filter {
            selectedPhase == TimelinePhase.ALL || it.phase == selectedPhase
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(
                    text = "أطلس ولاية ليونيدا والخط الزمني",
                    fontSize = 24.sp,
                    fontWeight = FontWeight.Bold,
                    color = VicePalette.IvoryText
                )
                Text(
                    text = "استكشف الأقاليم الستة المؤكدة في عالم جي تي اي 6 وتابع السجل الزمني الكامل للأحداث من 2022 حتى 2026.",
                    fontSize = 13.sp,
                    lineHeight = 20.sp,
                    color = VicePalette.MutedText
                )
            }
        }

        // Region Selector
        item {
            SegmentedFilterRow(
                items = Gta6Repository.leonidaRegions,
                selectedItem = activeRegion,
                labelProvider = { it.nameAr },
                onSelect = { selectedRegionId = it.id }
            )
        }

        // Active Region Showcase Card
        item {
            HairlineCard {
                Image(
                    painter = painterResource(id = activeRegion.imageRes),
                    contentDescription = activeRegion.nameAr,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .fillMaxWidth()
                        .aspectRatio(4f / 3f)
                )
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    MetadataLine(
                        primary = activeRegion.biome,
                        secondary = activeRegion.coordinates,
                        primaryColor = VicePalette.GoldAccent
                    )
                    Column {
                        Text(
                            text = activeRegion.nameAr,
                            fontSize = 22.sp,
                            fontWeight = FontWeight.Bold,
                            color = VicePalette.IvoryText
                        )
                        Text(
                            text = activeRegion.nameEn,
                            fontFamily = FontFamily.Monospace,
                            fontSize = 12.sp,
                            color = VicePalette.MutedText
                        )
                    }
                    Text(
                        text = activeRegion.description,
                        fontSize = 14.sp,
                        lineHeight = 22.sp,
                        color = VicePalette.BodyText
                    )
                    Text(
                        text = "أبرز المعالم داخل الإقليم",
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = VicePalette.MutedText
                    )
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        activeRegion.landmarks.forEach { landmark ->
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.LocationOn,
                                    contentDescription = null,
                                    tint = VicePalette.CoralPrimary,
                                    modifier = Modifier.size(16.dp)
                                )
                                Text(
                                    text = landmark,
                                    fontSize = 13.sp,
                                    color = VicePalette.IvoryText
                                )
                            }
                        }
                    }
                    HorizontalDivider(color = VicePalette.Hairline)
                    Row(
                        verticalAlignment = Alignment.Top,
                        horizontalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Icon(
                            imageVector = Icons.Default.Explore,
                            contentDescription = null,
                            tint = VicePalette.GoldAccent,
                            modifier = Modifier.size(18.dp)
                        )
                        Text(
                            text = "معلومة خفية: ${activeRegion.secretNote}",
                            fontSize = 13.sp,
                            lineHeight = 20.sp,
                            color = VicePalette.BodyText
                        )
                    }
                }
            }
        }

        // Timeline Header & Filter
        item {
            Column(
                modifier = Modifier.padding(top = 8.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Text(
                    text = "الخط الزمني للأحداث والتحديثات",
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Bold,
                    color = VicePalette.IvoryText
                )
                SegmentedFilterRow(
                    items = TimelinePhase.entries,
                    selectedItem = selectedPhase,
                    labelProvider = { it.label },
                    onSelect = { selectedPhase = it }
                )
            }
        }

        // Timeline Events List
        itemsIndexed(filteredEvents, key = { _, item -> item.id }) { idx, event ->
            HairlineCard {
                Column(
                    modifier = Modifier.padding(16.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    Text(
                        text = "${(idx + 1).toString().padStart(2, '0')}. ${event.dateLabel} · ${event.phase.label}",
                        fontFamily = FontFamily.Monospace,
                        fontSize = 12.sp,
                        color = VicePalette.GoldAccent
                    )
                    Text(
                        text = event.title,
                        fontSize = 16.sp,
                        fontWeight = FontWeight.Bold,
                        color = VicePalette.IvoryText
                    )
                    Text(
                        text = event.description,
                        fontSize = 13.sp,
                        lineHeight = 21.sp,
                        color = VicePalette.BodyText
                    )
                    Text(
                        text = "الأثر: ${event.impact}",
                        fontSize = 12.sp,
                        color = VicePalette.CoralSoft
                    )
                }
            }
        }
    }
}
