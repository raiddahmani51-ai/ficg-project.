package com.faceintel.ficg.ui.screens

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.data.FicgChatSocketHandle
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.*
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun CommunityHubScreen(
    language: String,
    user: UserProfile?,
    games: List<GameInfo>,
    api: FicgApiClient,
    onNavigateToAuth: () -> Unit
) {
    val s = getStrings(language)
    val extra = getExtraStrings(language)
    val coroutine = rememberCoroutineScope()

    var section by remember { mutableStateOf("groups") }
    var hub by remember { mutableStateOf<CommunityHubPayload?>(null) }
    var loading by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    var errorMsg by remember { mutableStateOf("") }

    // Forms
    var groupName by remember { mutableStateOf("") }
    var groupDesc by remember { mutableStateOf("") }
    var clanName by remember { mutableStateOf("") }
    var clanTag by remember { mutableStateOf("") }
    var lfgMode by remember { mutableStateOf("Ranked") }
    var lfgNote by remember { mutableStateOf("") }

    // Live Room State
    var activeRoom by remember { mutableStateOf<LiveRoomItem?>(null) }
    var liveMessages by remember { mutableStateOf<List<LiveMessageItem>>(emptyList()) }
    var liveChatInput by remember { mutableStateOf("") }
    var newRoomTitle by remember { mutableStateOf("") }
    var socketHandle by remember { mutableStateOf<FicgChatSocketHandle?>(null) }

    fun loadHub() {
        coroutine.launch {
            loading = true
            errorMsg = ""
            runCatching { api.fetchCommunityHub() }
                .onSuccess { hub = it }
                .onFailure { err ->
                    val code = if (err is ApiException) err.errorCode else (err.message ?: "")
                    errorMsg = translateErrorCode(code, language)
                }
            loading = false
        }
    }

    LaunchedEffect(user?.id) {
        loadHub()
    }

    DisposableEffect(user?.id, activeRoom?.id) {
        val room = activeRoom
        if (user != null && room != null) {
            val handle = api.connectChatWebSocket(
                onEvent = { ev ->
                    if (ev is ChatSocketEvent.LiveMessage && ev.message.roomId == room.id) {
                        liveMessages = (liveMessages + ev.message).distinctBy { it.id }
                    }
                },
                onClosed = {}
            )
            handle?.joinLiveRoom(room.id)
            socketHandle = handle
        }
        onDispose {
            socketHandle?.close()
            socketHandle = null
        }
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
                        "groups" to extra.groupsTitle,
                        "clans" to extra.clansTitle,
                        "tournaments" to extra.tournamentsTitle,
                        "lfg" to extra.lfgTitle,
                        "live" to extra.liveRoomsTitle
                    )
                ) { (code, lbl) ->
                    FilterChip(
                        selected = section == code,
                        onClick = { section = code },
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
        if (errorMsg.isNotBlank()) {
            item {
                Surface(shape = RoundedCornerShape(10.dp), color = FicgRose.copy(alpha = 0.16f), modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.padding(10.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(errorMsg, color = FicgRose, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        TextButton(onClick = { loadHub() }) { Text(s.retryLabel, fontSize = 11.sp) }
                    }
                }
            }
        }

        if (loading && hub == null) {
            item {
                Box(modifier = Modifier.fillMaxWidth().padding(20.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = FicgPurpleGlow)
                }
            }
        }

        val data = hub
        if (data != null) {
            when (section) {
                "groups" -> {
                    item {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.3f), RoundedCornerShape(14.dp))
                        ) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(value = groupName, onValueChange = { groupName = it }, label = { Text(extra.groupsTitle, fontSize = 11.sp) }, modifier = Modifier.fillMaxWidth())
                                OutlinedTextField(value = groupDesc, onValueChange = { groupDesc = it }, label = { Text("Description", fontSize = 11.sp) }, modifier = Modifier.fillMaxWidth())
                                Button(
                                    onClick = {
                                        if (user == null) { onNavigateToAuth(); return@Button }
                                        if (groupName.trim().length < 3) return@Button
                                        coroutine.launch {
                                            runCatching { api.createGroup(groupName.trim(), groupDesc.trim(), games.firstOrNull()?.id ?: "gta6", "All", "public") }
                                                .onSuccess { groupName = ""; groupDesc = ""; loadHub() }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text(s.publishPost) }
                            }
                        }
                    }
                    items(data.groups, key = { it.id }) { g ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(14.dp))
                        ) {
                            Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(g.name, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    Text("${g.platform} · ${g.membersCount} members", fontSize = 11.sp, color = FicgPurpleGlow)
                                    if (g.description.isNotBlank()) Text(g.description, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Button(
                                    onClick = {
                                        if (user == null) { onNavigateToAuth(); return@Button }
                                        coroutine.launch { runCatching { api.joinGroup(g.id) }.onSuccess { loadHub() } }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = if (g.isMember) FicgGreen else FicgPink)
                                ) {
                                    Text(if (g.isMember) s.following else s.follow, fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }

                "clans" -> {
                    item {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.3f), RoundedCornerShape(14.dp))
                        ) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    OutlinedTextField(value = clanName, onValueChange = { clanName = it }, label = { Text(extra.clansTitle, fontSize = 11.sp) }, modifier = Modifier.weight(1f))
                                    OutlinedTextField(value = clanTag, onValueChange = { clanTag = it.take(6).uppercase() }, label = { Text("TAG", fontSize = 11.sp) }, modifier = Modifier.weight(0.5f))
                                }
                                Button(
                                    onClick = {
                                        if (user == null) { onNavigateToAuth(); return@Button }
                                        if (clanName.trim().length < 2 || clanTag.trim().length < 2) return@Button
                                        coroutine.launch {
                                            runCatching { api.createClan(clanName.trim(), clanTag.trim(), "", games.firstOrNull()?.id ?: "pubg") }
                                                .onSuccess { clanName = ""; clanTag = ""; loadHub() }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text(s.publishPost) }
                            }
                        }
                    }
                    items(data.clans, key = { it.id }) { c ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().border(1.dp, FicgGold.copy(alpha = 0.25f), RoundedCornerShape(14.dp))
                        ) {
                            Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("[${c.tag}] ${c.name}", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    Text("${c.points} pts · ${c.membersCount} members", fontSize = 11.sp, color = FicgGold)
                                }
                                Button(
                                    onClick = {
                                        if (user == null) { onNavigateToAuth(); return@Button }
                                        coroutine.launch { runCatching { api.joinClan(c.id) }.onSuccess { loadHub() } }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = if (c.isMember) FicgGreen else FicgPurple)
                                ) { Text(if (c.isMember) s.following else s.follow, fontSize = 11.sp) }
                            }
                        }
                    }
                }

                "tournaments" -> {
                    items(data.tournaments, key = { it.id }) { tr ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().border(1.dp, FicgPink.copy(alpha = 0.3f), RoundedCornerShape(14.dp))
                        ) {
                            Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(tr.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                    Text("🏆 ${tr.prizeLabel} · ${tr.participantsCount} players", fontSize = 11.sp, color = FicgGold)
                                }
                                Button(
                                    enabled = !tr.isRegistered,
                                    onClick = {
                                        if (user == null) { onNavigateToAuth(); return@Button }
                                        coroutine.launch { runCatching { api.registerTournament(tr.id) }.onSuccess { loadHub() } }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = FicgPink)
                                ) { Text(if (tr.isRegistered) "✓" else s.accept, fontSize = 11.sp) }
                            }
                        }
                    }
                }

                "lfg" -> {
                    item {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.3f), RoundedCornerShape(14.dp))
                        ) {
                            Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedTextField(value = lfgMode, onValueChange = { lfgMode = it }, label = { Text("Mode", fontSize = 11.sp) }, modifier = Modifier.fillMaxWidth())
                                OutlinedTextField(value = lfgNote, onValueChange = { lfgNote = it }, label = { Text("Squad Note", fontSize = 11.sp) }, modifier = Modifier.fillMaxWidth())
                                Button(
                                    onClick = {
                                        if (user == null) { onNavigateToAuth(); return@Button }
                                        coroutine.launch {
                                            runCatching { api.createLfg(games.firstOrNull()?.id ?: "pubg", "Mobile", lfgMode, "MENA", lfgNote, true) }
                                                .onSuccess { lfgNote = ""; loadHub() }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                                    modifier = Modifier.fillMaxWidth()
                                ) { Text(s.publishPost) }
                            }
                        }
                    }
                    items(data.lfg, key = { it.id }) { lf ->
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surface,
                            modifier = Modifier.fillMaxWidth().border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(14.dp))
                        ) {
                            Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text("${lf.creatorDisplayName} · ${lf.mode}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                    Text("${lf.platform} · ${lf.regionGeneral} ${if (lf.micRequired) "🎤" else ""}", fontSize = 11.sp, color = FicgPurpleGlow)
                                    if (lf.note.isNotBlank()) Text(lf.note, fontSize = 12.sp)
                                }
                                Button(
                                    onClick = {
                                        if (user == null) { onNavigateToAuth(); return@Button }
                                        coroutine.launch {
                                            runCatching { api.applyLfg(lf.id) }.onSuccess {
                                                notice = s.requestSentLabel
                                                loadHub()
                                            }
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = FicgPink)
                                ) { Text(s.addFriend, fontSize = 11.sp) }
                            }
                        }
                    }
                }

                "live" -> {
                    if (user?.isMinor == true || user?.accountType == "child") {
                        item {
                            Surface(shape = RoundedCornerShape(14.dp), color = FicgRose.copy(alpha = 0.14f), modifier = Modifier.fillMaxWidth()) {
                                Text(extra.childLiveBlocked, color = FicgRose, fontSize = 13.sp, modifier = Modifier.padding(14.dp))
                            }
                        }
                    } else {
                        item {
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().border(1.dp, FicgPink.copy(alpha = 0.3f), RoundedCornerShape(14.dp))
                            ) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Text(extra.liveVideoUnavailable, fontSize = 11.sp, color = FicgGold)
                                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                        OutlinedTextField(
                                            value = newRoomTitle,
                                            onValueChange = { newRoomTitle = it },
                                            placeholder = { Text(extra.liveRoomsTitle, fontSize = 11.sp) },
                                            modifier = Modifier.weight(1f)
                                        )
                                        Button(
                                            onClick = {
                                                if (user == null) { onNavigateToAuth(); return@Button }
                                                if (newRoomTitle.trim().length < 3) return@Button
                                                coroutine.launch {
                                                    try {
                                                        api.createLiveRoom(newRoomTitle.trim(), games.firstOrNull()?.id ?: "gta6", "audio")
                                                        newRoomTitle = ""
                                                        loadHub()
                                                    } catch (e: Exception) {
                                                        val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                                        errorMsg = translateErrorCode(code, language)
                                                    }
                                                }
                                            },
                                            colors = ButtonDefaults.buttonColors(containerColor = FicgPink)
                                        ) { Text(s.publishPost, fontSize = 11.sp) }
                                    }
                                }
                            }
                        }

                        items(data.liveRooms, key = { it.id }) { lr ->
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.35f), RoundedCornerShape(14.dp))
                            ) {
                                Row(modifier = Modifier.padding(12.dp), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text("🎙 ${lr.title}", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text("${lr.hostDisplayName} · ${lr.viewersCount} listening", fontSize = 11.sp, color = FicgPurpleGlow)
                                    }
                                    Button(
                                        onClick = {
                                            if (user == null) { onNavigateToAuth(); return@Button }
                                            activeRoom = lr
                                            coroutine.launch {
                                                runCatching { api.joinLiveRoom(lr.id) }.onSuccess { liveMessages = it }
                                            }
                                        },
                                        colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                                    ) { Text(s.accept, fontSize = 11.sp) }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    activeRoom?.let { room ->
        AlertDialog(
            onDismissRequest = { activeRoom = null },
            title = { Text("🎙 ${room.title}", fontWeight = FontWeight.Bold, fontSize = 15.sp) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.heightIn(max = 340.dp)) {
                    LazyColumn(modifier = Modifier.weight(1f, fill = false), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        items(liveMessages, key = { it.id }) { m ->
                            Text("${m.senderName}: ${m.content}", fontSize = 12.sp)
                        }
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                        OutlinedTextField(
                            value = liveChatInput,
                            onValueChange = { liveChatInput = it },
                            placeholder = { Text(s.typeMessage, fontSize = 11.sp) },
                            modifier = Modifier.weight(1f)
                        )
                        Button(
                            onClick = {
                                val text = liveChatInput.trim()
                                if (text.isBlank()) return@Button
                                liveChatInput = ""
                                coroutine.launch {
                                    runCatching { api.sendLiveMessage(room.id, text) }.onSuccess { msg ->
                                        liveMessages = (liveMessages + msg).distinctBy { it.id }
                                    }
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = FicgPink)
                        ) { Text(s.send, fontSize = 11.sp) }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { activeRoom = null }) { Text("✕") }
            }
        )
    }
}
