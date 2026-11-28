package com.faceintel.ficg

import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.data.FicgLocalDb
import com.faceintel.ficg.data.SecureTokenStore
import com.faceintel.ficg.data.SyncWorker
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.isRtlLanguage
import com.faceintel.ficg.model.*
import com.faceintel.ficg.ui.screens.*
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        SyncWorker.schedule(applicationContext)
        setContent {
            FicgRootApp()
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

    val s = getStrings(language)
    val layoutDir = if (isRtlLanguage(language)) LayoutDirection.Rtl else LayoutDirection.Ltr

    fun syncAll(forceBundle: Boolean = false) {
        coroutine.launch {
            isOnline = checkNetworkAvailable(context)
            if (!isOnline) return@launch

            runCatching { api.fetchCountries() }.onSuccess { if (it.isNotEmpty()) countries = it }
            runCatching { api.fetchMe() }.onSuccess { me ->
                if (me != null) {
                    user = me
                    activeCountryCode = me.countryCode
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
            runCatching { api.fetchPosts(scope.apiValue, activeCountryCode) }.onSuccess {
                posts = it
                localDb.cachePosts(it)
            }
            runCatching { api.fetchVideos(false) }.onSuccess { videos = it }
        }
    }

    LaunchedEffect(Unit) {
        syncAll(false)
    }

    LaunchedEffect(activeCountryCode, scope) {
        if (!checkNetworkAvailable(context)) return@LaunchedEffect
        runCatching { api.fetchPosts(scope.apiValue, activeCountryCode) }.onSuccess {
            posts = it
            localDb.cachePosts(it)
        }
        runCatching { api.fetchHome(activeCountryCode) }.onSuccess {
            suggestions = it.suggestions
            communities = it.communities
        }
    }

    CompositionLocalProvider(LocalLayoutDirection provides layoutDir) {
        FicgTheme(darkTheme = darkTheme) {
            Scaffold(
                containerColor = MaterialTheme.colorScheme.background,
                topBar = {
                    Surface(color = MaterialTheme.colorScheme.surface, tonalElevation = 4.dp) {
                        Column {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "FACE INTEL · FICG",
                                    fontWeight = FontWeight.ExtraBold,
                                    fontSize = 17.sp,
                                    color = FicgPink
                                )
                                Text(
                                    text = if (isOnline) s.onlineReady else s.offlineBanner,
                                    fontSize = 11.sp,
                                    color = if (isOnline) FicgGreen else FicgGold
                                )
                            }
                            HorizontalDivider(color = FicgPink.copy(alpha = 0.25f))
                        }
                    }
                },
                bottomBar = {
                    NavigationBar(containerColor = MaterialTheme.colorScheme.surface) {
                        val items = listOf(
                            Triple(AppTab.HOME, Icons.Default.Home, s.navHome),
                            Triple(AppTab.REELS, Icons.Default.PlayArrow, s.navReels),
                            Triple(AppTab.GAMES, Icons.Default.Star, s.navGames),
                            Triple(AppTab.CHAT, Icons.Default.Email, s.navChat),
                            Triple(AppTab.PROFILE, Icons.Default.Person, s.navProfile)
                        )
                        items.forEach { (tab, icon, label) ->
                            NavigationBarItem(
                                selected = activeTab == tab,
                                onClick = { activeTab = tab },
                                icon = { Icon(icon, contentDescription = label) },
                                label = { Text(label, fontSize = 10.sp, maxLines = 1) },
                                colors = NavigationBarItemDefaults.colors(
                                    selectedIconColor = FicgPink,
                                    selectedTextColor = FicgPink,
                                    indicatorColor = FicgPink.copy(alpha = 0.14f)
                                )
                            )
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
                            api = api,
                            onRefreshVideos = { trending ->
                                coroutine.launch {
                                    runCatching { api.fetchVideos(trending) }.onSuccess { videos = it }
                                }
                            },
                            onNavigateToAuth = { activeTab = AppTab.PROFILE }
                        )

                        AppTab.GAMES -> GamesCodesScreen(
                            language = language,
                            games = games,
                            news = news,
                            codes = codes,
                            savedKeys = savedKeys,
                            manifest = manifest,
                            initialGameFilter = gamesFilter,
                            api = api,
                            onToggleSaveOffline = { key -> savedKeys = localDb.toggleSavedKey(key) },
                            onSyncNow = { syncAll(true) }
                        )

                        AppTab.CHAT -> FriendsChatScreen(
                            language = language,
                            user = user,
                            api = api,
                            onNavigateToAuth = { activeTab = AppTab.PROFILE }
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
                    }
                }
            }
        }
    }
}
