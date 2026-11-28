package com.viceintel.gta6.ui.components

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.viceintel.gta6.ui.theme.VicePalette

@Composable
fun HairlineCard(
    modifier: Modifier = Modifier,
    content: @Composable ColumnScope.() -> Unit
) {
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(14.dp),
        color = VicePalette.CardSurface,
        border = BorderStroke(1.dp, VicePalette.Hairline)
    ) {
        Column(content = content)
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun MetadataLine(
    primary: String,
    secondary: String,
    tertiary: String? = null,
    primaryColor: Color = VicePalette.CoralSoft
) {
    FlowRow(
        horizontalArrangement = Arrangement.spacedBy(6.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp)
    ) {
        Text(
            text = primary,
            fontSize = 12.sp,
            fontWeight = FontWeight.Medium,
            color = primaryColor
        )
        Text(text = "·", fontSize = 12.sp, color = VicePalette.MutedText)
        Text(text = secondary, fontSize = 12.sp, color = VicePalette.MutedText)
        if (tertiary != null) {
            Text(text = "·", fontSize = 12.sp, color = VicePalette.MutedText)
            Text(text = tertiary, fontSize = 12.sp, color = VicePalette.MutedText)
        }
    }
}

@Composable
fun <T> SegmentedFilterRow(
    items: List<T>,
    selectedItem: T,
    labelProvider: (T) -> String,
    onSelect: (T) -> Unit,
    activeColor: Color = VicePalette.CoralPrimary
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .horizontalScroll(rememberScrollState())
            .clip(RoundedCornerShape(10.dp))
            .background(VicePalette.CardSurface)
            .border(1.dp, VicePalette.Hairline, RoundedCornerShape(10.dp))
            .padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp)
    ) {
        items.forEach { item ->
            val selected = item == selectedItem
            Surface(
                onClick = { onSelect(item) },
                shape = RoundedCornerShape(8.dp),
                color = if (selected) activeColor else Color.Transparent,
                modifier = Modifier.heightIn(min = 36.dp)
            ) {
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                ) {
                    Text(
                        text = labelProvider(item),
                        fontSize = 12.sp,
                        fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        color = if (selected) Color.White else VicePalette.MutedText,
                        maxLines = 1
                    )
                }
            }
        }
    }
}

@Composable
fun ViceSearchBar(
    query: String,
    onQueryChange: (String) -> Unit,
    placeholder: String,
    modifier: Modifier = Modifier
) {
    Row(
        modifier = modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(10.dp))
            .background(VicePalette.CardSurface)
            .border(1.dp, VicePalette.HairlineStrong, RoundedCornerShape(10.dp))
            .padding(horizontal = 12.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Icon(
            imageVector = Icons.Default.Search,
            contentDescription = null,
            tint = VicePalette.MutedText
        )
        Box(modifier = Modifier.weight(1f)) {
            if (query.isEmpty()) {
                Text(
                    text = placeholder,
                    fontSize = 14.sp,
                    color = VicePalette.MutedText
                )
            }
            BasicTextField(
                value = query,
                onValueChange = onQueryChange,
                singleLine = true,
                textStyle = TextStyle(
                    color = VicePalette.IvoryText,
                    fontSize = 14.sp
                ),
                cursorBrush = SolidColor(VicePalette.CoralPrimary),
                modifier = Modifier.fillMaxWidth()
            )
        }
        if (query.isNotEmpty()) {
            IconButton(
                onClick = { onQueryChange("") },
                modifier = Modifier.padding(0.dp)
            ) {
                Icon(
                    imageVector = Icons.Default.Close,
                    contentDescription = "مسح البحث",
                    tint = VicePalette.MutedText
                )
            }
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ControllerKeyRow(buttons: List<String>) {
    // Controller inputs always read Left-to-Right regardless of Arabic RTL UI
    CompositionLocalProvider(LocalLayoutDirection provides LayoutDirection.Ltr) {
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(6.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.fillMaxWidth()
        ) {
            buttons.forEach { key ->
                Box(
                    contentAlignment = Alignment.Center,
                    modifier = Modifier
                        .widthIn(min = 32.dp)
                        .heightIn(min = 32.dp)
                        .clip(RoundedCornerShape(6.dp))
                        .background(VicePalette.Obsidian)
                        .border(1.dp, VicePalette.HairlineStrong, RoundedCornerShape(6.dp))
                        .padding(horizontal = 8.dp, vertical = 4.dp)
                ) {
                    Text(
                        text = key,
                        fontFamily = FontFamily.Monospace,
                        fontSize = 12.sp,
                        fontWeight = FontWeight.SemiBold,
                        color = VicePalette.IvoryText
                    )
                }
            }
        }
    }
}
