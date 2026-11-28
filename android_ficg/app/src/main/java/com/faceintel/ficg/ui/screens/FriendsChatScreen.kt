package com.faceintel.ficg.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.ChatMessage
import com.faceintel.ficg.model.FriendItem
import com.faceintel.ficg.model.FriendRequestItem
import com.faceintel.ficg.model.UserProfile
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun FriendsChatScreen(
    language: String,
    user: UserProfile?,
    api: FicgApiClient,
    onNavigateToAuth: () -> Unit
) {
    val s = getStrings(language)
    val coroutine = rememberCoroutineScope()

    if (user == null) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(s.guestPrompt, fontSize = 14.sp)
                Button(
                    onClick = onNavigateToAuth,
                    colors = ButtonDefaults.buttonColors(containerColor = FicgPink)
                ) {
                    Text(s.loginTitle)
                }
            }
        }
        return
    }

    var friends by remember { mutableStateOf<List<FriendItem>>(emptyList()) }
    var requests by remember { mutableStateOf<List<FriendRequestItem>>(emptyList()) }
    var activeFriend by remember { mutableStateOf<FriendItem?>(null) }
    var messages by remember { mutableStateOf<List<ChatMessage>>(emptyList()) }
    var draft by remember { mutableStateOf("") }
    var chatError by remember { mutableStateOf("") }

    fun reloadFriends() {
        coroutine.launch {
            runCatching { api.fetchFriends() }.onSuccess {
                friends = it.friends
                requests = it.requests
            }
        }
    }

    LaunchedEffect(user.id) {
        reloadFriends()
    }

    LaunchedEffect(activeFriend?.id) {
        val peer = activeFriend ?: return@LaunchedEffect
        while (true) {
            runCatching { api.fetchMessages(peer.id) }.onSuccess { messages = it }
            delay(4000)
        }
    }

    val peer = activeFriend
    if (peer == null) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            if (requests.isNotEmpty()) {
                item {
                    Text(s.friendRequests, fontWeight = FontWeight.Bold, fontSize = 16.sp, color = FicgPink)
                }
                items(requests, key = { it.requestId }) { req ->
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surface,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Row(
                            modifier = Modifier.padding(12.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column {
                                Text(req.displayName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                Text(req.countryName, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Button(
                                    onClick = {
                                        coroutine.launch {
                                            runCatching { api.respondFriendRequest(req.requestId, true) }
                                            reloadFriends()
                                        }
                                    },
                                    colors = ButtonDefaults.buttonColors(containerColor = FicgGreen),
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                ) {
                                    Text(s.accept, fontSize = 11.sp)
                                }
                                OutlinedButton(
                                    onClick = {
                                        coroutine.launch {
                                            runCatching { api.respondFriendRequest(req.requestId, false) }
                                            reloadFriends()
                                        }
                                    },
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                ) {
                                    Text(s.decline, fontSize = 11.sp)
                                }
                            }
                        }
                    }
                }
            }

            item {
                Text("${s.friendsList} (${friends.size})", fontWeight = FontWeight.Bold, fontSize = 16.sp)
            }

            items(friends, key = { it.id }) { fr ->
                Surface(
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.surface,
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(14.dp))
                        .clickable {
                            activeFriend = fr
                            chatError = ""
                        }
                ) {
                    Row(
                        modifier = Modifier.padding(14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Box(
                            modifier = Modifier
                                .size(42.dp)
                                .clip(CircleShape)
                                .background(parseHexColor(fr.avatarColor)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(fr.displayName.take(2).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
                        }
                        Column(modifier = Modifier.weight(1f)) {
                            Text(fr.displayName, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Text("${fr.countryName} · ${fr.platforms.joinToString(" / ")}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    } else {
        Column(modifier = Modifier.fillMaxSize()) {
            // Chat Top Header
            Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 3.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { activeFriend = null }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = null)
                        }
                        Column {
                            Text(peer.displayName, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                            Text("@${peer.username}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Row {
                        IconButton(onClick = {
                            coroutine.launch {
                                runCatching { api.reportContent("user", peer.id, "Reported from chat") }
                            }
                        }) {
                            Icon(Icons.Default.Warning, contentDescription = s.report, tint = FicgGold)
                        }
                        IconButton(onClick = {
                            coroutine.launch {
                                runCatching { api.blockUser(peer.id) }
                                activeFriend = null
                                reloadFriends()
                            }
                        }) {
                            Icon(Icons.Default.Clear, contentDescription = s.block, tint = FicgRose)
                        }
                    }
                }
            }

            if (chatError.isNotBlank()) {
                Text(chatError, color = FicgRose, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
            }

            LazyColumn(
                modifier = Modifier.weight(1f).padding(horizontal = 12.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(vertical = 12.dp)
            ) {
                items(messages, key = { it.id }) { msg ->
                    val mine = msg.senderId == user.id
                    Box(
                        modifier = Modifier.fillMaxWidth(),
                        contentAlignment = if (mine) Alignment.CenterEnd else Alignment.CenterStart
                    ) {
                        Surface(
                            shape = RoundedCornerShape(14.dp),
                            color = if (mine) FicgPink else MaterialTheme.colorScheme.surfaceVariant,
                            modifier = Modifier.widthIn(max = 280.dp)
                        ) {
                            Text(
                                text = msg.content,
                                color = if (mine) Color.White else MaterialTheme.colorScheme.onSurface,
                                fontSize = 13.sp,
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp)
                            )
                        }
                    }
                }
            }

            Row(
                modifier = Modifier.fillMaxWidth().padding(10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp)
            ) {
                OutlinedTextField(
                    value = draft,
                    onValueChange = { draft = it },
                    placeholder = { Text(s.typeMessage, fontSize = 13.sp) },
                    modifier = Modifier.weight(1f),
                    singleLine = true
                )
                IconButton(
                    onClick = {
                        val content = draft.trim()
                        if (content.isEmpty()) return@IconButton
                        coroutine.launch {
                            chatError = ""
                            try {
                                val sent = api.sendMessage(peer.id, content)
                                draft = ""
                                messages = messages + sent
                            } catch (e: Exception) {
                                chatError = translateErrorCode(e.message ?: "", language)
                            }
                        }
                    },
                    modifier = Modifier.clip(CircleShape).background(FicgPink)
                ) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = s.send, tint = Color.White)
                }
            }
        }
    }
}
