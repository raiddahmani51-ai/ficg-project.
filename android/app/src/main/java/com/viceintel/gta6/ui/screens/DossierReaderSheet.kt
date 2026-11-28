package com.viceintel.gta6.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.BookmarkBorder
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.viceintel.gta6.data.DossierItem
import com.viceintel.gta6.ui.components.MetadataLine
import com.viceintel.gta6.ui.theme.VicePalette

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DossierReaderSheet(
    item: DossierItem?,
    isSaved: Boolean,
    onToggleSave: (String) -> Unit,
    onCopySummary: (DossierItem) -> Unit,
    onDismiss: () -> Unit
) {
    if (item == null) return

    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        containerColor = VicePalette.SurfaceDark,
        contentColor = VicePalette.IvoryText
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 32.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                MetadataLine(
                    primary = item.category.label,
                    secondary = item.credibility.label,
                    tertiary = item.date
                )
                IconButton(onClick = onDismiss) {
                    Icon(
                        imageVector = Icons.Default.Close,
                        contentDescription = "إغلاق",
                        tint = VicePalette.MutedText
                    )
                }
            }

            Text(
                text = item.title,
                fontSize = 21.sp,
                lineHeight = 30.sp,
                fontWeight = FontWeight.Bold,
                color = VicePalette.IvoryText
            )

            Text(
                text = "المصدر: ${item.source} · ${item.readTime}",
                fontSize = 12.sp,
                color = VicePalette.MutedText
            )

            Image(
                painter = painterResource(id = item.imageRes),
                contentDescription = item.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxWidth()
                    .aspectRatio(16f / 9f)
                    .clip(RoundedCornerShape(12.dp))
            )

            Text(
                text = item.imageCaption,
                fontSize = 12.sp,
                color = VicePalette.MutedText
            )

            Text(
                text = item.summary,
                fontSize = 15.sp,
                lineHeight = 24.sp,
                fontWeight = FontWeight.Medium,
                color = VicePalette.IvoryText
            )

            HorizontalDivider(color = VicePalette.Hairline)

            Text(
                text = "أبرز النقاط المؤكدة في الملف",
                fontSize = 14.sp,
                fontWeight = FontWeight.Bold,
                color = VicePalette.GoldAccent
            )

            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                item.keyFacts.forEach { fact ->
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        verticalAlignment = Alignment.Top
                    ) {
                        Box(
                            modifier = Modifier
                                .padding(top = 7.dp)
                                .size(6.dp)
                                .clip(CircleShape)
                                .background(VicePalette.CoralPrimary)
                        )
                        Text(
                            text = fact,
                            fontSize = 14.sp,
                            lineHeight = 22.sp,
                            color = VicePalette.BodyText
                        )
                    }
                }
            }

            HorizontalDivider(color = VicePalette.Hairline)

            item.fullContent.forEach { paragraph ->
                Text(
                    text = paragraph,
                    fontSize = 15.sp,
                    lineHeight = 26.sp,
                    color = VicePalette.BodyText
                )
            }

            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                Button(
                    onClick = { onToggleSave(item.id) },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (isSaved) VicePalette.CoralPrimary else VicePalette.CardSurface,
                        contentColor = Color.White
                    ),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = if (isSaved) Icons.Default.Bookmark else Icons.Default.BookmarkBorder,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = if (isSaved) " محفوظ" else " حفظ التقرير",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }

                OutlinedButton(
                    onClick = { onCopySummary(item) },
                    border = BorderStroke(1.dp, VicePalette.HairlineStrong),
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = VicePalette.IvoryText),
                    shape = RoundedCornerShape(10.dp),
                    modifier = Modifier.weight(1f)
                ) {
                    Icon(
                        imageVector = Icons.Default.ContentCopy,
                        contentDescription = null,
                        modifier = Modifier.size(16.dp)
                    )
                    Text(
                        text = " نسخ الملخص",
                        fontSize = 13.sp,
                        fontWeight = FontWeight.SemiBold
                    )
                }
            }
        }
    }
}
