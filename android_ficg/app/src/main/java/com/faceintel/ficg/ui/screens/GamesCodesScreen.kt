package com.faceintel.ficg.ui.screens

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.model.GameCode
import com.faceintel.ficg.model.GameInfo
import com.faceintel.ficg.model.NewsArticle
import com.faceintel.ficg.model.SyncManifest
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun GamesCodesScreen(
    language: String,
    games: List<GameInfo>,
    news: List<NewsArticle>,
    codes: List<GameCode>,
    savedKeys: Set<String>,
    manifest: SyncManifest?,
    initialGameFilter: String,
    api: FicgApiClient,
    onToggleSaveOffline: (String) -> Unit,
    onSyncNow: () -> Unit
) {
    val s = getStrings(language)
    val context = LocalContext.current
    val coroutine = rememberCoroutineScope()

    var subTab by remember { mutableStateOf("news") }
    var selectedGame by remember(initialGameFilter) { mutableStateOf(initialGameFilter) }
    var searchQuery by remember { mutableStateOf("") }
    var onlySaved by remember { mutableStateOf(false) }
    var codePlatform by remember { mutableStateOf("ps5") }
    var copiedId by remember { mutableStateOf<String?>(null) }
    var readingArticle by remember { mutableStateOf<NewsArticle?>(null) }
    var translatedTitles by remember { mutableStateOf<Map<String, String>>(emptyMap()) }

    val filteredNews = remember(news, selectedGame, searchQuery, onlySaved, savedKeys) {
        val q = searchQuery.trim().lowercase()
        news.filter { n ->
            (selectedGame == "all" || n.gameId == selectedGame) &&
                (!onlySaved || savedKeys.contains("news:${n.id}")) &&
                (q.isEmpty() || n.title.lowercase().contains(q) || n.summary.lowercase().contains(q))
        }
    }

    val filteredCodes = remember(codes, selectedGame, searchQuery, onlySaved, savedKeys) {
        val q = searchQuery.trim().lowercase()
        codes.filter { c ->
            (selectedGame == "all" || c.gameId == selectedGame) &&
                (!onlySaved || savedKeys.contains("code:${c.id}")) &&
                (q.isEmpty() || c.title.lowercase().contains(q) || c.effect.lowercase().contains(q) || c.pcCode.lowercase().contains(q))
        }
    }

    Column(modifier = Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(10.dp))

        // Offline Bundle Status + Sync Button
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column {
                Text(manifest?.releaseLabel ?: "FICG Offline Bundle", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = FicgPink)
                Text("${s.savedOffline}: ${savedKeys.size}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                FilterChip(
                    selected = onlySaved,
                    onClick = { onlySaved = !onlySaved },
                    label = { Text(s.savedOffline, fontSize = 11.sp) }
                )
                OutlinedButton(
                    onClick = onSyncNow,
                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                ) {
                    Icon(Icons.Default.Refresh, contentDescription = null, modifier = Modifier.size(16.dp))
                    Spacer(Modifier.width(4.dp))
                    Text(s.syncNow, fontSize = 11.sp)
                }
            }
        }

        Spacer(Modifier.height(8.dp))

        OutlinedTextField(
            value = searchQuery,
            onValueChange = { searchQuery = it },
            leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
            placeholder = { Text(s.searchOffline, fontSize = 13.sp) },
            singleLine = true,
            modifier = Modifier.fillMaxWidth()
        )

        Spacer(Modifier.height(8.dp))

        // News vs Codes + GTA 6 shortcut
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            FilterChip(
                selected = subTab == "news",
                onClick = { subTab = "news" },
                label = { Text("${s.newsTab} (${filteredNews.size})", fontSize = 12.sp) },
                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
            )
            FilterChip(
                selected = subTab == "codes",
                onClick = { subTab = "codes" },
                label = { Text("${s.codesTab} (${filteredCodes.size})", fontSize = 12.sp) },
                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
            )
            FilterChip(
                selected = selectedGame == "gta6",
                onClick = { selectedGame = if (selectedGame == "gta6") "all" else "gta6" },
                label = { Text(s.gta6Only, fontSize = 12.sp) },
                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPurple, selectedLabelColor = Color.White)
            )
        }

        // Game Category Strip
        LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(vertical = 6.dp)) {
            item {
                FilterChip(
                    selected = selectedGame == "all",
                    onClick = { selectedGame = "all" },
                    label = { Text(s.allGames, fontSize = 11.sp) }
                )
            }
            items(games) { g ->
                FilterChip(
                    selected = selectedGame == g.id,
                    onClick = { selectedGame = g.id },
                    label = { Text(g.name, fontSize = 11.sp) }
                )
            }
        }

        if (subTab == "news") {
            LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                items(filteredNews, key = { it.id }) { article ->
                    val isSaved = savedKeys.contains("news:${article.id}")
                    val translatedTitle = translatedTitles[article.id]
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surface,
                        modifier = Modifier
                            .fillMaxWidth()
                            .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(14.dp))
                            .clickable { readingArticle = article }
                    ) {
                        Column {
                            if (article.imageUrl.isNotBlank()) {
                                AsyncImage(
                                    model = article.imageUrl,
                                    contentDescription = article.title,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxWidth().height(150.dp).clip(RoundedCornerShape(topStart = 14.dp, topEnd = 14.dp))
                                )
                            }
                            Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text("${article.gameId.uppercase()} · ${article.category} · ${article.publishedAt}", fontSize = 11.sp, color = FicgPink)
                                Text(translatedTitle ?: article.title, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                                Text(article.summary, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 3)
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween
                                ) {
                                    TextButton(onClick = {
                                        if (translatedTitle != null) {
                                            translatedTitles = translatedTitles - article.id
                                        } else {
                                            coroutine.launch {
                                                val tr = runCatching { api.translateText(article.title, language) }.getOrNull()
                                                if (tr != null) translatedTitles = translatedTitles + (article.id to tr)
                                            }
                                        }
                                    }) {
                                        Icon(Icons.Default.Info, contentDescription = null, modifier = Modifier.size(16.dp))
                                        Spacer(Modifier.width(4.dp))
                                        Text(if (translatedTitle != null) s.showOriginal else s.translate, fontSize = 12.sp)
                                    }
                                    IconButton(onClick = { onToggleSaveOffline("news:${article.id}") }) {
                                        Icon(
                                            if (isSaved) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                            contentDescription = s.savedOffline,
                                            tint = if (isSaved) FicgPink else MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }
        } else {
            // Platform selector for Game Codes
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(bottom = 8.dp)) {
                listOf("ps5" to "PS5", "xbox" to "Xbox", "pc" to "PC", "mobile" to "Mobile").forEach { (id, label) ->
                    FilterChip(
                        selected = codePlatform == id,
                        onClick = { codePlatform = id },
                        label = { Text(label, fontSize = 11.sp) },
                        colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPurple, selectedLabelColor = Color.White)
                    )
                }
            }

            LazyColumn(verticalArrangement = Arrangement.spacedBy(12.dp), contentPadding = PaddingValues(bottom = 24.dp)) {
                items(filteredCodes, key = { it.id }) { code ->
                    val isSaved = savedKeys.contains("code:${code.id}")
                    val displayValue = when (codePlatform) {
                        "ps5" -> code.ps5.joinToString("  ")
                        "xbox" -> code.xbox.joinToString("  ")
                        "pc" -> code.pcCode
                        else -> code.mobileCode
                    }
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surface,
                        modifier = Modifier
                            .fillMaxWidth()
                            .border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(14.dp))
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("${code.gameId.uppercase()} · ${code.status}", fontSize = 11.sp, color = FicgGold)
                                    Text(code.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                }
                                Row {
                                    IconButton(onClick = { onToggleSaveOffline("code:${code.id}") }) {
                                        Icon(
                                            if (isSaved) Icons.Default.Favorite else Icons.Default.FavoriteBorder,
                                            contentDescription = null,
                                            tint = if (isSaved) FicgPink else MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    TextButton(onClick = {
                                        val cm = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
                                        cm.setPrimaryClip(ClipData.newPlainText(code.title, displayValue))
                                        copiedId = code.id
                                    }) {
                                        Text(if (copiedId == code.id) s.copied else s.copy, color = FicgPink, fontSize = 12.sp)
                                    }
                                }
                            }
                            Text(code.effect, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = FicgBlack,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Text(
                                    text = displayValue,
                                    fontFamily = FontFamily.Monospace,
                                    fontWeight = FontWeight.Bold,
                                    color = FicgPink,
                                    fontSize = 13.sp,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                            code.note?.let {
                                Text(it, fontSize = 11.sp, color = FicgMuted)
                            }
                        }
                    }
                }
            }
        }
    }

    readingArticle?.let { article ->
        AlertDialog(
            onDismissRequest = { readingArticle = null },
            title = { Text(article.title, fontWeight = FontWeight.Bold, fontSize = 16.sp) },
            text = {
                LazyColumn(modifier = Modifier.heightIn(max = 360.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        Text("${article.source} · ${article.publishedAt}", fontSize = 11.sp, color = FicgPink)
                        Spacer(Modifier.height(6.dp))
                        Text(article.summary, fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                    }
                    items(article.fullContent) { paragraph ->
                        Text(paragraph, fontSize = 13.sp, lineHeight = 20.sp)
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { readingArticle = null }) { Text("✕") }
            }
        )
    }
}
