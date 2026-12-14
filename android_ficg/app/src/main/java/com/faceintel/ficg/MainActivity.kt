package com.faceintel.ficg

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.EnterTransition
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.data.FicgLocalDb
import com.faceintel.ficg.data.SecureTokenStore
import com.faceintel.ficg.data.SyncWorker
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.isRtlLanguage
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.*
import com.faceintel.ficg.ui.components.FaceIntelHeaderBadge
import com.faceintel.ficg.ui.components.FaceIntelSplashScreen
import com.faceintel.ficg.ui.components.FicgBrandLogo
import com.faceintel.ficg.ui.components.UserBadgesRow
import com.faceintel.ficg.ui.screens.*
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SyncWorker.schedule(applicationContext)
        setContent {
            val context = LocalContext.current
            val splashReducedMotion = remember { SecureTokenStore(context).getReducedMotion() }
            var showSplash by rememberSaveable { mutableStateOf(true) }

            Box(modifier = Modifier.fillMaxSize()) {
                FicgRootApp()

                AnimatedVisibility(
                    visible = showSplash,
                    enter = EnterTransition.None,
                    exit = fadeOut(
                        animationSpec = tween(
                            durationMillis = 450,
                            easing = FastOutSlowInEasing
                        )
                    )
                ) {
                    FaceIntelSplashScreen(
                        reducedMotion = splashReducedMotion,
                        onFinished = { showSplash = false }
                    )
                }
            }
        }
    }
}

private fun checkNetworkAvailable(context: Context): Boolean {
    val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager
    val net = cm.activeNetwork ?: return false
    val caps = cm.getNetworkCapabilities(net) ?: return false
    return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
}

@Composable
fun FicgRootApp() {
    val context = LocalContext.current
    val store = remember { SecureTokenStore(context) }
    val localDb = remember { FicgLocalDb(context) }
    val api = remember { FicgApiClient(store) }
    val coroutine = rememberCoroutineScope()

    var activeTab by remember { mutableStateOf(AppTab.HOME) }
    var language by remember { mutableStateOf(store.getLanguage()) }
    var darkTheme by remember { mutableStateOf(store.getDarkTheme()) }
    var fontScale by remember { mutableStateOf(store.getFontScale()) }
    var highContrast by remember { mutableStateOf(store.getHighContrast()) }
    var reducedMotion by remember { mutableStateOf(store.getReducedMotion()) }
    var isOnline by remember { mutableStateOf(checkNetworkAvailable(context)) }

    var user by remember { mutableStateOf<UserProfile?>(null) }
    var countries by remember { mutableStateOf(FicgLocalDb.DEFAULT_COUNTRIES) }
    var activeCountryCode by remember { mutableStateOf(store.getCountryCode()) }
    var scope by remember { mutableStateOf(CountryScope.WORLD) }

    var games by remember { mutableStateOf(localDb.readGames()) }
    var news by remember { mutableStateOf(localDb.readNews()) }
    var codes by remember { mutableStateOf(localDb.readCodes()) }
    var savedKeys by remember { mutableStateOf(localDb.readSavedKeys()) }
    var manifest by remember { mutableStateOf(localDb.readManifest()) }
    var posts by remember { mutableStateOf(localDb.readCachedPosts()) }
    var videos by remember { mutableStateOf<List<ShortVideo>>(emptyList()) }
    var suggestions by remember { mutableStateOf<List<FriendSuggestion>>(emptyList()) }
    var communities by remember { mutableStateOf<List<CountryCommunitySummary>>(emptyList()) }
    var gamesFilter by remember { mutableStateOf("all") }

    var feedLoading by remember { mutableStateOf(false) }
    var feedError by remember { mutableStateOf("") }
    var videosLoading by remember { mutableStateOf(false) }
    var videosError by remember { mutableStateOf("") }
    var chatUnreadCount by remember { mutableStateOf(0) }
    var unreadNotifCount by remember { mutableStateOf(0) }
    var notificationsList by remember { mutableStateOf<List<UserNotificationItem>>(emptyList()) }

    var showSearchDialog by remember { mutableStateOf(false) }
    var searchQuery by remember { mutableStateOf("") }
    var playerResults by remember { mutableStateOf<List<PlayerSearchResult>>(emptyList()) }
    var searchingPlayers by remember { mutableStateOf(false) }
    val sentFriendIds = remember { mutableStateMapOf<String, Boolean>() }

    var showNotificationsDialog by remember { mutableStateOf(false) }
    var showCreateDialog by remember { mutableStateOf(false) }
    var gamesDropdownExpanded by remember { mutableStateOf(false) }
    var reelsUploadSignal by remember { mutableStateOf(0) }

    val s = getStrings(language)
    val extra = getExtraStrings(language)
    val layoutDir = if (isRtlLanguage(language)) LayoutDirection.Rtl else LayoutDirection.Ltr
    val baseDensity = LocalDensity.current

    fun syncAll(forceBundle: Boolean = false) {
        coroutine.launch {
            isOnline = checkNetworkAvailable(context)
            if (!isOnline) {
                feedLoading = false
                feedError = translateErrorCode("ERR_NO_INTERNET", language)
                return@launch
            }
            feedLoading = true
            feedError = ""

            runCatching { api.fetchCountries() }.onSuccess { if (it.isNotEmpty()) countries = it }
            runCatching { api.fetchMe() }.onSuccess { me ->
                if (me != null) {
                    user = me
                    activeCountryCode = me.countryCode
                    runCatching { api.fetchNotifications() }.onSuccess { n ->
                        notificationsList = n.notifications
                        unreadNotifCount = n.unreadNotifications
                        chatUnreadCount = n.unreadMessages + n.pendingFriendRequests
                    }
                } else {
                    user = null
                    notificationsList = emptyList()
                    unreadNotifCount = 0
                    chatUnreadCount = 0
                }
            }.onFailure { err ->
                if (err is ApiException && err.errorCode == "ERR_INVALID_LOGIN") {
                    runCatching { store.setSessionToken(null) }
                    user = null
                    notificationsList = emptyList()
                    unreadNotifCount = 0
                    chatUnreadCount = 0
                }
            }
            runCatching {
                val localMan = localDb.readManifest()
                val srvMan = api.fetchSyncManifest()
                if (forceBundle || localMan == null || srvMan.releaseVersion > localMan.releaseVersion) {
                    val bundle = api.fetchSyncBundle()
                    localDb.writeBundle(bundle.manifest, bundle.games, bundle.news, bundle.codes)
                    manifest = bundle.manifest
                    games = bundle.games
                    news = bundle.news
                    codes = bundle.codes
                }
            }
            runCatching { api.fetchHome(activeCountryCode) }.onSuccess {
                if (it.games.isNotEmpty()) games = it.games
                suggestions = it.suggestions
                communities = it.communities
            }
            runCatching { api.fetchGames() }.onSuccess {
                if (it.games.isNotEmpty()) games = it.games
            }
            try {
                val freshPosts = api.fetchPosts(scope.apiValue, activeCountryCode)
                posts = freshPosts
                localDb.cachePosts(freshPosts)
            } catch (e: Exception) {
                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                feedError = translateErrorCode(code, language)
            } finally {
                feedLoading = false
            }

            videosLoading = true
            videosError = ""
            try {
                videos = api.fetchVideos(false)
            } catch (e: Exception) {
                val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                videosError = translateErrorCode(code, language)
            } finally {
                videosLoading = false
            }
        }
    }

    LaunchedEffect(Unit) {
        syncAll(false)
    }

    LaunchedEffect(activeCountryCode, scope) {
        if (!checkNetworkAvailable(context)) return@LaunchedEffect
        feedLoading = true
        feedError = ""
        try {
            val freshPosts = api.fetchPosts(scope.apiValue, activeCountryCode)
            posts = freshPosts
            localDb.cachePosts(freshPosts)
        } catch (e: Exception) {
            val code = if (e is ApiException) e.errorCode else (e.message ?: "")
            feedError = translateErrorCode(code, language)
        } finally {
            feedLoading = false
        }
        runCatching { api.fetchHome(activeCountryCode) }.onSuccess {
            suggestions = it.suggestions
            communities = it.communities
        }
    }

    LaunchedEffect(showSearchDialog, searchQuery, user?.id) {
        if (!showSearchDialog || user == null || searchQuery.trim().length < 2) {
            playerResults = emptyList()
            searchingPlayers = false
            return@LaunchedEffect
        }
        searchingPlayers = true
        delay(250)
        playerResults = runCatching { api.searchPlayers(searchQuery.trim()) }.getOrDefault(emptyList())
        searchingPlayers = false
    }

    val totalBellBadge = unreadNotifCount + chatUnreadCount

    CompositionLocalProvider(
        LocalLayoutDirection provides layoutDir,
        LocalDensity provides Density(baseDensity.density, baseDensity.fontScale * fontScale)
    ) {
        FicgTheme(darkTheme = darkTheme, highContrast = highContrast) {
            Scaffold(
                containerColor = MaterialTheme.colorScheme.background,
                topBar = {
                    Surface(
                        color = MaterialTheme.colorScheme.surface,
                        tonalElevation = 4.dp
                    ) {
                        Column(modifier = Modifier.statusBarsPadding()) {
                            // Row 1: Brand Mark + Online Dot + Search + Notification Bell (+ Top-Right FACE INTEL Logo)
                            val isRtl = layoutDir == LayoutDirection.Rtl
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 10.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    if (isRtl) {
                                        FaceIntelHeaderBadge(darkTheme = darkTheme)
                                    }
                                    FicgBrandLogo(
                                        modifier = Modifier.clickable { activeTab = AppTab.HOME }
                                    )
                                }

                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(8.dp)
                                            .clip(CircleShape)
                                            .background(if (isOnline) FicgGreen else FicgGold)
                                    )

                                    Box(
                                        modifier = Modifier
                                            .size(40.dp)
                                            .clip(CircleShape)
                                            .background(MaterialTheme.colorScheme.surfaceVariant)
                                            .border(1.dp, FicgPurpleGlow.copy(alpha = 0.28f), CircleShape)
                                            .clickable { showSearchDialog = true },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            Icons.Default.Search,
                                            contentDescription = s.searchEverythingHint,
                                            tint = MaterialTheme.colorScheme.onSurface,
                                            modifier = Modifier.size(20.dp)
                                        )
                                    }

                                    BadgedBox(
                                        badge = {
                                            if (totalBellBadge > 0) {
                                                Badge(containerColor = Color(0xFFEF4444)) {
                                                    Text(
                                                        text = if (totalBellBadge > 99) "99+" else totalBellBadge.toString(),
                                                        color = Color.White,
                                                        fontSize = 9.sp,
                                                        fontWeight = FontWeight.Bold
                                                    )
                                                }
                                            }
                                        }
                                    ) {
                                        Box(
                                            modifier = Modifier
                                                .size(40.dp)
                                                .clip(CircleShape)
                                                .background(MaterialTheme.colorScheme.surfaceVariant)
                                                .border(1.dp, FicgPurpleGlow.copy(alpha = 0.28f), CircleShape)
                                                .clickable {
                                                    showNotificationsDialog = true
                                                    if (user != null) {
                                                        coroutine.launch {
                                                            runCatching { api.fetchNotifications() }.onSuccess { n ->
                                                                notificationsList = n.notifications
                                                                unreadNotifCount = n.unreadNotifications
                                                                chatUnreadCount = n.unreadMessages + n.pendingFriendRequests
                                                            }
                                                        }
                                                    }
                                                },
                                            contentAlignment = Alignment.Center
                                        ) {
                                            Icon(
                                                Icons.Default.Notifications,
                                                contentDescription = s.notificationsTitle,
                                                tint = MaterialTheme.colorScheme.onSurface,
                                                modifier = Modifier.size(20.dp)
                                            )
                                        }
                                    }

                                    if (!isRtl) {
                                        FaceIntelHeaderBadge(darkTheme = darkTheme)
                                    }
                                }
                            }

                            // Row 2: Quick Category Strip matching mockup (Home pill | Short Videos | Games v)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                val homeSelected = activeTab == AppTab.HOME
                                Box(
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(36.dp)
                                        .clip(RoundedCornerShape(50))
                                        .then(
                                            if (homeSelected) {
                                                Modifier.background(
                                                    Brush.horizontalGradient(listOf(FicgViolet, FicgPurple))
                                                )
                                            } else {
                                                Modifier
                                                    .background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f))
                                                    .border(1.dp, FicgPurpleGlow.copy(alpha = 0.2f), RoundedCornerShape(50))
                                            }
                                        )
                                        .clickable { activeTab = AppTab.HOME },
                                    contentAlignment = Alignment.Center
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp),
                                        modifier = Modifier.padding(horizontal = 8.dp)
                                    ) {
                                        Icon(
                                            Icons.Default.Home,
                                            contentDescription = null,
                                            tint = if (homeSelected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Text(
                                            text = s.navHomeFull,
                                            color = if (homeSelected) Color.White else MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                }

                                val reelsSelected = activeTab == AppTab.REELS
                                Column(
                                    modifier = Modifier
                                        .weight(1f)
                                        .clip(RoundedCornerShape(12.dp))
                                        .clickable { activeTab = AppTab.REELS }
                                        .padding(vertical = 4.dp, horizontal = 4.dp),
                                    horizontalAlignment = Alignment.CenterHorizontally
                                ) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(5.dp)
                                    ) {
                                        Icon(
                                            Icons.Default.PlayArrow,
                                            contentDescription = null,
                                            tint = if (reelsSelected) FicgPurpleGlow else MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(16.dp)
                                        )
                                        Text(
                                            text = s.navReelsFull,
                                            color = if (reelsSelected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 11.sp,
                                            fontWeight = if (reelsSelected) FontWeight.Bold else FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis
                                        )
                                    }
                                    Spacer(Modifier.height(4.dp))
                                    Box(
                                        modifier = Modifier
                                            .fillMaxWidth(0.75f)
                                            .height(2.5.dp)
                                            .clip(RoundedCornerShape(2.dp))
                                            .background(
                                                if (reelsSelected) {
                                                    Brush.horizontalGradient(listOf(FicgViolet, FicgPurpleGlow, FicgPink))
                                                } else {
                                                    Brush.horizontalGradient(listOf(Color.Transparent, Color.Transparent))
                                                }
                                            )
                                    )
                                }

                                val gamesSelected = activeTab == AppTab.GAMES
                                Box(modifier = Modifier.wrapContentSize(Alignment.TopEnd)) {
                                    Row(
                                        modifier = Modifier
                                            .height(36.dp)
                                            .clip(RoundedCornerShape(50))
                                            .then(
                                                if (gamesSelected) {
                                                    Modifier
                                                        .background(FicgPurple.copy(alpha = 0.26f))
                                                        .border(1.dp, FicgPurpleGlow, RoundedCornerShape(50))
                                                } else {
                                                    Modifier
                                                }
                                            )
                                            .clickable { gamesDropdownExpanded = true }
                                            .padding(horizontal = 10.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(4.dp)
                                    ) {
                                        Text("🎮", fontSize = 13.sp)
                                        Text(
                                            text = s.navGamesShort,
                                            color = if (gamesSelected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1
                                        )
                                        Icon(
                                            Icons.Default.KeyboardArrowDown,
                                            contentDescription = null,
                                            tint = if (gamesSelected) FicgPurpleGlow else MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(16.dp)
                                        )
                                    }

                                    DropdownMenu(
                                        expanded = gamesDropdownExpanded,
                                        onDismissRequest = { gamesDropdownExpanded = false }
                                    ) {
                                        DropdownMenuItem(
                                            text = {
                                                Text(s.allGames, fontWeight = FontWeight.Bold, color = FicgPurpleGlow)
                                            },
                                            onClick = {
                                                gamesFilter = "all"
                                                activeTab = AppTab.GAMES
                                                gamesDropdownExpanded = false
                                            }
                                        )
                                        HorizontalDivider()
                                        games.forEach { g ->
                                            DropdownMenuItem(
                                                text = {
                                                    Row(
                                                        modifier = Modifier.fillMaxWidth(),
                                                        horizontalArrangement = Arrangement.SpaceBetween,
                                                        verticalAlignment = Alignment.CenterVertically
                                                    ) {
                                                        Text("🎮 ${g.name}", fontSize = 13.sp)
                                                        Spacer(Modifier.width(8.dp))
                                                        Text(g.category, fontSize = 10.sp, color = FicgMuted)
                                                    }
                                                },
                                                onClick = {
                                                    gamesFilter = g.id
                                                    activeTab = AppTab.GAMES
                                                    gamesDropdownExpanded = false
                                                }
                                            )
                                        }
                                    }
                                }
                            }

                            // Row 3: Compact Scrollable Hub Strip (Explore & XP | Clubs & Live | Marketplace)
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .horizontalScroll(rememberScrollState())
                                    .padding(start = 12.dp, end = 12.dp, bottom = 6.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                listOf(
                                    Triple(AppTab.EXPLORE, "✨ ${extra.navExplore}", Icons.Default.Explore),
                                    Triple(AppTab.COMMUNITY, "🛡️ ${extra.navCommunity}", Icons.Default.Groups),
                                    Triple(AppTab.MARKETPLACE, "🛒 ${extra.navMarketplace}", Icons.Default.Storefront)
                                ).forEach { (tab, label, _) ->
                                    val selected = activeTab == tab
                                    Surface(
                                        shape = RoundedCornerShape(50),
                                        color = if (selected) {
                                            FicgPurple.copy(alpha = 0.28f)
                                        } else {
                                            MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f)
                                        },
                                        modifier = Modifier
                                            .border(
                                                1.dp,
                                                if (selected) FicgPurpleGlow else FicgPurpleGlow.copy(alpha = 0.2f),
                                                RoundedCornerShape(50)
                                            )
                                            .clickable { activeTab = tab }
                                    ) {
                                        Text(
                                            text = label,
                                            color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                                            fontSize = 11.sp,
                                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                            maxLines = 1,
                                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp)
                                        )
                                    }
                                }
                            }

                            HorizontalDivider(color = FicgPurple.copy(alpha = 0.25f))
                        }
                    }
                },
                bottomBar = {
                    Surface(
                        color = MaterialTheme.colorScheme.surface,
                        tonalElevation = 8.dp
                    ) {
                        Column(modifier = Modifier.navigationBarsPadding()) {
                            HorizontalDivider(color = FicgPurple.copy(alpha = 0.28f))
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(66.dp)
                                    .padding(horizontal = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceAround
                            ) {
                                BottomNavSlot(
                                    icon = Icons.Default.Home,
                                    label = s.navHomeFull,
                                    selected = activeTab == AppTab.HOME,
                                    modifier = Modifier.weight(1f),
                                    onClick = { activeTab = AppTab.HOME }
                                )

                                BottomNavSlot(
                                    icon = Icons.Default.PlayArrow,
                                    label = s.navReelsFull,
                                    selected = activeTab == AppTab.REELS,
                                    showUnderline = activeTab == AppTab.REELS,
                                    modifier = Modifier.weight(1f),
                                    onClick = { activeTab = AppTab.REELS }
                                )

                                Box(
                                    modifier = Modifier.weight(0.85f),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .offset(y = (-6).dp)
                                            .size(50.dp)
                                            .clip(CircleShape)
                                            .background(
                                                Brush.linearGradient(listOf(FicgViolet, FicgPurpleGlow, FicgPink))
                                            )
                                            .border(2.dp, Color.White.copy(alpha = 0.28f), CircleShape)
                                            .clickable { showCreateDialog = true },
                                        contentAlignment = Alignment.Center
                                    ) {
                                        Icon(
                                            Icons.Default.Add,
                                            contentDescription = s.createActionTitle,
                                            tint = Color.White,
                                            modifier = Modifier.size(28.dp)
                                        )
                                    }
                                }

                                BottomNavSlot(
                                    icon = Icons.Default.Email,
                                    label = s.navFriendsShort,
                                    selected = activeTab == AppTab.CHAT,
                                    badgeCount = chatUnreadCount,
                                    modifier = Modifier.weight(1f),
                                    onClick = { activeTab = AppTab.CHAT }
                                )

                                BottomNavSlot(
                                    icon = Icons.Default.Person,
                                    label = s.navProfileFull,
                                    selected = activeTab == AppTab.PROFILE,
                                    modifier = Modifier.weight(1f),
                                    onClick = { activeTab = AppTab.PROFILE }
                                )
                            }
                        }
                    }
                }
            ) { innerPadding ->
                Box(modifier = Modifier.fillMaxSize().padding(innerPadding)) {
                    when (activeTab) {
                        AppTab.HOME -> HomeScreen(
                            language = language,
                            user = user,
                            countries = countries,
                            activeCountryCode = activeCountryCode,
                            onChangeCountryCode = {
                                activeCountryCode = it
                                store.setCountryCode(it)
                            },
                            scope = scope,
                            onChangeScope = { scope = it },
                            games = games,
                            posts = posts,
                            suggestions = suggestions,
                            communities = communities,
                            isLoading = feedLoading,
                            feedError = feedError,
                            api = api,
                            onRefreshFeed = { syncAll(false) },
                            onSelectGame = { gId ->
                                gamesFilter = gId
                                activeTab = AppTab.GAMES
                            },
                            onNavigateToAuth = { activeTab = AppTab.PROFILE }
                        )

                        AppTab.REELS -> ReelsScreen(
                            language = language,
                            user = user,
                            games = games,
                            videos = videos,
                            isLoading = videosLoading,
                            videosError = videosError,
                            api = api,
                            onRefreshVideos = { trending ->
                                coroutine.launch {
                                    videosLoading = true
                                    videosError = ""
                                    try {
                                        videos = api.fetchVideos(trending)
                                    } catch (e: Exception) {
                                        val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                        videosError = translateErrorCode(code, language)
                                    } finally {
                                        videosLoading = false
                                    }
                                }
                            },
                            onNavigateToAuth = { activeTab = AppTab.PROFILE },
                            openUploadSignal = reelsUploadSignal,
                            onOpenGameHub = { gId ->
                                gamesFilter = gId
                                activeTab = AppTab.GAMES
                            }
                        )

                        AppTab.GAMES -> GamesCodesScreen(
                            language = language,
                            user = user,
                            games = games,
                            news = news,
                            codes = codes,
                            savedKeys = savedKeys,
                            manifest = manifest,
                            initialGameFilter = gamesFilter,
                            api = api,
                            onToggleSaveOffline = { key -> savedKeys = localDb.toggleSavedKey(key) },
                            onSyncNow = { syncAll(true) },
                            onNavigateToAuth = { activeTab = AppTab.PROFILE },
                            onGameFollowChanged = { syncAll(false) }
                        )

                        AppTab.CHAT -> FriendsChatScreen(
                            language = language,
                            user = user,
                            api = api,
                            onNavigateToAuth = { activeTab = AppTab.PROFILE },
                            onUnreadCountChange = { chatUnreadCount = it }
                        )

                        AppTab.PROFILE -> ProfileAuthScreen(
                            language = language,
                            onChangeLanguage = {
                                language = it
                                store.setLanguage(it)
                            },
                            darkTheme = darkTheme,
                            onToggleTheme = {
                                darkTheme = it
                                store.setDarkTheme(it)
                            },
                            fontScale = fontScale,
                            onFontScaleChange = {
                                fontScale = it
                                store.setFontScale(it)
                            },
                            highContrast = highContrast,
                            onHighContrastChange = {
                                highContrast = it
                                store.setHighContrast(it)
                            },
                            reducedMotion = reducedMotion,
                            onReducedMotionChange = {
                                reducedMotion = it
                                store.setReducedMotion(it)
                            },
                            user = user,
                            onUserChange = { next ->
                                user = next
                                if (next != null) {
                                    activeCountryCode = next.countryCode
                                    store.setCountryCode(next.countryCode)
                                    language = next.language
                                    store.setLanguage(next.language)
                                }
                                syncAll(false)
                            },
                            countries = countries,
                            api = api,
                            store = store,
                            onSyncNow = { syncAll(true) }
                        )

                        AppTab.EXPLORE -> ExploreKnowledgeScreen(
                            language = language,
                            user = user,
                            games = games,
                            api = api,
                            onNavigateToAuth = { activeTab = AppTab.PROFILE },
                            onOpenReels = { activeTab = AppTab.REELS }
                        )

                        AppTab.MARKETPLACE -> MarketplaceScreen(
                            language = language,
                            user = user,
                            api = api,
                            onNavigateToAuth = { activeTab = AppTab.PROFILE }
                        )

                        AppTab.COMMUNITY -> CommunityHubScreen(
                            language = language,
                            user = user,
                            games = games,
                            api = api,
                            onNavigateToAuth = { activeTab = AppTab.PROFILE }
                        )
                    }
                }
            }

            // Center + Quick Create Dialog
            if (showCreateDialog) {
                AlertDialog(
                    onDismissRequest = { showCreateDialog = false },
                    title = { Text(s.createActionTitle, fontWeight = FontWeight.Bold) },
                    text = {
                        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Button(
                                onClick = {
                                    showCreateDialog = false
                                    if (user == null) {
                                        activeTab = AppTab.PROFILE
                                    } else {
                                        activeTab = AppTab.REELS
                                        reelsUploadSignal++
                                    }
                                },
                                colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Default.PlayArrow, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text(s.uploadVideo, fontWeight = FontWeight.Bold)
                            }

                            OutlinedButton(
                                onClick = {
                                    showCreateDialog = false
                                    activeTab = if (user == null) AppTab.PROFILE else AppTab.HOME
                                },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Icon(Icons.Default.Home, contentDescription = null, modifier = Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text(s.createPostOption, fontWeight = FontWeight.SemiBold)
                            }
                        }
                    },
                    confirmButton = {},
                    dismissButton = {
                        TextButton(onClick = { showCreateDialog = false }) { Text("✕") }
                    }
                )
            }

            // Global Search Dialog (Games + Players)
            if (showSearchDialog) {
                val matchedGames = remember(games, searchQuery) {
                    val q = searchQuery.trim().lowercase()
                    if (q.isBlank()) games.take(6) else games.filter {
                        it.name.lowercase().contains(q) ||
                            it.category.lowercase().contains(q) ||
                            it.genre.lowercase().contains(q)
                    }
                }
                AlertDialog(
                    onDismissRequest = { showSearchDialog = false },
                    title = { Text(s.searchEverythingHint, fontSize = 15.sp, fontWeight = FontWeight.Bold) },
                    text = {
                        Column(
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.heightIn(max = 400.dp)
                        ) {
                            OutlinedTextField(
                                value = searchQuery,
                                onValueChange = { searchQuery = it },
                                placeholder = { Text(s.searchEverythingHint, fontSize = 12.sp) },
                                singleLine = true,
                                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                                modifier = Modifier.fillMaxWidth()
                            )

                            LazyColumn(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                if (matchedGames.isNotEmpty()) {
                                    item {
                                        Text(
                                            text = s.popularGames,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = FicgPurpleGlow
                                        )
                                    }
                                    items(matchedGames, key = { "game_${it.id}" }) { g ->
                                        Surface(
                                            shape = RoundedCornerShape(12.dp),
                                            color = MaterialTheme.colorScheme.surfaceVariant,
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .clickable {
                                                    gamesFilter = g.id
                                                    activeTab = AppTab.GAMES
                                                    showSearchDialog = false
                                                }
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(10.dp),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Text("🎮 ${g.name}", fontWeight = FontWeight.SemiBold, fontSize = 13.sp)
                                                Text(g.category, fontSize = 11.sp, color = FicgMuted)
                                            }
                                        }
                                    }
                                }

                                if (searchingPlayers) {
                                    item {
                                        CircularProgressIndicator(
                                            modifier = Modifier.size(20.dp),
                                            color = FicgPurple
                                        )
                                    }
                                }

                                if (playerResults.isNotEmpty()) {
                                    item {
                                        Text(
                                            text = s.findPlayersTab,
                                            fontSize = 11.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = FicgPink
                                        )
                                    }
                                    items(playerResults, key = { "player_${it.id}" }) { p ->
                                        Surface(
                                            shape = RoundedCornerShape(12.dp),
                                            color = MaterialTheme.colorScheme.surfaceVariant,
                                            modifier = Modifier.fillMaxWidth()
                                        ) {
                                            Row(
                                                modifier = Modifier.padding(10.dp),
                                                horizontalArrangement = Arrangement.SpaceBetween,
                                                verticalAlignment = Alignment.CenterVertically
                                            ) {
                                                Column(modifier = Modifier.weight(1f)) {
                                                    Text(p.displayName, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                                    Text("@${p.username}", fontSize = 11.sp, color = FicgMuted)
                                                    UserBadgesRow(
                                                        isVip = p.isVip,
                                                        platforms = p.platforms,
                                                        language = language,
                                                        maxPlatforms = 2
                                                    )
                                                }
                                                val alreadySent = sentFriendIds[p.id] == true || p.relation == "outgoing_pending"
                                                val isFriend = p.relation == "friends"
                                                if (!isFriend && p.id != user?.id) {
                                                    TextButton(
                                                        enabled = !alreadySent,
                                                        onClick = {
                                                            coroutine.launch {
                                                                runCatching { api.sendFriendRequest(p.id) }
                                                                    .onSuccess { sentFriendIds[p.id] = true }
                                                            }
                                                        }
                                                    ) {
                                                        Text(
                                                            if (alreadySent) s.requestSentLabel else s.addFriend,
                                                            fontSize = 11.sp,
                                                            color = if (alreadySent) FicgGreen else FicgPurpleGlow
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    },
                    confirmButton = {},
                    dismissButton = {
                        TextButton(onClick = { showSearchDialog = false }) { Text("✕") }
                    }
                )
            }

            // Notifications Dialog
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
                            if (user != null && notificationsList.isNotEmpty()) {
                                TextButton(
                                    onClick = {
                                        coroutine.launch {
                                            runCatching { api.markNotificationsRead(null) }.onSuccess {
                                                unreadNotifCount = 0
                                                notificationsList = notificationsList.map { it.copy(isRead = true) }
                                            }
                                        }
                                    }
                                ) {
                                    Text(s.markAllRead, fontSize = 11.sp, color = FicgPurpleGlow)
                                }
                            }
                        }
                    },
                    text = {
                        if (user == null) {
                            Text(s.guestPrompt, fontSize = 13.sp, color = FicgMuted)
                        } else if (notificationsList.isEmpty()) {
                            Text(s.noNotifications, fontSize = 13.sp, color = FicgMuted)
                        } else {
                            LazyColumn(
                                modifier = Modifier.heightIn(max = 320.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp)
                            ) {
                                items(notificationsList, key = { it.id }) { n ->
                                    Surface(
                                        shape = RoundedCornerShape(12.dp),
                                        color = if (n.isRead) {
                                            MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.6f)
                                        } else {
                                            FicgPurple.copy(alpha = 0.22f)
                                        },
                                        modifier = Modifier.fillMaxWidth()
                                    ) {
                                        Column(modifier = Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                            Text(n.title, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                                            if (n.body.isNotBlank()) {
                                                Text(n.body, fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    },
                    confirmButton = {
                        Button(
                            colors = ButtonDefaults.buttonColors(containerColor = FicgPurple),
                            onClick = {
                                showNotificationsDialog = false
                                activeTab = if (user == null) AppTab.PROFILE else AppTab.CHAT
                            }
                        ) {
                            Text(if (user == null) s.loginTitle else s.navFriendsShort)
                        }
                    },
                    dismissButton = {
                        TextButton(onClick = { showNotificationsDialog = false }) { Text("✕") }
                    }
                )
            }
        }
    }
}

@Composable
private fun BottomNavSlot(
    icon: ImageVector,
    label: String,
    selected: Boolean,
    showUnderline: Boolean = false,
    badgeCount: Int = 0,
    modifier: Modifier = Modifier,
    onClick: () -> Unit
) {
    val activeTint = if (selected) FicgPurpleGlow else MaterialTheme.colorScheme.onSurfaceVariant
    Column(
        modifier = modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(onClick = onClick)
            .padding(vertical = 4.dp, horizontal = 2.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        if (badgeCount > 0) {
            BadgedBox(
                badge = {
                    Badge(containerColor = Color(0xFFEF4444)) {
                        Text(
                            text = if (badgeCount > 99) "99+" else badgeCount.toString(),
                            color = Color.White,
                            fontSize = 8.sp,
                            fontWeight = FontWeight.Bold
                        )
                    }
                }
            ) {
                Icon(icon, contentDescription = label, tint = activeTint, modifier = Modifier.size(22.dp))
            }
        } else {
            Icon(icon, contentDescription = label, tint = activeTint, modifier = Modifier.size(22.dp))
        }
        Spacer(Modifier.height(2.dp))
        Text(
            text = label,
            color = if (selected) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
            fontSize = 9.sp,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis
        )
        if (showUnderline) {
            Spacer(Modifier.height(2.dp))
            Box(
                modifier = Modifier
                    .width(26.dp)
                    .height(2.5.dp)
                    .clip(RoundedCornerShape(2.dp))
                    .background(Brush.horizontalGradient(listOf(FicgViolet, FicgPink)))
            )
        }
    }
}
