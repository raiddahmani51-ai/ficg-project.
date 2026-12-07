package com.faceintel.ficg.ui.screens

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.OpenInNew
import androidx.compose.material.icons.filled.Send
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil.compose.AsyncImage
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.*
import com.faceintel.ficg.ui.components.UserBadgesRow
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun ExploreKnowledgeScreen(
    language: String,
    user: UserProfile?,
    games: List<GameInfo>,
    api: FicgApiClient,
    onNavigateToAuth: () -> Unit,
    onOpenReels: () -> Unit
) {
    val s = getStrings(language)
    val extra = getExtraStrings(language)
    val context = LocalContext.current
    val coroutine = rememberCoroutineScope()

    var subTab by remember { mutableStateOf("explore") }
    var explore by remember { mutableStateOf<ExplorePayload?>(null) }
    var gamification by remember { mutableStateOf<GamificationOverview?>(null) }
    var knowledge by remember { mutableStateOf<KnowledgeHubPayload?>(null) }

    var guideTitle by remember { mutableStateOf("") }
    var guideContent by remember { mutableStateOf("") }
    var notice by remember { mutableStateOf("") }
    var loadError by remember { mutableStateOf("") }

    // AI Chat
    var aiMessages by remember {
        mutableStateOf(listOf(AiChatMessage("model", extra.aiWelcomePrompt)))
    }
    var aiInput by remember { mutableStateOf("") }
    var aiLoading by remember { mutableStateOf(false) }

    fun loadAll() {
        coroutine.launch {
            loadError = ""
            runCatching { api.fetchExplore() }
                .onSuccess { explore = it }
                .onFailure { err ->
                    val code = if (err is ApiException) err.errorCode else (err.message ?: "")
                    loadError = translateErrorCode(code, language)
                }
            runCatching { api.fetchKnowledgeHub() }
                .onSuccess { knowledge = it }
                .onFailure { err ->
                    if (loadError.isBlank()) {
                        val code = if (err is ApiException) err.errorCode else (err.message ?: "")
                        loadError = translateErrorCode(code, language)
                    }
                }
            if (user != null) {
                runCatching { api.fetchGamificationOverview() }.onSuccess { gamification = it }
            }
        }
    }

    LaunchedEffect(user?.id) {
        loadAll()
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                items(
                    listOf(
                        "explore" to extra.navExplore,
                        "xp" to extra.xpLevelTitle,
                        "knowledge" to extra.guidesTitle,
                        "ai" to extra.navAiAssistant
                    )
                ) { (code, lbl) ->
                    FilterChip(
                        selected = subTab == code,
                        onClick = { subTab = code },
                        label = { Text(lbl, fontSize = 11.sp, fontWeight = FontWeight.SemiBold) },
                        colors = FilterChipDefaults.filterChipColors(
                            selectedContainerColor = FicgPurple,
                            selectedLabelColor = Color.White
                        )
                    )
                }
            }
        }

        if (notice.isNotBlank()) {
            item {
                Surface(shape = RoundedCornerShape(10.dp), color = FicgGreen.copy(alpha = 0.16f), modifier = Modifier.fillMaxWidth().clickable { notice = "" }) {
                    Text(notice, color = FicgGreen, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
                }
            }
        }

        if (loadError.isNotBlank()) {
            item {
                Surface(shape = RoundedCornerShape(10.dp), color = FicgRose.copy(alpha = 0.16f), modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(loadError, color = FicgRose, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        TextButton(onClick = { loadAll() }) { Text(s.retryLabel, fontSize = 11.sp) }
                    }
                }
            }
        }

        when (subTab) {
            "explore" -> {
                explore?.let { ex ->
                    if (ex.trendingHashtags.isNotEmpty()) {
                        item {
                            Text(s.trending, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Spacer(Modifier.height(6.dp))
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                items(ex.trendingHashtags, key = { it.tag }) { tag ->
                                    AssistChip(onClick = onOpenReels, label = { Text("#${tag.tag} (${tag.count})") })
                                }
                            }
                        }
                    }

                    items(ex.creators, key = { it.id }) { cr ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(14.dp))
                        ) {
                            Row(
                                modifier = Modifier.padding(12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Column {
                                    Text(cr.displayName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    Text("@${cr.username} · ${cr.followersCount} ${s.followersLabel}", fontSize = 11.sp, color = FicgMuted)
                                    UserBadgesRow(isVip = cr.isVip, platforms = emptyList(), level = cr.level, language = language)
                                }
                            }
                        }
                    }
                }
            }

            "xp" -> {
                if (user == null) {
                    item {
                        Button(onClick = onNavigateToAuth, colors = ButtonDefaults.buttonColors(containerColor = FicgPink)) {
                            Text(s.loginTitle)
                        }
                    }
                } else {
                    gamification?.let { g ->
                        item {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().border(1.dp, FicgGold.copy(alpha = 0.45f), RoundedCornerShape(16.dp))
                            ) {
                                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text("Lv.${g.level} · ${g.xp} XP · 🔥 ${g.dailyStreak}d", fontWeight = FontWeight.Bold, fontSize = 16.sp, color = FicgGold)
                                    Button(
                                        enabled = !g.claimedToday,
                                        onClick = {
                                            coroutine.launch {
                                                runCatching { api.claimDailyStreak() }.onSuccess { (xp, lvl) ->
                                                    notice = "Lv.$lvl ($xp XP)"
                                                    loadAll()
                                                }
                                            }
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Text(if (g.claimedToday) "✓" else extra.dailyClaimBtn)
                                    }
                                }
                            }
                        }

                        items(g.quests, key = { it.id }) { q ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(12.dp))
                            ) {
                                Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
                                    Text(q.title, fontSize = 13.sp, modifier = Modifier.weight(1f))
                                    Text("${q.progress}/${q.targetCount} (+${q.xpReward} XP)", fontSize = 12.sp, color = if (q.completed) FicgGreen else FicgPurpleGlow)
                                }
                            }
                        }

                        items(g.challenges, key = { it.id }) { ch ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().border(1.dp, FicgPink.copy(alpha = 0.25f), RoundedCornerShape(12.dp))
                            ) {
                                Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(ch.title, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text("🏅 ${ch.rewardBadge} · ${ch.entriesCount}", fontSize = 11.sp, color = FicgGold)
                                    }
                                    Button(
                                        enabled = !ch.joined,
                                        onClick = {
                                            coroutine.launch { runCatching { api.enterChallenge(ch.id) }.onSuccess { loadAll() } }
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = FicgPink)
                                    ) { Text(if (ch.joined) "✓" else s.accept, fontSize = 11.sp) }
                                }
                            }
                        }

                        items(g.cosmetics, key = { it.id }) { co ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(12.dp))
                            ) {
                                Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(co.name, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text("Lv.${co.minLevel} ${if (co.vipRequired) "· VIP" else ""}", fontSize = 11.sp, color = FicgMuted)
                                    }
                                    Button(
                                        enabled = co.unlocked && !co.equipped,
                                        onClick = {
                                            coroutine.launch { runCatching { api.equipCosmetic(co.id) }.onSuccess { loadAll() } }
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = if (co.equipped) FicgGreen else FicgPurple)
                                    ) { Text(if (co.equipped) "✓" else "Equip", fontSize = 11.sp) }
                                }
                            }
                        }
                    }
                }
            }

            "knowledge" -> {
                knowledge?.let { kn ->
                    if (kn.releases.isNotEmpty()) {
                        item { Text(extra.calendarTitle, fontWeight = FontWeight.Bold, fontSize = 15.sp) }
                        items(kn.releases, key = { it.id }) { rel ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(12.dp))
                            ) {
                                Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(rel.gameName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text("${rel.releaseDate} · ${rel.platforms}", fontSize = 11.sp, color = FicgPurpleGlow)
                                    }
                                    OutlinedButton(onClick = {
                                        if (user == null) { onNavigateToAuth(); return@OutlinedButton }
                                        coroutine.launch { runCatching { api.toggleWishlist(rel.id) }.onSuccess { loadAll() } }
                                    }) {
                                        Text(if (rel.wishlisted) "★" else "☆", color = FicgGold)
                                    }
                                }
                            }
                        }
                    }

                    if (kn.trivia.isNotEmpty()) {
                        item { Text(extra.triviaTitle, fontWeight = FontWeight.Bold, fontSize = 15.sp) }
                        items(kn.trivia, key = { it.id }) { tr ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().border(1.dp, FicgGold.copy(alpha = 0.25f), RoundedCornerShape(12.dp))
                            ) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(tr.question, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    tr.options.forEachIndexed { idx, opt ->
                                        OutlinedButton(
                                            onClick = {
                                                if (user == null) { onNavigateToAuth(); return@OutlinedButton }
                                                coroutine.launch {
                                                    runCatching { api.answerTrivia(tr.id, idx) }.onSuccess { ok ->
                                                        notice = if (ok) "+${tr.xpReward} XP!" else "Try again"
                                                    }
                                                }
                                            },
                                            modifier = Modifier.fillMaxWidth()
                                        ) { Text(opt, fontSize = 12.sp) }
                                    }
                                }
                            }
                        }
                    }

                    if (kn.serverStatuses.isNotEmpty()) {
                        item { Text(extra.serverStatusTitle, fontWeight = FontWeight.Bold, fontSize = 15.sp) }
                        items(kn.serverStatuses, key = { it.gameName }) { st ->
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().clickable {
                                    runCatching {
                                        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(st.officialUrl)))
                                    }
                                }
                            ) {
                                Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(st.gameName, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text(st.note, fontSize = 11.sp, color = FicgMuted)
                                    }
                                    Icon(Icons.Default.OpenInNew, contentDescription = null, tint = FicgPurpleGlow)
                                }
                            }
                        }
                    }

                    item {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.3f), RoundedCornerShape(14.dp))
                        ) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Text(extra.guidesTitle, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                OutlinedTextField(value = guideTitle, onValueChange = { guideTitle = it }, label = { Text("Title", fontSize = 11.sp) }, modifier = Modifier.fillMaxWidth())
                                OutlinedTextField(value = guideContent, onValueChange = { guideContent = it }, label = { Text("Guide", fontSize = 11.sp) }, modifier = Modifier.fillMaxWidth())
                                Button(
                                    onClick = {
                                        if (user == null) { onNavigateToAuth(); return@Button }
                                        if (guideTitle.trim().length < 3 || guideContent.trim().length < 5) return@Button
                                        coroutine.launch {
                                            runCatching { api.createGuide(games.firstOrNull()?.id ?: "gta6", guideTitle.trim(), guideContent.trim()) }
                                                .onSuccess { guideTitle = ""; guideContent = ""; loadAll() }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text(s.publishPost) }
                            }
                        }
                    }

                    items(kn.guides, key = { it.id }) { gd ->
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(gd.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                Text(gd.authorName, fontSize = 11.sp, color = FicgPurpleGlow)
                                Text(gd.content, fontSize = 12.sp)
                            }
                        }
                    }

                    items(kn.screenshots, key = { it.id }) { sc ->
                        Surface(shape = RoundedCornerShape(12.dp), color = MaterialTheme.colorScheme.surface, modifier = Modifier.fillMaxWidth()) {
                            Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                AsyncImage(
                                    model = sc.imageUrl,
                                    contentDescription = sc.caption,
                                    contentScale = ContentScale.Crop,
                                    modifier = Modifier.fillMaxWidth().height(160.dp).clip(RoundedCornerShape(10.dp))
                                )
                                Text("${sc.authorName}: ${sc.caption}", fontSize = 12.sp)
                            }
                        }
                    }
                }
            }

            "ai" -> {
                items(aiMessages) { m ->
                    val isUser = m.role == "user"
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start) {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = if (isUser) FicgPurple else MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.widthIn(max = 290.dp)
                        ) {
                            Text(
                                text = m.text,
                                color = if (isUser) Color.White else MaterialTheme.colorScheme.onSurface,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(10.dp)
                            )
                        }
                    }
                }
                item {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = aiInput,
                            onValueChange = { aiInput = it },
                            placeholder = { Text(extra.aiPlaceholder, fontSize = 12.sp) },
                            modifier = Modifier.weight(1f)
                        )
                        Button(
                            enabled = !aiLoading && aiInput.isNotBlank(),
                            onClick = {
                                val prompt = aiInput.trim()
                                aiInput = ""
                                aiMessages = aiMessages + AiChatMessage("user", prompt)
                                coroutine.launch {
                                    aiLoading = true
                                    try {
                                        val reply = api.askAiAssistant(prompt, language)
                                        aiMessages = aiMessages + AiChatMessage("model", reply)
                                    } catch (e: Exception) {
                                        val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                        aiMessages = aiMessages + AiChatMessage("model", translateErrorCode(code, language))
                                    } finally {
                                        aiLoading = false
                                    }
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = FicgPink)
                        ) {
                            if (aiLoading) CircularProgressIndicator(modifier = Modifier.size(16.dp), color = Color.White, strokeWidth = 2.dp)
                            else Icon(Icons.Default.Send, contentDescription = null)
                        }
                    }
                }
            }
        }
    }
}
