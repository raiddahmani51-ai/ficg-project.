package com.viceintel.gta6.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.DeleteOutline
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.viceintel.gta6.data.DossierItem
import com.viceintel.gta6.data.Gta6Repository
import com.viceintel.gta6.data.SecretCodeItem
import com.viceintel.gta6.ui.components.HairlineCard
import com.viceintel.gta6.ui.components.MetadataLine
import com.viceintel.gta6.ui.theme.VicePalette

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun BookmarksSheet(
    open: Boolean,
    savedDossierIds: Set<String>,
    savedCodeIds: Set<String>,
    onRemoveDossier: (String) -> Unit,
    onRemoveCode: (String) -> Unit,
    onOpenDossier: (DossierItem) -> Unit,
    onCopyCode: (SecretCodeItem) -> Unit,
    onDismiss: () -> Unit
) {
    if (!open) return

    val savedDossiers = Gta6Repository.dossierItems.filter { it.id in savedDossierIds }
    val savedCodes = Gta6Repository.secretCodes.filter { it.id in savedCodeIds }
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
            verticalArrangement = Arrangement.spacedBy(16.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Column {
                    Text(
                        text = "ملف المحفوظات الشخصية",
                        fontSize = 19.sp,
                        fontWeight = FontWeight.Bold,
                        color = VicePalette.IvoryText
                    )
                    Text(
                        text = "الأخبار والتسريبات والأكواد المحفوظة للوصول السريع",
                        fontSize = 12.sp,
                        color = VicePalette.MutedText
                    )
                }
                IconButton(onClick = onDismiss) {
                    Icon(
                        imageVector = Icons.Default.Close,
                        contentDescription = "إغلاق",
                        tint = VicePalette.MutedText
                    )
                }
            }

            HorizontalDivider(color = VicePalette.Hairline)

            Text(
                text = "الأخبار والتسريبات المحفوظة (${savedDossiers.size})",
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = VicePalette.GoldAccent
            )

            if (savedDossiers.isEmpty()) {
                HairlineCard {
                    Text(
                        text = "لم تحفظ أي تقارير بعد. اضغط على أيقونة الحفظ داخل أي خبر لإضافته هنا.",
                        fontSize = 13.sp,
                        color = VicePalette.MutedText,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            } else {
                HairlineCard {
                    savedDossiers.forEachIndexed { idx, dossier ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .clickable {
                                    onDismiss()
                                    onOpenDossier(dossier)
                                }
                                .padding(14.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(
                                modifier = Modifier.weight(1f),
                                verticalArrangement = Arrangement.spacedBy(4.dp)
                            ) {
                                MetadataLine(
                                    primary = dossier.category.label,
                                    secondary = dossier.credibility.label
                                )
                                Text(
                                    text = dossier.title,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = VicePalette.IvoryText
                                )
                            }
                            IconButton(onClick = { onRemoveDossier(dossier.id) }) {
                                Icon(
                                    imageVector = Icons.Default.DeleteOutline,
                                    contentDescription = "إزالة",
                                    tint = VicePalette.MutedText
                                )
                            }
                        }
                        if (idx < savedDossiers.lastIndex) {
                            HorizontalDivider(color = VicePalette.Hairline)
                        }
                    }
                }
            }

            Text(
                text = "الأكواد السرية المحفوظة (${savedCodes.size})",
                fontSize = 13.sp,
                fontWeight = FontWeight.Bold,
                color = VicePalette.GoldAccent
            )

            if (savedCodes.isEmpty()) {
                HairlineCard {
                    Text(
                        text = "لا توجد أكواد محفوظة حالياً. تصفح قسم الأكواد السرية لحفظ رموزك المفضلة.",
                        fontSize = 13.sp,
                        color = VicePalette.MutedText,
                        modifier = Modifier.padding(16.dp)
                    )
                }
            } else {
                HairlineCard {
                    savedCodes.forEachIndexed { idx, code ->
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
                                Text(
                                    text = code.name,
                                    fontSize = 14.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    color = VicePalette.IvoryText
                                )
                                Text(
                                    text = "${code.pc} · ${code.phone}",
                                    fontFamily = FontFamily.Monospace,
                                    fontSize = 12.sp,
                                    color = VicePalette.MutedText
                                )
                            }
                            Row {
                                IconButton(onClick = { onCopyCode(code) }) {
                                    Icon(
                                        imageVector = Icons.Default.ContentCopy,
                                        contentDescription = "نسخ",
                                        tint = VicePalette.IvoryText
                                    )
                                }
                                IconButton(onClick = { onRemoveCode(code.id) }) {
                                    Icon(
                                        imageVector = Icons.Default.DeleteOutline,
                                        contentDescription = "إزالة",
                                        tint = VicePalette.MutedText
                                    )
                                }
                            }
                        }
                        if (idx < savedCodes.lastIndex) {
                            HorizontalDivider(color = VicePalette.Hairline)
                        }
                    }
                }
            }
        }
    }
}
