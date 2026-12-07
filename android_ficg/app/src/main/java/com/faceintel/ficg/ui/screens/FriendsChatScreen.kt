package com.faceintel.ficg.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Add
import androidx.compose.material.icons.filled.Check
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Notifications
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.data.FicgChatSocketHandle
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.ChatConversationItem
import com.faceintel.ficg.model.ChatMessage
import com.faceintel.ficg.model.ChatSocketEvent
import com.faceintel.ficg.model.FriendItem
import com.faceintel.ficg.model.FriendRequestItem
import com.faceintel.ficg.model.PlayerSearchResult
import com.faceintel.ficg.model.UserNotificationItem
import com.faceintel.ficg.model.UserProfile
import com.faceintel.ficg.ui.components.UserBadgesRow
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private enum class ChatSubTab { CHATS, FRIENDS, REQUESTS, FIND }

private data class ActiveChatPeer(
    val id: String,
    val username: String,
    val displayName: String,
    val avatarColor: String,
    val isVip: Boolean,
    val platforms: List<String>,
    val isOnline: Boolean
)

@Composable
fun FriendsChatScreen(
    language: String,
    user: UserProfile?,
    api: FicgApiClient,
    onNavigateToAuth: () -> Unit,
    onUnreadCountChange: (Int) -> Unit = {}
) {
    val s = getStrings(language)
    val coroutine = rememberCoroutineScope()

    if (user == null) {
        Box(modifier = Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp),
                modifier = Modifier.padding(24.dp)
            ) {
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

    var subTab by remember { mutableStateOf(ChatSubTab.CHATS) }
    var conversations by remember { mutableStateOf<List<ChatConversationItem>>(emptyList()) }
    var friends by remember { mutableStateOf<List<FriendItem>>(emptyList()) }
    var requests by remember { mutableStateOf<List<FriendRequestItem>>(emptyList()) }
    var outgoingRequests by remember { mutableStateOf<List<FriendRequestItem>>(emptyList()) }
    var notifications by remember { mutableStateOf<List<UserNotificationItem>>(emptyList()) }
    var unreadNotifications by remember { mutableStateOf(0) }
    var showNotificationsDialog by remember { mutableStateOf(false) }

    var searchQuery by remember { mutableStateOf("") }
    var searchResults by remember { mutableStateOf<List<PlayerSearchResult>>(emptyList()) }
    var searchLoading by remember { mutableStateOf(false) }

    var loading by remember { mutableStateOf(false) }
    var loadError by remember { mutableStateOf("") }
    var actionNotice by remember { mutableStateOf("") }

    var activePeer by remember { mutableStateOf<ActiveChatPeer?>(null) }
    var messages by remember { mutableStateOf<List<ChatMessage>>(emptyList()) }
    var peerTyping by remember { mutableStateOf(false) }
    var draft by remember { mutableStateOf("") }
    var sending by remember { mutableStateOf(false) }
    var chatError by remember { mutableStateOf("") }

    var wsHandle by remember { mutableStateOf<FicgChatSocketHandle?>(null) }
    var wsReconnectTick by remember { mutableStateOf(0) }
    val messagesListState = rememberLazyListState()

    fun refreshAll() {
        coroutine.launch {
            loading = true
            loadError = ""
            try {
                val frPayload = api.fetchFriends()
                friends = frPayload.friends
                requests = frPayload.requests
                outgoingRequests = frPayload.outgoingRequests

                val convRes = runCatching { api.fetchConversations() }
                convRes.onSuccess { conversations = it }.onFailure { err ->
                    val code = if (err is ApiException) err.errorCode else (err.message ?: "")
                    loadError = translateErrorCode(code, language)
                }

                val notifRes = runCatching { api.fetchNotifications() }
                notifRes.onSuccess { notifPayload ->
                    notifications = notifPayload.notifications
                    unreadNotifications = notifPayload.unreadNotifications
                    onUnreadCountChange(notifPayload.unreadMessages + notifPayload.pendingFriendRequests)
                }
            } catch (e: Exception) {
                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                loadError = translateErrorCode(code, language)
            } finally {
                loading = false
            }
        }
    }

    fun runSearch(query: String) {
        coroutine.launch {
            searchLoading = true
            try {
                searchResults = api.searchPlayers(query)
            } catch (e: Exception) {
                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                loadError = translateErrorCode(code, language)
            } finally {
                searchLoading = false
            }
        }
    }

    fun openChatWith(peer: ActiveChatPeer) {
        activePeer = peer
        peerTyping = false
        chatError = ""
        actionNotice = ""
        coroutine.launch {
            try {
                val fetched = api.fetchMessages(peer.id)
                messages = fetched
                api.markMessagesRead(peer.id)
                wsHandle?.markRead(peer.id)
                refreshAll()
            } catch (e: Exception) {
                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                chatError = translateErrorCode(code, language)
            }
        }
    }

    LaunchedEffect(user.id) {
        refreshAll()
    }

    LaunchedEffect(subTab) {
        if (subTab == ChatSubTab.FIND && searchResults.isEmpty()) {
            runSearch(searchQuery)
        }
    }

    LaunchedEffect(messages.size) {
        if (messages.isNotEmpty() && activePeer != null) {
            runCatching { messagesListState.animateScrollToItem(messages.size - 1) }
        }
    }

    // Real-Time WebSocket Connection + Automatic Reconnect
    DisposableEffect(user.id, wsReconnectTick) {
        val handle = api.connectChatWebSocket(
            onEvent = { ev ->
                coroutine.launch {
                    when (ev) {
                        is ChatSocketEvent.NewMessage -> {
                            val m = ev.message
                            val current = activePeer
                            if (current != null && (m.senderId == current.id || m.receiverId == current.id)) {
                                if (messages.none { it.id == m.id }) {
                                    messages = messages + m
                                }
                                if (m.senderId == current.id) {
                                    runCatching { api.markMessagesRead(current.id) }
                                    wsHandle?.markRead(current.id)
                                }
                            }
                            refreshAll()
                        }
                        is ChatSocketEvent.StatusUpdate -> {
                            val ids = ev.messageIds.toSet()
                            messages = messages.map { msg ->
                                if (ids.contains(msg.id)) msg.copy(status = ev.status) else msg
                            }
                            conversations = conversations.map { c ->
                                if (c.lastMessageId != null && ids.contains(c.lastMessageId)) {
                                    c.copy(lastMessageStatus = ev.status)
                                } else c
                            }
                        }
                        is ChatSocketEvent.Typing -> {
                            if (activePeer?.id == ev.fromUserId) {
                                peerTyping = ev.isTyping
                            }
                        }
                        is ChatSocketEvent.PresenceUpdate -> {
                            friends = friends.map {
                                if (it.id == ev.userId) it.copy(isOnline = ev.online) else it
                            }
                            conversations = conversations.map {
                                if (it.peerId == ev.userId) it.copy(peerIsOnline = ev.online) else it
                            }
                            activePeer?.let { cur ->
                                if (cur.id == ev.userId) {
                                    activePeer = cur.copy(isOnline = ev.online)
                                }
                            }
                        }
                        is ChatSocketEvent.FriendRequestReceived,
                        is ChatSocketEvent.FriendAccepted -> {
                            refreshAll()
                            if (subTab == ChatSubTab.FIND) runSearch(searchQuery)
                        }
                        is ChatSocketEvent.FriendRemoved -> {
                            if (activePeer?.id == ev.peerId) {
                                activePeer = null
                            }
                            refreshAll()
                            if (subTab == ChatSubTab.FIND) runSearch(searchQuery)
                        }
                        is ChatSocketEvent.NotificationNew -> {
                            notifications = listOf(ev.notification) + notifications.filterNot { it.id == ev.notification.id }
                            unreadNotifications += 1
                        }
                        is ChatSocketEvent.ChatError -> {
                            chatError = translateErrorCode(ev.errorCode.ifBlank { ev.error }, language)
                        }
                        is ChatSocketEvent.Connected -> Unit
                        else -> Unit
                    }
                }
            },
            onClosed = {
                coroutine.launch {
                    delay(3500)
                    wsReconnectTick += 1
                }
            }
        )
        wsHandle = handle
        onDispose {
            handle?.close()
            if (wsHandle === handle) wsHandle = null
        }
    }

    // Periodic typing stop signal
    LaunchedEffect(draft, activePeer?.id) {
        val peer = activePeer ?: return@LaunchedEffect
        if (draft.isNotEmpty()) {
            wsHandle?.sendTyping(peer.id, true)
            delay(1800)
            wsHandle?.sendTyping(peer.id, false)
        } else {
            wsHandle?.sendTyping(peer.id, false)
        }
    }

    val peer = activePeer
    if (peer == null) {
        Column(modifier = Modifier.fillMaxSize()) {
            // Subtab Bar + Notifications + Refresh
            Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 2.dp) {
                Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(s.navChat, fontWeight = FontWeight.Bold, fontSize = 17.sp, color = FicgPink)
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(onClick = { showNotificationsDialog = true }) {
                                BadgedBox(
                                    badge = {
                                        if (unreadNotifications > 0) {
                                            Badge(containerColor = FicgPink) {
                                                Text(unreadNotifications.toString(), fontSize = 10.sp, color = Color.White)
                                            }
                                        }
                                    }
                                ) {
                                    Icon(Icons.Default.Notifications, contentDescription = s.notificationsTitle, tint = FicgGold)
                                }
                            }
                            IconButton(onClick = { refreshAll() }) {
                                Icon(Icons.Default.Refresh, contentDescription = s.syncNow, tint = FicgPurple)
                            }
                        }
                    }

                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                        val unreadChats = conversations.sumOf { it.unreadCount }
                        listOf(
                            Triple(ChatSubTab.CHATS, s.chatsTab, unreadChats),
                            Triple(ChatSubTab.FRIENDS, s.friendsList, friends.size),
                            Triple(ChatSubTab.REQUESTS, s.friendRequests, requests.size),
                            Triple(ChatSubTab.FIND, s.findPlayersTab, 0)
                        ).forEach { (tab, title, count) ->
                            val selected = subTab == tab
                            val label = if (count > 0 && tab != ChatSubTab.FIND) "$title ($count)" else title
                            FilterChip(
                                selected = selected,
                                onClick = { subTab = tab },
                                label = { Text(label, fontSize = 11.sp, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                modifier = Modifier.weight(1f),
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = FicgPink,
                                    selectedLabelColor = Color.White
                                )
                            )
                        }
                    }
                }
            }

            if (actionNotice.isNotBlank()) {
                Surface(color = FicgGreen.copy(alpha = 0.14f), modifier = Modifier.fillMaxWidth()) {
                    Text(actionNotice, color = FicgGreen, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
                }
            }
            if (loadError.isNotBlank()) {
                Surface(color = FicgRose.copy(alpha = 0.14f), modifier = Modifier.fillMaxWidth()) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(loadError, color = FicgRose, fontSize = 12.sp, modifier = Modifier.weight(1f))
                        TextButton(onClick = { refreshAll() }) {
                            Text(s.retryLabel, color = FicgPink, fontSize = 12.sp)
                        }
                    }
                }
            }

            LazyColumn(
                modifier = Modifier.fillMaxSize(),
                contentPadding = PaddingValues(14.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                if (loading && conversations.isEmpty() && friends.isEmpty()) {
                    item {
                        Row(
                            modifier = Modifier.fillMaxWidth().padding(16.dp),
                            horizontalArrangement = Arrangement.Center,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(20.dp), color = FicgPink, strokeWidth = 2.dp)
                            Spacer(Modifier.width(8.dp))
                            Text(s.loadingLabel, fontSize = 12.sp, color = FicgMuted)
                        }
                    }
                }

                when (subTab) {
                    ChatSubTab.CHATS -> {
                        if (!loading && conversations.isEmpty()) {
                            item {
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = MaterialTheme.colorScheme.surface,
                                    modifier = Modifier.fillMaxWidth()
                                ) {
                                    Column(modifier = Modifier.padding(20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Text(s.noConversations, fontSize = 13.sp, color = FicgMuted)
                                        Button(
                                            onClick = { subTab = ChatSubTab.FIND },
                                            colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                                        ) {
                                            Text(s.findPlayersTab, fontSize = 12.sp)
                                        }
                                    }
                                }
                            }
                        } else {
                            items(conversations, key = { it.peerId }) { conv ->
                                Surface(
                                    shape = RoundedCornerShape(14.dp),
                                    color = MaterialTheme.colorScheme.surface,
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .border(
                                            1.dp,
                                            if (conv.unreadCount > 0) FicgPink.copy(alpha = 0.65f)
                                            else if (conv.peerIsVip) FicgGold.copy(alpha = 0.45f)
                                            else FicgPurple.copy(alpha = 0.2f),
                                            RoundedCornerShape(14.dp)
                                        )
                                        .clickable {
                                            openChatWith(
                                                ActiveChatPeer(
                                                    id = conv.peerId,
                                                    username = conv.peerUsername,
                                                    displayName = conv.peerDisplayName,
                                                    avatarColor = conv.peerAvatarColor,
                                                    isVip = conv.peerIsVip,
                                                    platforms = conv.peerPlatforms,
                                                    isOnline = conv.peerIsOnline
                                                )
                                            )
                                        }
                                ) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp)
                                    ) {
                                        Box {
                                            Box(
                                                modifier = Modifier
                                                    .size(44.dp)
                                                    .clip(CircleShape)
                                                    .background(parseHexColor(conv.peerAvatarColor))
                                                    .then(if (conv.peerIsVip) Modifier.border(2.dp, FicgGold, CircleShape) else Modifier),
                                                contentAlignment = Alignment.Center
                                            ) {
                                                Text(conv.peerDisplayName.take(2).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
                                            }
                                            if (conv.peerIsOnline) {
                                                Box(
                                                    modifier = Modifier
                                                        .size(12.dp)
                                                        .clip(CircleShape)
                                                        .background(FicgGreen)
                                                        .border(2.dp, MaterialTheme.colorScheme.surface, CircleShape)
                                                        .align(Alignment.BottomEnd)
                                                )
                                            }
                                        }

                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Text(conv.peerDisplayName, fontWeight = FontWeight.Bold, fontSize = 14.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                                if (conv.lastMessageAt.length >= 16) {
                                                    Text(conv.lastMessageAt.substring(11, 16), fontSize = 10.sp, color = FicgMuted)
                                                }
                                            }
                                            UserBadgesRow(isVip = conv.peerIsVip, platforms = conv.peerPlatforms, maxPlatforms = 2)
                                            Row(
                                                modifier = Modifier.fillMaxWidth(),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                val preview = if (conv.lastMessage.isBlank()) "@${conv.peerUsername}" else conv.lastMessage
                                                Text(
                                                    text = preview,
                                                    fontSize = 12.sp,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.weight(1f)
                                                )
                                                if (conv.unreadCount > 0) {
                                                    Surface(shape = CircleShape, color = FicgPink) {
                                                        Text(
                                                            conv.unreadCount.toString(),
                                                            color = Color.White,
                                                            fontSize = 10.sp,
                                                            fontWeight = FontWeight.Bold,
                                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp)
                                                        )
                                                    }
                                                } else if (conv.lastMessageSenderId == user.id && conv.lastMessageStatus != null) {
                                                    val tick = when (conv.lastMessageStatus) {
                                                        "read" -> s.statusRead
                                                        "delivered" -> s.statusDelivered
                                                        else -> s.statusSent
                                                    }
                                                    Text(tick, fontSize = 10.sp, color = if (conv.lastMessageStatus == "read") FicgGreen else FicgMuted)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }

                    ChatSubTab.FRIENDS -> {
                        if (friends.isEmpty() && !loading) {
                            item {
                                Text(s.noConversations, fontSize = 13.sp, color = FicgMuted, modifier = Modifier.padding(8.dp))
                            }
                        }
                        items(friends, key = { it.id }) { fr ->
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .border(
                                        if (fr.isVip) 1.5.dp else 1.dp,
                                        if (fr.isVip) FicgGold.copy(alpha = 0.6f) else FicgPurple.copy(alpha = 0.25f),
                                        RoundedCornerShape(14.dp)
                                    )
                                    .clickable {
                                        openChatWith(
                                            ActiveChatPeer(
                                                id = fr.id,
                                                username = fr.username,
                                                displayName = fr.displayName,
                                                avatarColor = fr.avatarColor,
                                                isVip = fr.isVip,
                                                platforms = fr.platforms,
                                                isOnline = fr.isOnline
                                            )
                                        )
                                    }
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp)
                                ) {
                                    Box {
                                        Box(
                                            modifier = Modifier
                                                .size(42.dp)
                                                .clip(CircleShape)
                                                .background(parseHexColor(fr.avatarColor))
                                                .then(if (fr.isVip) Modifier.border(2.dp, FicgGold, CircleShape) else Modifier),
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Text(fr.displayName.take(2).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
                                        }
                                        if (fr.isOnline) {
                                            Box(
                                                modifier = Modifier
                                                    .size(11.dp)
                                                    .clip(CircleShape)
                                                    .background(FicgGreen)
                                                    .border(2.dp, MaterialTheme.colorScheme.surface, CircleShape)
                                                    .align(Alignment.BottomEnd)
                                            )
                                        }
                                    }
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(fr.displayName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        UserBadgesRow(isVip = fr.isVip, platforms = fr.platforms, maxPlatforms = 3)
                                        Text(
                                            "${if (fr.isOnline) s.onlineLabel else s.offlineLabel} · ${fr.countryName}",
                                            fontSize = 11.sp,
                                            color = if (fr.isOnline) FicgGreen else MaterialTheme.colorScheme.onSurfaceVariant
                                        )
                                    }
                                    IconButton(onClick = {
                                        coroutine.launch {
                                            runCatching { api.removeFriend(fr.id) }
                                                .onSuccess { refreshAll() }
                                        }
                                    }) {
                                        Icon(Icons.Default.Delete, contentDescription = s.removeFriend, tint = FicgRose, modifier = Modifier.size(18.dp))
                                    }
                                }
                            }
                        }
                    }

                    ChatSubTab.REQUESTS -> {
                        if (requests.isEmpty() && outgoingRequests.isEmpty()) {
                            item {
                                Text(s.noNotifications, fontSize = 13.sp, color = FicgMuted, modifier = Modifier.padding(8.dp))
                            }
                        }
                        if (requests.isNotEmpty()) {
                            item { Text(s.friendRequests, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = FicgPink) }
                            items(requests, key = { it.requestId }) { req ->
                                Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surface, modifier = Modifier.fillMaxWidth()) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(req.displayName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                            Text("@${req.username} · ${req.countryName}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            UserBadgesRow(isVip = req.isVip, platforms = req.platforms, maxPlatforms = 2)
                                        }
                                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Button(
                                                onClick = {
                                                    coroutine.launch {
                                                        runCatching { api.respondFriendRequest(req.requestId, true) }
                                                        refreshAll()
                                                    }
                                                },
                                                colors = ButtonDefaults.buttonColors(containerColor = FicgGreen),
                                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                            ) { Text(s.accept, fontSize = 11.sp) }
                                            OutlinedButton(
                                                onClick = {
                                                    coroutine.launch {
                                                        runCatching { api.respondFriendRequest(req.requestId, false) }
                                                        refreshAll()
                                                    }
                                                },
                                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                            ) { Text(s.decline, fontSize = 11.sp) }
                                        }
                                    }
                                }
                            }
                        }

                        if (outgoingRequests.isNotEmpty()) {
                            item { Text(s.outgoingRequestsLabel, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = FicgPurple) }
                            items(outgoingRequests, key = { it.requestId }) { out ->
                                Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surface, modifier = Modifier.fillMaxWidth()) {
                                    Row(
                                        modifier = Modifier.padding(12.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Column(modifier = Modifier.weight(1f)) {
                                            Text(out.displayName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                            Text("@${out.username} · ${s.requestSentLabel}", fontSize = 11.sp, color = FicgMuted)
                                        }
                                        OutlinedButton(onClick = {
                                            coroutine.launch {
                                                runCatching { api.respondFriendRequest(out.requestId, false) }
                                                refreshAll()
                                            }
                                        }) {
                                            Text(s.cancelRequest, fontSize = 11.sp)
                                        }
                                    }
                                }
                            }
                        }
                    }

                    ChatSubTab.FIND -> {
                        item {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                OutlinedTextField(
                                    value = searchQuery,
                                    onValueChange = { searchQuery = it },
                                    placeholder = { Text(s.searchPlayersHint, fontSize = 12.sp) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f)
                                )
                                IconButton(
                                    onClick = { runSearch(searchQuery) },
                                    modifier = Modifier.clip(RoundedCornerShape(12.dp)).background(FicgPink)
                                ) {
                                    Icon(Icons.Default.Search, contentDescription = s.findPlayersTab, tint = Color.White)
                                }
                            }
                        }
                        if (searchLoading) {
                            item {
                                Row(modifier = Modifier.fillMaxWidth().padding(10.dp), horizontalArrangement = Arrangement.Center) {
                                    CircularProgressIndicator(modifier = Modifier.size(20.dp), color = FicgPink, strokeWidth = 2.dp)
                                }
                            }
                        }
                        items(searchResults, key = { it.id }) { p ->
                            Surface(
                                shape = RoundedCornerShape(14.dp),
                                color = MaterialTheme.colorScheme.surface,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(14.dp))
                            ) {
                                Row(
                                    modifier = Modifier.padding(12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(CircleShape)
                                            .background(parseHexColor(p.avatarColor)),
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Text(p.displayName.take(2).uppercase(), color = Color.White, fontWeight = FontWeight.Bold)
                                    }
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(p.displayName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                                        Text("@${p.username} · ${p.countryName}", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        UserBadgesRow(isVip = p.isVip, platforms = p.platforms, maxPlatforms = 2)
                                    }
                                    when (p.relation) {
                                        "friends" -> {
                                            Button(
                                                onClick = {
                                                    openChatWith(
                                                        ActiveChatPeer(
                                                            id = p.id,
                                                            username = p.username,
                                                            displayName = p.displayName,
                                                            avatarColor = p.avatarColor,
                                                            isVip = p.isVip,
                                                            platforms = p.platforms,
                                                            isOnline = p.isOnline
                                                        )
                                                    )
                                                },
                                                colors = ButtonDefaults.buttonColors(containerColor = FicgGreen),
                                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                            ) {
                                                Text(s.navChat, fontSize = 11.sp)
                                            }
                                        }
                                        "outgoing_pending" -> {
                                            OutlinedButton(
                                                onClick = {
                                                    val rid = p.requestId ?: return@OutlinedButton
                                                    coroutine.launch {
                                                        runCatching { api.respondFriendRequest(rid, false) }
                                                        runSearch(searchQuery)
                                                        refreshAll()
                                                    }
                                                },
                                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 4.dp)
                                            ) {
                                                Text(s.cancelRequest, fontSize = 10.sp)
                                            }
                                        }
                                        "incoming_pending" -> {
                                            Button(
                                                onClick = {
                                                    val rid = p.requestId ?: return@Button
                                                    coroutine.launch {
                                                        runCatching { api.respondFriendRequest(rid, true) }
                                                        runSearch(searchQuery)
                                                        refreshAll()
                                                    }
                                                },
                                                colors = ButtonDefaults.buttonColors(containerColor = FicgPink),
                                                contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                            ) {
                                                Icon(Icons.Default.Check, contentDescription = null, modifier = Modifier.size(14.dp))
                                                Spacer(Modifier.width(4.dp))
                                                Text(s.accept, fontSize = 11.sp)
                                            }
                                        }
                                        else -> {
                                            if (p.allowFriendRequestsFrom == "nobody") {
                                                Text(s.friendRequestsDisabledLabel, fontSize = 10.sp, color = FicgMuted)
                                            } else {
                                                Button(
                                                    onClick = {
                                                        coroutine.launch {
                                                            loadError = ""
                                                            try {
                                                                api.sendFriendRequest(p.id)
                                                                actionNotice = s.requestSentLabel
                                                                runSearch(searchQuery)
                                                                refreshAll()
                                                            } catch (e: Exception) {
                                                                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                                                loadError = translateErrorCode(code, language)
                                                            }
                                                        }
                                                    },
                                                    colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp)
                                                ) {
                                                    Icon(Icons.Default.Add, contentDescription = null, modifier = Modifier.size(14.dp))
                                                    Spacer(Modifier.width(3.dp))
                                                    Text(s.addFriend, fontSize = 11.sp)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    } else {
        // Active Real-Time 1-to-1 Chat Thread
        Column(modifier = Modifier.fillMaxSize()) {
            Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 3.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth().padding(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.weight(1f)) {
                        IconButton(onClick = {
                            wsHandle?.sendTyping(peer.id, false)
                            activePeer = null
                            refreshAll()
                        }) {
                            Icon(Icons.AutoMirrored.Filled.ArrowBack, contentDescription = null)
                        }
                        Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Text(peer.displayName, fontWeight = FontWeight.Bold, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                Box(
                                    modifier = Modifier
                                        .size(8.dp)
                                        .clip(CircleShape)
                                        .background(if (peer.isOnline) FicgGreen else FicgMuted)
                                )
                            }
                            Text(
                                text = when {
                                    peerTyping -> s.typingLabel
                                    peer.isOnline -> s.onlineLabel
                                    else -> s.offlineLabel
                                },
                                fontSize = 11.sp,
                                color = if (peerTyping || peer.isOnline) FicgGreen else FicgMuted
                            )
                            UserBadgesRow(isVip = peer.isVip, platforms = peer.platforms, maxPlatforms = 2)
                        }
                    }
                    Row {
                        IconButton(onClick = {
                            coroutine.launch {
                                runCatching { api.reportContent("user", peer.id, "Reported from Android chat") }
                                    .onSuccess { actionNotice = s.reportedToast }
                            }
                        }) {
                            Icon(Icons.Default.Warning, contentDescription = s.report, tint = FicgGold)
                        }
                        IconButton(onClick = {
                            coroutine.launch {
                                runCatching { api.removeFriend(peer.id) }
                                activePeer = null
                                refreshAll()
                            }
                        }) {
                            Icon(Icons.Default.Delete, contentDescription = s.removeFriend, tint = FicgMuted)
                        }
                        IconButton(onClick = {
                            coroutine.launch {
                                runCatching { api.blockUser(peer.id) }
                                activePeer = null
                                refreshAll()
                            }
                        }) {
                            Icon(Icons.Default.Clear, contentDescription = s.block, tint = FicgRose)
                        }
                    }
                }
            }

            if (actionNotice.isNotBlank()) {
                Text(actionNotice, color = FicgGreen, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
            }
            if (chatError.isNotBlank()) {
                Text(chatError, color = FicgRose, fontSize = 12.sp, modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp))
            }

            LazyColumn(
                state = messagesListState,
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
                        Column(horizontalAlignment = if (mine) Alignment.End else Alignment.Start) {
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
                            Row(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.padding(top = 2.dp, start = 4.dp, end = 4.dp)
                            ) {
                                if (msg.createdAt.length >= 16) {
                                    Text(msg.createdAt.substring(11, 16), fontSize = 10.sp, color = FicgMuted)
                                }
                                if (mine) {
                                    val statusLabel = when (msg.status) {
                                        "read" -> s.statusRead
                                        "delivered" -> s.statusDelivered
                                        else -> s.statusSent
                                    }
                                    Text(
                                        text = statusLabel,
                                        fontSize = 10.sp,
                                        color = if (msg.status == "read") FicgGreen else FicgMuted
                                    )
                                } else {
                                    Text(
                                        text = s.report,
                                        fontSize = 10.sp,
                                        color = FicgGold,
                                        modifier = Modifier.clickable {
                                            coroutine.launch {
                                                runCatching { api.reportContent("message", msg.id, "Inappropriate DM content") }
                                                    .onSuccess { actionNotice = s.reportedToast }
                                            }
                                        }
                                    )
                                }
                            }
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
                    enabled = !sending,
                    onClick = {
                        val content = draft.trim()
                        if (content.isEmpty()) return@IconButton
                        coroutine.launch {
                            sending = true
                            chatError = ""
                            try {
                                val sent = api.sendMessage(peer.id, content)
                                draft = ""
                                wsHandle?.sendTyping(peer.id, false)
                                if (messages.none { it.id == sent.id }) {
                                    messages = messages + sent
                                }
                                refreshAll()
                            } catch (e: Exception) {
                                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                chatError = translateErrorCode(code, language)
                            } finally {
                                sending = false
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

    if (showNotificationsDialog) {
        AlertDialog(
            onDismissRequest = { showNotificationsDialog = false },
            title = {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Text(s.notificationsTitle, fontSize = 16.sp, fontWeight = FontWeight.Bold)
                    if (notifications.isNotEmpty()) {
                        TextButton(onClick = {
                            coroutine.launch {
                                runCatching { api.markNotificationsRead(null) }
                                unreadNotifications = 0
                                notifications = notifications.map { it.copy(isRead = true) }
                            }
                        }) {
                            Text(s.markAllRead, fontSize = 11.sp, color = FicgPink)
                        }
                    }
                }
            },
            text = {
                if (notifications.isEmpty()) {
                    Text(s.noNotifications, fontSize = 13.sp, color = FicgMuted)
                } else {
                    LazyColumn(modifier = Modifier.heightIn(max = 320.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(notifications, key = { it.id }) { n ->
                            Surface(
                                shape = RoundedCornerShape(10.dp),
                                color = if (n.isRead) MaterialTheme.colorScheme.surfaceVariant else FicgPink.copy(alpha = 0.14f),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(n.title, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                    Text(n.body, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    if (n.createdAt.length >= 16) {
                                        Text(n.createdAt.substring(0, 16).replace("T", " "), fontSize = 10.sp, color = FicgMuted)
                                    }
                                }
                            }
                        }
                    }
                }
            },
            confirmButton = {
                TextButton(onClick = { showNotificationsDialog = false }) { Text("OK") }
            }
        )
    }
}
