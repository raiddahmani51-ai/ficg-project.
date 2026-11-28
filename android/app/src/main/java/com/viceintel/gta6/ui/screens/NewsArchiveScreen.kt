package com.viceintel.gta6.ui.screens

import androidx.compose.foundation.Image
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.viceintel.gta6.data.CredibilityFilter
import com.viceintel.gta6.data.DossierItem
import com.viceintel.gta6.data.Gta6Repository
import com.viceintel.gta6.data.NewsCategory
import com.viceintel.gta6.ui.components.HairlineCard
import com.viceintel.gta6.ui.components.MetadataLine
import com.viceintel.gta6.ui.components.SegmentedFilterRow
import com.viceintel.gta6.ui.components.ViceSearchBar
import com.viceintel.gta6.ui.theme.VicePalette

@Composable
fun NewsArchiveScreen(
    savedDossierIds: Set<String>,
    onToggleSaveDossier: (String) -> Unit,
    onOpenDossier: (DossierItem) -> Unit
) {
    var query by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf(NewsCategory.ALL) }
    var selectedCredibility by remember { mutableStateOf(CredibilityFilter.ALL) }

    val filtered = remember(query, selectedCategory, selectedCredibility) {
        val q = query.trim().lowercase()
        Gta6Repository.dossierItems.filter { item ->
            val matchCat = selectedCategory == NewsCategory.ALL || item.category == selectedCategory
            val matchCred =
                selectedCredibility == CredibilityFilter.ALL || item.credibility == selectedCredibility
            val matchQ = q.isEmpty() ||
                item.title.lowercase().contains(q) ||
                item.summary.lowercase().contains(q) ||
                item.keyFacts.any { it.lowercase().contains(q) }
            matchCat && matchCred && matchQ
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
                    text = "أرشيف الأخبار والتسريبات المحللة",
                    fontSize = 24.sp,
                    fontWeight = FontWeight.Bold,
                    color = VicePalette.IvoryText
                )
                Text(
                    text = "تصنيف دقيق يفصل بين البيانات الرسمية الصادرة عن روكستار وبين التسريبات التقنية الموثقة وتحليلات الخريطة.",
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
                placeholder = "ابحث في التسريبات أو الأخبار..."
            )
        }

        item {
            SegmentedFilterRow(
                items = NewsCategory.entries,
                selectedItem = selectedCategory,
                labelProvider = { it.label },
                onSelect = { selectedCategory = it }
            )
        }

        item {
            SegmentedFilterRow(
                items = CredibilityFilter.entries,
                selectedItem = selectedCredibility,
                labelProvider = { it.label },
                onSelect = { selectedCredibility = it },
                activeColor = VicePalette.HairlineStrong
            )
        }

        item {
            Text(
                text = "عرض ${filtered.size} من أصل ${Gta6Repository.dossierItems.size} ملفات موثقة",
                fontSize = 12.sp,
                color = VicePalette.MutedText
            )
        }

        if (filtered.isEmpty()) {
            item {
                HairlineCard {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        Text(
                            text = "لا توجد نتائج مطابقة لبحثك",
                            fontSize = 16.sp,
                            fontWeight = FontWeight.Bold,
                            color = VicePalette.IvoryText
                        )
                        Text(
                            text = "جرّب إزالة الفلاتر أو البحث بكلمة مثل ليونيدا أو أسلحة.",
                            fontSize = 13.sp,
                            color = VicePalette.MutedText
                        )
                    }
                }
            }
        } else {
            items(filtered, key = { it.id }) { item ->
                val isSaved = item.id in savedDossierIds
                HairlineCard(modifier = Modifier.clickable { onOpenDossier(item) }) {
                    Image(
                        painter = painterResource(id = item.imageRes),
                        contentDescription = item.title,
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
                            primary = item.category.label,
                            secondary = item.credibility.label,
                            tertiary = item.date
                        )
                        Text(
                            text = item.title,
                            fontSize = 17.sp,
                            lineHeight = 25.sp,
                            fontWeight = FontWeight.Bold,
                            color = VicePalette.IvoryText
                        )
                        Text(
                            text = item.summary,
                            fontSize = 13.sp,
                            lineHeight = 21.sp,
                            color = VicePalette.MutedText
                        )
                        HorizontalDivider(color = VicePalette.Hairline)
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(
                                text = "اقرأ الملف كاملاً",
                                fontSize = 13.sp,
                                fontWeight = FontWeight.SemiBold,
                                color = VicePalette.CoralSoft
                            )
                            IconButton(onClick = { onToggleSaveDossier(item.id) }) {
                                Icon(
                                    imageVector = if (isSaved) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                                    contentDescription = if (isSaved) "إزالة من المحفوظات" else "حفظ",
                                    tint = if (isSaved) VicePalette.CoralSoft else VicePalette.MutedText
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}
