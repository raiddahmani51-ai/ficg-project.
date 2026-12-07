package com.faceintel.ficg.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.*
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.faceintel.ficg.ui.theme.*

@Composable
fun FicgBrandLogo(modifier: Modifier = Modifier) {
    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp)
    ) {
        Canvas(modifier = Modifier.size(width = 40.dp, height = 34.dp)) {
            val w = size.width
            val h = size.height

            // Tilted Golden Crown
            rotate(degrees = -10f, pivot = Offset(w * 0.48f, h * 0.24f)) {
                val crownPath = Path().apply {
                    moveTo(w * 0.28f, h * 0.34f)
                    lineTo(w * 0.34f, h * 0.10f)
                    lineTo(w * 0.48f, h * 0.23f)
                    lineTo(w * 0.62f, h * 0.08f)
                    lineTo(w * 0.68f, h * 0.34f)
                    close()
                }
                drawPath(
                    path = crownPath,
                    brush = Brush.linearGradient(listOf(Color(0xFFFDE047), FicgGold))
                )
            }

            // Gamepad Body
            drawRoundRect(
                brush = Brush.linearGradient(listOf(FicgPink, FicgPurpleGlow, FicgViolet)),
                topLeft = Offset(w * 0.08f, h * 0.36f),
                size = Size(w * 0.84f, h * 0.52f),
                cornerRadius = CornerRadius(18f, 18f)
            )
            // Left D-Pad
            drawRect(
                color = Color(0xFF1A0F30),
                topLeft = Offset(w * 0.25f, h * 0.50f),
                size = Size(w * 0.06f, h * 0.22f)
            )
            drawRect(
                color = Color(0xFF1A0F30),
                topLeft = Offset(w * 0.19f, h * 0.57f),
                size = Size(w * 0.18f, h * 0.08f)
            )
            // Right Face Buttons
            drawCircle(Color(0xFFFDE047), radius = 2.6f, center = Offset(w * 0.72f, h * 0.52f))
            drawCircle(Color(0xFF67E8F9), radius = 2.6f, center = Offset(w * 0.78f, h * 0.60f))
            drawCircle(Color(0xFFF472B6), radius = 2.6f, center = Offset(w * 0.66f, h * 0.60f))
            drawCircle(Color(0xFFA7F3D0), radius = 2.6f, center = Offset(w * 0.72f, h * 0.68f))
        }

        Column(verticalArrangement = Arrangement.spacedBy(0.dp)) {
            Text(
                text = "FICG",
                style = TextStyle(
                    brush = Brush.horizontalGradient(listOf(FicgPink, FicgPurpleGlow, Color(0xFF818CF8))),
                    fontSize = 20.sp,
                    fontWeight = FontWeight.Black,
                    fontStyle = FontStyle.Italic
                )
            )
            Text(
                text = "Face Intel Community Gaming",
                fontSize = 9.sp,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1
            )
        }
    }
}
