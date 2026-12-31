package com.faceintel.ficg.ui.screens

import android.content.Intent
import android.util.Base64
import android.net.Uri
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.ui.platform.LocalContext
import coil.compose.AsyncImage
import coil.request.ImageRequest
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.*
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.faceintel.ficg.BuildConfig
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.data.SecureTokenStore
import com.faceintel.ficg.i18n.SUPPORTED_LANGUAGES
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getLanguageLabel
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.*
import com.faceintel.ficg.ui.components.UserBadgesRow
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

private val PLATFORMS = listOf("PC", "Mobile", "PlayStation", "Xbox")

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun ProfileAuthScreen(
    language: String,
    onChangeLanguage: (String) -> Unit,
    darkTheme: Boolean,
    onToggleTheme: (Boolean) -> Unit,
    fontScale: Float = 1.0f,
    onFontScaleChange: (Float) -> Unit = {},
    highContrast: Boolean = false,
    onHighContrastChange: (Boolean) -> Unit = {},
    reducedMotion: Boolean = false,
    onReducedMotionChange: (Boolean) -> Unit = {},
    user: UserProfile?,
    onUserChange: (UserProfile?) -> Unit,
    countries: List<CountryOption>,
    api: FicgApiClient,
    store: SecureTokenStore,
    onSyncNow: () -> Unit
) {
    val s = getStrings(language)
    val extra = getExtraStrings(language)
    val coroutine = rememberCoroutineScope()
    val context = LocalContext.current
    var avatarBusy by remember { mutableStateOf(false) }

    var mode by remember { mutableStateOf("register") }
    var identifier by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var displayName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var birthYear by remember { mutableStateOf("") }
    var countryCode by remember { mutableStateOf("DZ") }
    var regionState by remember { mutableStateOf("") }
    var regLanguage by remember(language) { mutableStateOf(language) }
    var selectedPlatforms by remember { mutableStateOf(listOf("Mobile", "PC")) }
    var isMinor by remember { mutableStateOf(false) }
    var accountType by remember { mutableStateOf("personal") }
    var storeName by remember { mutableStateOf("") }
    var guardianEmail by remember { mutableStateOf("") }

    var editDisplayName by remember(user) { mutableStateOf(user?.displayName ?: "") }
    var editCountryCode by remember(user) { mutableStateOf(user?.countryCode ?: "DZ") }
    var editRegionState by remember(user) { mutableStateOf(user?.regionState ?: "") }
    var editPlatforms by remember(user) { mutableStateOf(user?.platforms ?: listOf("Mobile")) }
    var editBio by remember(user) { mutableStateOf(user?.bio ?: "") }
    var editIsPrivate by remember(user) { mutableStateOf(user?.isPrivate ?: false) }
    var editAllowDm by remember(user) { mutableStateOf(if (user?.allowDmFrom == "nobody") "nobody" else "friends") }
    var editAllowFriendRequests by remember(user) {
        mutableStateOf(if (user?.allowFriendRequestsFrom == "nobody") "nobody" else "everyone")
    }
    var editAllowReposts by remember(user) { mutableStateOf(user?.allowReposts ?: true) }
    var editYoutube by remember(user) { mutableStateOf(user?.socialLinks?.get("youtube") ?: "") }
    var editDiscord by remember(user) { mutableStateOf(user?.socialLinks?.get("discord") ?: "") }

    var vipStatus by remember { mutableStateOf<VipStatusResponse?>(null) }
    var vipPlans by remember { mutableStateOf<List<VipPlan>>(emptyList()) }
    var vipFeedback by remember { mutableStateOf("") }
    var vipLoading by remember { mutableStateOf(false) }
    var gamification by remember { mutableStateOf<GamificationOverview?>(null) }
    var gamificationLoading by remember { mutableStateOf(false) }
    var gamificationMessage by remember { mutableStateOf("") }

    var blockedUsers by remember { mutableStateOf<List<BlockedUserItem>>(emptyList()) }
    var followRequests by remember { mutableStateOf<List<FollowRequestItem>>(emptyList()) }
    var draftsList by remember { mutableStateOf<List<DraftItem>>(emptyList()) }
    var savedVideos by remember { mutableStateOf<List<ShortVideo>>(emptyList()) }
    var savedPosts by remember { mutableStateOf<List<CommunityPost>>(emptyList()) }
    var repostsList by remember { mutableStateOf<List<ProfileRepost>>(emptyList()) }
    var sessionsList by remember { mutableStateOf<List<UserSessionItem>>(emptyList()) }
    var currentPw by remember { mutableStateOf("") }
    var newPw by remember { mutableStateOf("") }
    var securityMsg by remember { mutableStateOf("") }

    var serverUrlInput by remember { mutableStateOf(store.getServerBaseUrl()) }
    var showCountryMenu by remember { mutableStateOf(false) }
    var showStateMenu by remember { mutableStateOf(false) }

    var loading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf("") }
    var successMsg by remember { mutableStateOf("") }

    val avatarPicker = rememberLauncherForActivityResult(ActivityResultContracts.GetContent()) { uri: Uri? ->
        if (uri != null && user != null) {
            coroutine.launch {
                avatarBusy = true
                errorMsg = ""
                try {
                    val mime = context.contentResolver.getType(uri) ?: "image/jpeg"
                    if (mime !in listOf("image/jpeg", "image/png", "image/webp")) {
                        throw ApiException("ERR_UNSUPPORTED_IMAGE_FORMAT", "Unsupported image format")
                    }
                    val bytes = context.contentResolver.openInputStream(uri)?.use { it.readBytes() }
                        ?: throw ApiException("ERR_INVALID_IMAGE", "Could not read image")
                    if (bytes.size > 8 * 1024 * 1024) throw ApiException("ERR_IMAGE_TOO_LARGE", "Image too large")
                    val encoded = Base64.encodeToString(bytes, Base64.NO_WRAP)
                    val updated = api.updateAvatar(mime, encoded)
                    onUserChange(updated)
                    successMsg = if (language == "ar") "تم تحديث صورة الملف الشخصي" else "Profile photo updated"
                } catch (e: Exception) {
                    val code = if (e is ApiException) e.errorCode else (e.message ?: "ERR_INVALID_IMAGE")
                    errorMsg = translateErrorCode(code, language)
                } finally {
                    avatarBusy = false
                }
            }
        }
    }


    val activeCountry = countries.find { it.code == if (user != null) editCountryCode else countryCode } ?: countries.first()
    fun countryName(c: CountryOption): String = if (language == "ar") c.nameAr else c.nameEn

    LaunchedEffect(user?.id) {
        if (user != null) {
            runCatching { api.fetchVipStatus() }.onSuccess { vipStatus = it }
            runCatching { api.fetchVipPlans() }.onSuccess { vipPlans = it.plans }
            gamificationLoading = true
            runCatching { api.fetchGamificationOverview() }
                .onSuccess { gamification = it }
                .onFailure { gamificationMessage = if (language == "ar") "تعذر تحميل XP والتزيينات. أعد المحاولة." else "Could not load XP and cosmetics. Retry." }
            gamificationLoading = false
            runCatching { api.fetchBlockedUsers() }.onSuccess { blockedUsers = it }
            runCatching { api.fetchFollowRequests() }.onSuccess { followRequests = it }
            runCatching { api.fetchDrafts() }.onSuccess { draftsList = it }
            runCatching { api.fetchSavedVideos() }.onSuccess { savedVideos = it }
            runCatching { api.fetchSavedPosts() }.onSuccess { savedPosts = it }
            runCatching { api.fetchProfileReposts(user.id) }.onSuccess { repostsList = it }
            runCatching { api.fetchSessions() }.onSuccess { sessionsList = it }
        } else {
            vipStatus = null
            gamification = null
            gamificationMessage = ""
            blockedUsers = emptyList()
            followRequests = emptyList()
            draftsList = emptyList()
            savedVideos = emptyList()
            savedPosts = emptyList()
            repostsList = emptyList()
            sessionsList = emptyList()
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        // Language & Theme Card
        item {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier
                    .fillMaxWidth()
                    .border(1.dp, FicgPurple.copy(alpha = 0.3f), RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(s.languageLabel, fontWeight = FontWeight.Bold, fontSize = 15.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            FilterChip(
                                selected = darkTheme,
                                onClick = { onToggleTheme(true) },
                                label = { Text(s.darkMode, fontSize = 11.sp) },
                                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
                            )
                            FilterChip(
                                selected = !darkTheme,
                                onClick = { onToggleTheme(false) },
                                label = { Text(s.lightMode, fontSize = 11.sp) },
                                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPurple, selectedLabelColor = Color.White)
                            )
                        }
                    }

                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        SUPPORTED_LANGUAGES.forEach { langMeta ->
                            FilterChip(
                                selected = language == langMeta.code,
                                onClick = {
                                    onChangeLanguage(langMeta.code)
                                    regLanguage = langMeta.code
                                },
                                label = { Text(getLanguageLabel(langMeta, language), fontSize = 11.sp) },
                                colors = FilterChipDefaults.filterChipColors(
                                    selectedContainerColor = FicgPurple,
                                    selectedLabelColor = Color.White
                                )
                            )
                        }
                    }
                }
            }
        }

        if (user == null) {
            item {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, FicgPink.copy(alpha = 0.3f), RoundedCornerShape(16.dp))
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(
                                selected = mode == "register",
                                onClick = { mode = "register"; errorMsg = ""; successMsg = "" },
                                label = { Text(s.registerTitle, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
                            )
                            FilterChip(
                                selected = mode == "login",
                                onClick = { mode = "login"; errorMsg = ""; successMsg = "" },
                                label = { Text(s.loginTitle, fontSize = 12.sp) },
                                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
                            )
                        }

                        if (errorMsg.isNotBlank()) {
                            Surface(color = FicgRose.copy(alpha = 0.14f), shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                                Text(errorMsg, color = FicgRose, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
                            }
                        }
                        if (successMsg.isNotBlank()) {
                            Surface(color = FicgGreen.copy(alpha = 0.14f), shape = RoundedCornerShape(10.dp), modifier = Modifier.fillMaxWidth()) {
                                Text(successMsg, color = FicgGreen, fontSize = 12.sp, modifier = Modifier.padding(10.dp))
                            }
                        }

                        if (mode == "login") {
                            OutlinedTextField(
                                value = identifier,
                                onValueChange = { identifier = it },
                                label = { Text(s.identifierLabel, fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = password,
                                onValueChange = { password = it },
                                label = { Text(s.passwordLabel, fontSize = 12.sp) },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            Button(
                                enabled = !loading,
                                colors = ButtonDefaults.buttonColors(containerColor = FicgPink),
                                modifier = Modifier.fillMaxWidth(),
                                onClick = {
                                    if (identifier.isBlank() || password.isBlank()) {
                                        errorMsg = s.errMissingCredentials
                                        return@Button
                                    }
                                    coroutine.launch {
                                        loading = true
                                        errorMsg = ""
                                        try {
                                            val logged = api.login(identifier.trim(), password)
                                            onUserChange(logged)
                                            onChangeLanguage(logged.language)
                                        } catch (e: Exception) {
                                            val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                            errorMsg = translateErrorCode(code, language)
                                        } finally {
                                            loading = false
                                        }
                                    }
                                }
                            ) {
                                Text(s.loginTitle)
                            }
                        } else {
                            OutlinedTextField(
                                value = username,
                                onValueChange = { username = it },
                                label = { Text(s.usernameLabel, fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = displayName,
                                onValueChange = { displayName = it },
                                label = { Text(s.displayNameLabel, fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = email,
                                onValueChange = { email = it },
                                label = { Text(s.emailLabel, fontSize = 12.sp) },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = password,
                                onValueChange = { password = it },
                                label = { Text(s.passwordLabel, fontSize = 12.sp) },
                                visualTransformation = PasswordVisualTransformation(),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )
                            OutlinedTextField(
                                value = birthYear,
                                onValueChange = { raw ->
                                    val digits = raw.filter { it.isDigit() }.take(4)
                                    birthYear = digits
                                    val yr = digits.toIntOrNull()
                                    val currentYr = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR)
                                    if (yr != null && digits.length == 4 && currentYr - yr in 0..17) {
                                        isMinor = true
                                    }
                                },
                                label = { Text(extra.birthYearLabel, fontSize = 12.sp) },
                                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth()
                            )

                            Box {
                                OutlinedButton(onClick = { showCountryMenu = true }, modifier = Modifier.fillMaxWidth()) {
                                    Text("${s.countryLabel}: ${activeCountry.flag} ${countryName(activeCountry)}")
                                }
                                DropdownMenu(expanded = showCountryMenu, onDismissRequest = { showCountryMenu = false }) {
                                    countries.forEach { c ->
                                        DropdownMenuItem(
                                            text = { Text("${c.flag} ${countryName(c)}") },
                                            onClick = {
                                                countryCode = c.code
                                                regionState = ""
                                                showCountryMenu = false
                                            }
                                        )
                                    }
                                }
                            }

                            Box {
                                OutlinedButton(onClick = { showStateMenu = true }, modifier = Modifier.fillMaxWidth()) {
                                    Text("${s.regionLabel}: ${if (regionState.isBlank()) s.noRegion else regionState}")
                                }
                                DropdownMenu(expanded = showStateMenu, onDismissRequest = { showStateMenu = false }) {
                                    DropdownMenuItem(
                                        text = { Text(s.noRegion) },
                                        onClick = { regionState = ""; showStateMenu = false }
                                    )
                                    activeCountry.states.forEach { st ->
                                        DropdownMenuItem(
                                            text = { Text(st) },
                                            onClick = { regionState = st; showStateMenu = false }
                                        )
                                    }
                                }
                            }

                            Text(s.platformsLabel, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                PLATFORMS.forEach { p ->
                                    val selected = selectedPlatforms.contains(p)
                                    FilterChip(
                                        selected = selected,
                                        onClick = {
                                            selectedPlatforms = if (selected && selectedPlatforms.size > 1) {
                                                selectedPlatforms - p
                                            } else if (!selected) {
                                                selectedPlatforms + p
                                            } else selectedPlatforms
                                        },
                                        label = { Text(p, fontSize = 11.sp) },
                                        colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
                                    )
                                }
                            }

                            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                listOf(
                                    "personal" to extra.accountTypePersonal,
                                    "business" to extra.accountTypeBusiness,
                                    "child" to extra.accountTypeChild
                                ).forEach { (code, lbl) ->
                                    FilterChip(
                                        selected = accountType == code,
                                        onClick = {
                                            accountType = code
                                            if (code == "child") isMinor = true
                                        },
                                        label = { Text(lbl, fontSize = 11.sp) }
                                    )
                                }
                            }

                            if (accountType == "business") {
                                OutlinedTextField(
                                    value = storeName,
                                    onValueChange = { storeName = it },
                                    label = { Text(extra.storeNameLabel, fontSize = 12.sp) },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                            } else if (accountType == "child") {
                                OutlinedTextField(
                                    value = guardianEmail,
                                    onValueChange = { guardianEmail = it },
                                    label = { Text(extra.guardianEmailLabel, fontSize = 12.sp) },
                                    singleLine = true,
                                    modifier = Modifier.fillMaxWidth()
                                )
                            }

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.clickable { isMinor = !isMinor }
                            ) {
                                Checkbox(checked = isMinor || accountType == "child", onCheckedChange = { isMinor = it })
                                Text(s.minorLabel, fontSize = 12.sp)
                            }

                            Button(
                                enabled = !loading,
                                colors = ButtonDefaults.buttonColors(containerColor = FicgPink),
                                modifier = Modifier.fillMaxWidth(),
                                onClick = {
                                    val uClean = username.trim()
                                    val eClean = email.trim().lowercase()
                                    if (uClean.length < 3 || !Regex("^[a-zA-Z0-9_\\-.]+$").matches(uClean)) {
                                        errorMsg = s.errUsernameInvalid
                                        return@Button
                                    }
                                    if (!eClean.contains("@") || eClean.length < 5) {
                                        errorMsg = s.errEmailInvalid
                                        return@Button
                                    }
                                    if (password.length < 6) {
                                        errorMsg = s.errPasswordShort
                                        return@Button
                                    }
                                    val currentYr = java.util.Calendar.getInstance().get(java.util.Calendar.YEAR)
                                    val parsedBirthYear = birthYear.trim().toIntOrNull()
                                    if (birthYear.isBlank()) {
                                        errorMsg = extra.errAgeRequired
                                        return@Button
                                    }
                                    if (parsedBirthYear == null || parsedBirthYear < 1900 || parsedBirthYear > currentYr) {
                                        errorMsg = extra.errInvalidAge
                                        return@Button
                                    }
                                    coroutine.launch {
                                        loading = true
                                        errorMsg = ""
                                        successMsg = ""
                                        try {
                                            val created = api.register(
                                                username = uClean,
                                                displayName = displayName.trim().ifBlank { uClean },
                                                email = eClean,
                                                password = password,
                                                countryCode = countryCode,
                                                regionState = regionState,
                                                language = regLanguage,
                                                platforms = selectedPlatforms,
                                                isMinor = isMinor || accountType == "child" || (currentYr - parsedBirthYear < 18),
                                                accountType = accountType,
                                                storeName = storeName.trim(),
                                                guardianEmail = guardianEmail.trim(),
                                                birthYear = parsedBirthYear
                                            )
                                            onUserChange(created)
                                            onChangeLanguage(created.language)
                                            successMsg = s.registerVerified
                                        } catch (e: Exception) {
                                            val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                            if (code == "ERR_REGISTER_TOKEN_STORAGE") {
                                                mode = "login"
                                                successMsg = translateErrorCode(code, language)
                                            } else {
                                                errorMsg = translateErrorCode(code, language)
                                            }
                                        } finally {
                                            loading = false
                                        }
                                    }
                                }
                            ) {
                                Text(s.registerTitle)
                            }
                        }
                    }
                }
            }
        } else {
            // Active Player Profile (with Golden VIP frame when server-verified VIP)
            item {
                val vipFrame = vipStatus?.isVip ?: user.isVip
                val equippedTheme = gamification?.profileTheme
                val frameColor = when (equippedTheme?.frameId) {
                    "frame-neon-violet" -> Color(0xFF9333EA)
                    "frame-cyber-pink" -> Color(0xFFEC4899)
                    "frame-champion-emerald" -> Color(0xFF10B981)
                    else -> null
                }
                val profileSurface = if (!user.isCelebrityVerified) MaterialTheme.colorScheme.surface else when (equippedTheme?.bgThemeId) {
                    "theme-obsidian-pro" -> Color(0xFF130F21)
                    "theme-celebrity-spectrum" -> Color(0xFF21113D)
                    else -> MaterialTheme.colorScheme.surface
                }
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = profileSurface,
                    contentColor = if (equippedTheme?.bgThemeId == "theme-obsidian-pro" || equippedTheme?.bgThemeId == "theme-celebrity-spectrum") Color.White else MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(
                            if (vipFrame || frameColor != null) 2.dp else 1.dp,
                            if (vipFrame) FicgGold else frameColor ?: FicgPink.copy(alpha = 0.3f),
                            RoundedCornerShape(16.dp)
                        )
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        if (!equippedTheme?.coverId.isNullOrBlank()) {
                            val coverBrush = if (equippedTheme?.coverId == "cover-citadel-glow") {
                                Brush.horizontalGradient(listOf(Color(0xFF0891B2), Color(0xFF7C3AED), Color(0xFFBE185D)))
                            } else {
                                Brush.horizontalGradient(listOf(Color(0xFF312E81), Color(0xFF7C3AED), Color(0xFFBE185D)))
                            }
                            Box(
                                modifier = Modifier.fillMaxWidth().height(72.dp).clip(RoundedCornerShape(10.dp)).background(coverBrush),
                                contentAlignment = Alignment.CenterStart
                            ) {
                                Text(if (language == "ar") "غلاف الملف الشخصي" else "PROFILE COVER", modifier = Modifier.padding(horizontal = 12.dp), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 11.sp)
                            }
                        }
                        if (vipFrame) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(Brush.horizontalGradient(listOf(FicgGold.copy(alpha = 0.2f), FicgPink.copy(alpha = 0.15f))))
                                    .padding(horizontal = 10.dp, vertical = 6.dp)
                            ) {
                                Text(
                                    text = "★ ${s.vipActiveStatus}",
                                    color = FicgGold,
                                    fontWeight = FontWeight.Bold,
                                    fontSize = 11.sp
                                )
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                                modifier = Modifier.weight(1f)
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(64.dp)
                                        .clip(CircleShape)
                                        .background(parseHexColor(user.avatarColor))
                                        .then(if (vipFrame) Modifier.border(2.5.dp, FicgGold, CircleShape) else if (frameColor != null) Modifier.border(2.5.dp, frameColor, CircleShape) else Modifier)
                                        .clickable(enabled = !avatarBusy) { avatarPicker.launch("image/*") },
                                    contentAlignment = Alignment.Center
                                ) {
                                    if (user.avatarUrl.isNotBlank()) {
                                        AsyncImage(
                                            model = ImageRequest.Builder(context)
                                                .data(api.resolveMediaUrl(user.avatarUrl))
                                                .apply { store.getSessionToken()?.let { addHeader("Authorization", "Bearer $it") } }
                                                .crossfade(true)
                                                .build(),
                                            contentDescription = if (language == "ar") "صورة الملف الشخصي" else "Profile photo",
                                            modifier = Modifier.fillMaxSize().clip(CircleShape)
                                        )
                                    } else {
                                        Text(user.displayName.take(2).uppercase(), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                                    }
                                    if (avatarBusy) {
                                        CircularProgressIndicator(modifier = Modifier.size(22.dp), color = Color.White, strokeWidth = 2.dp)
                                    }
                                }
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                    Text(user.displayName, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                                    if (!equippedTheme?.badgeId.isNullOrBlank()) {
                                        Text(if (language == "ar") "★ وسام الموسم" else "★ Season badge", color = FicgGold, fontSize = 10.sp, fontWeight = FontWeight.Bold)
                                    }
                                    Text(if (language == "ar") "اضغط على الصورة لتغييرها" else "Tap photo to change", fontSize = 10.sp, color = FicgPink)
                                    Text("@${user.username} · Lv.${user.level} (${user.xp} XP)", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    UserBadgesRow(
                                        isVip = vipFrame,
                                        isCelebrityVerified = user.isCelebrityVerified,
                                        platforms = user.platforms,
                                        accountType = user.accountType,
                                        level = user.level,
                                        language = language
                                    )
                                    Text("${countryName(activeCountry)}${if (user.regionState.isNotBlank()) " · ${user.regionState}" else ""}", fontSize = 12.sp, color = FicgPink)
                                }
                            }
                            OutlinedButton(onClick = {
                                coroutine.launch {
                                    api.logout()
                                    onUserChange(null)
                                }
                            }) {
                                Text(s.logout, fontSize = 11.sp)
                            }
                        }

                        if (successMsg.isNotBlank()) {
                            Text(successMsg, color = FicgGreen, fontSize = 12.sp)
                        }
                        if (errorMsg.isNotBlank()) {
                            Text(errorMsg, color = FicgRose, fontSize = 12.sp)
                        }

                        OutlinedTextField(
                            value = editDisplayName,
                            onValueChange = { editDisplayName = it },
                            label = { Text(s.displayNameLabel, fontSize = 12.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = editBio,
                            onValueChange = { editBio = it },
                            label = { Text(s.bioLabel, fontSize = 12.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = editYoutube,
                                onValueChange = { editYoutube = it },
                                label = { Text("YouTube", fontSize = 11.sp) },
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = editDiscord,
                                onValueChange = { editDiscord = it },
                                label = { Text("Discord", fontSize = 11.sp) },
                                modifier = Modifier.weight(1f)
                            )
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(extra.privateAccountLabel, fontSize = 12.sp, modifier = Modifier.weight(1f))
                            Switch(checked = editIsPrivate, onCheckedChange = { editIsPrivate = it })
                        }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(extra.repostBtn, fontSize = 12.sp, modifier = Modifier.weight(1f))
                            Switch(checked = editAllowReposts, onCheckedChange = { editAllowReposts = it })
                        }

                        Text(s.platformsLabel, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PLATFORMS.forEach { p ->
                                val selected = editPlatforms.contains(p)
                                FilterChip(
                                    selected = selected,
                                    onClick = {
                                        editPlatforms = if (selected && editPlatforms.size > 1) editPlatforms - p else if (!selected) editPlatforms + p else editPlatforms
                                    },
                                    label = { Text(p, fontSize = 11.sp) },
                                    colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPurple, selectedLabelColor = Color.White)
                                )
                            }
                        }

                        Text(s.dmLabel, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(
                                selected = editAllowDm == "friends",
                                onClick = { editAllowDm = "friends" },
                                label = { Text(s.friendsOnly, fontSize = 11.sp) },
                                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPink, selectedLabelColor = Color.White)
                            )
                            FilterChip(
                                selected = editAllowDm == "nobody",
                                onClick = { editAllowDm = "nobody" },
                                label = { Text(s.nobody, fontSize = 11.sp) },
                                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgRose, selectedLabelColor = Color.White)
                            )
                        }

                        Text(s.friendRequestsPrivacyLabel, fontWeight = FontWeight.Bold, fontSize = 12.sp)
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            FilterChip(
                                selected = editAllowFriendRequests == "everyone",
                                onClick = { editAllowFriendRequests = "everyone" },
                                label = { Text(s.everyone, fontSize = 11.sp) },
                                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgPurple, selectedLabelColor = Color.White)
                            )
                            FilterChip(
                                selected = editAllowFriendRequests == "nobody",
                                onClick = { editAllowFriendRequests = "nobody" },
                                label = { Text(s.nobody, fontSize = 11.sp) },
                                colors = FilterChipDefaults.filterChipColors(selectedContainerColor = FicgRose, selectedLabelColor = Color.White)
                            )
                        }

                        Button(
                            enabled = !loading,
                            colors = ButtonDefaults.buttonColors(containerColor = FicgPink),
                            modifier = Modifier.fillMaxWidth(),
                            onClick = {
                                coroutine.launch {
                                    loading = true
                                    errorMsg = ""
                                    successMsg = ""
                                    try {
                                        val updated = api.updateProfile(
                                            displayName = editDisplayName.trim(),
                                            countryCode = editCountryCode,
                                            regionState = editRegionState,
                                            language = language,
                                            platforms = editPlatforms,
                                            bio = editBio.trim(),
                                            allowDmFrom = editAllowDm,
                                            allowFriendRequestsFrom = editAllowFriendRequests,
                                            isPrivate = editIsPrivate,
                                            allowReposts = editAllowReposts,
                                            socialLinks = mapOf("youtube" to editYoutube.trim(), "discord" to editDiscord.trim())
                                        )
                                        onUserChange(updated)
                                        successMsg = s.registerVerified
                                    } catch (e: Exception) {
                                        val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                        errorMsg = translateErrorCode(code, language)
                                    } finally {
                                        loading = false
                                    }
                                }
                            }
                        ) {
                            Text(s.saveProfile)
                        }
                    }
                }
            }

            // Server-Verified VIP Membership Card (payments intentionally inactive preview)
            item {
                val isVipVerified = vipStatus?.isVip ?: user.isVip
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, FicgGold.copy(alpha = 0.45f), RoundedCornerShape(16.dp))
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Text(s.vipMembershipTitle, fontWeight = FontWeight.Bold, fontSize = 15.sp, color = FicgGold)
                            Surface(shape = RoundedCornerShape(6.dp), color = FicgPurple.copy(alpha = 0.2f)) {
                                Text(s.vipServerVerifiedBadge, color = FicgPurple, fontSize = 10.sp, modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp))
                            }
                        }

                        Text(
                            text = if (isVipVerified) s.vipActiveStatus else s.vipInactiveStatus,
                            color = if (isVipVerified) FicgGreen else MaterialTheme.colorScheme.onSurfaceVariant,
                            fontSize = 12.sp,
                            fontWeight = FontWeight.SemiBold
                        )
                        vipStatus?.expiresAt?.let { exp ->
                            Text("Expires: ${exp.take(10)}", fontSize = 11.sp, color = FicgGold)
                        }

                        Text(s.vipPaymentsInactiveNote, fontSize = 11.sp, color = FicgMuted)
                        Text(extra.vipBadgeNote, fontSize = 11.sp, color = Color(0xFF38BDF8))

                        if (vipFeedback.isNotBlank()) {
                            Surface(color = FicgGold.copy(alpha = 0.14f), shape = RoundedCornerShape(8.dp), modifier = Modifier.fillMaxWidth()) {
                                Text(vipFeedback, color = FicgGold, fontSize = 11.sp, modifier = Modifier.padding(8.dp))
                            }
                        }

                        vipPlans.forEach { plan ->
                            val planTitle = if (language == "ar") plan.nameAr else plan.nameEn
                            val benefits = if (language == "ar") plan.benefitsAr else plan.benefitsEn
                            Surface(
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surfaceVariant,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically
                                    ) {
                                        Text("$planTitle · $${plan.priceUsd}", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                                        Text("${plan.durationDays}d", fontSize = 11.sp, color = FicgGold)
                                    }
                                    benefits.forEach { b ->
                                        Text("• $b", fontSize = 11.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    OutlinedButton(
                                        enabled = !vipLoading,
                                        modifier = Modifier.fillMaxWidth(),
                                        onClick = {
                                            coroutine.launch {
                                                vipLoading = true
                                                vipFeedback = ""
                                                try {
                                                    val res = api.createVipIntent(plan.code)
                                                    vipFeedback = if (language == "ar") res.messageAr else res.messageEn
                                                    vipStatus = api.fetchVipStatus()
                                                } catch (e: Exception) {
                                                    val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                                    vipFeedback = translateErrorCode(code, language)
                                                } finally {
                                                    vipLoading = false
                                                }
                                            }
                                        }
                                    ) {
                                        Text(s.vipRequestPlan, fontSize = 11.sp, color = FicgGold)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // XP Progress, Daily Streak and Profile Cosmetics
            item {
                Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surface, modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.4f), RoundedCornerShape(16.dp))) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column {
                                Text(if (language == "ar") "مستوى اللاعب والتزيينات" else "Player XP & Cosmetics", fontWeight = FontWeight.Bold, fontSize = 15.sp, color = FicgPurpleGlow)
                                Text("LV ${gamification?.level ?: user.level} · ${gamification?.xp ?: user.xp} XP", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Text("🔥 ${gamification?.dailyStreak ?: user.dailyStreak}", color = FicgGold, fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        }
                        val xpValue = gamification?.xp ?: user.xp
                        val progress = ((xpValue % 100) / 100f).coerceIn(0f, 1f)
                        Box(modifier = Modifier.fillMaxWidth().height(8.dp).clip(RoundedCornerShape(8.dp)).background(MaterialTheme.colorScheme.surfaceVariant)) {
                            Box(modifier = Modifier.fillMaxWidth(progress).fillMaxHeight().background(Brush.horizontalGradient(listOf(FicgPurple, FicgPink))))
                        }
                        Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(enabled = !gamificationLoading && gamification?.claimedToday != true, onClick = {
                                coroutine.launch {
                                    gamificationLoading = true
                                    gamificationMessage = ""
                                    runCatching { api.claimDailyStreak() }.onSuccess { gamificationMessage = if (language == "ar") "ربحت 30 XP! أحسنت." else "You earned 30 XP!" }.onFailure { gamificationMessage = it.message ?: "Could not claim reward" }
                                    runCatching { api.fetchGamificationOverview() }.onSuccess { gamification = it }
                                    gamificationLoading = false
                                }
                            }, modifier = Modifier.weight(1f)) { Text(if (gamification?.claimedToday == true) (if (language == "ar") "تم استلام مكافأة اليوم" else "Claimed today") else (if (language == "ar") "استلام 30 XP" else "Claim 30 XP"), fontSize = 10.sp) }
                            OutlinedButton(enabled = !gamificationLoading, onClick = {
                                coroutine.launch {
                                    gamificationLoading = true
                                    runCatching { api.fetchGamificationOverview() }.onSuccess { gamification = it; gamificationMessage = "" }.onFailure { gamificationMessage = it.message ?: "Refresh failed" }
                                    gamificationLoading = false
                                }
                            }) { Text(if (language == "ar") "تحديث" else "Refresh", fontSize = 10.sp) }
                        }
                        OutlinedButton(
                            onClick = {
                                val cardText = "FACE INTEL COMMUNITY GAMING • ${user.displayName} • Level ${gamification?.level ?: user.level} • ${gamification?.xp ?: user.xp} XP • ${gamification?.dailyStreak ?: user.dailyStreak} day streak"
                                val shareIntent = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, cardText)
                                }
                                context.startActivity(Intent.createChooser(shareIntent, if (language == "ar") "مشاركة بطاقة اللاعب" else "Share player card"))
                            },
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(if (language == "ar") "مشاركة بطاقة اللاعب" else "Share player card", fontSize = 11.sp)
                        }
                        if (gamificationMessage.isNotBlank()) Text(gamificationMessage, fontSize = 11.sp, color = FicgMuted)
                        if (gamificationLoading) LinearProgressIndicator(modifier = Modifier.fillMaxWidth())
                        Text(if (language == "ar") "التزيينات" else "Cosmetics", fontWeight = FontWeight.Bold, fontSize = 13.sp)
                        val cosmetics = gamification?.cosmetics.orEmpty()
                        if (cosmetics.isEmpty()) {
                            Text(if (gamificationLoading) (if (language == "ar") "جارٍ التحميل…" else "Loading…") else (if (language == "ar") "لا توجد عناصر محمّلة. اضغط تحديث." else "No items loaded. Tap Refresh."), fontSize = 11.sp, color = FicgMuted)
                        } else {
                            cosmetics.forEach { cosmetic ->
                                Row(modifier = Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f), RoundedCornerShape(10.dp)).padding(9.dp), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    Box(modifier = Modifier.size(30.dp).clip(RoundedCornerShape(8.dp)).background(if (cosmetic.previewColor.startsWith("#")) parseHexColor(cosmetic.previewColor) else FicgPurple))
                                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(cosmetic.name, fontSize = 11.sp, fontWeight = FontWeight.SemiBold)
                                        Text(when { cosmetic.equipped -> if (language == "ar") "مفعّل" else "Equipped"; cosmetic.unlocked -> if (language == "ar") "متاح للتفعيل" else "Unlocked"; cosmetic.celebrityOnly -> if (language == "ar") "حصري للمشاهير الموثقين" else "Verified celebrities only"; else -> if (language == "ar") "يفتح في المستوى ${cosmetic.minLevel}" else "Unlocks at level ${cosmetic.minLevel}" }, fontSize = 9.sp, color = if (cosmetic.unlocked) FicgGreen else FicgMuted)
                                    }
                                    TextButton(enabled = cosmetic.unlocked && !cosmetic.equipped && !gamificationLoading, onClick = {
                                        coroutine.launch {
                                            gamificationLoading = true
                                            runCatching { api.equipCosmetic(cosmetic.id) }.onSuccess { gamificationMessage = if (language == "ar") "تم تفعيل التزيين." else "Cosmetic equipped." }.onFailure { gamificationMessage = it.message ?: "Could not equip cosmetic" }
                                            runCatching { api.fetchGamificationOverview() }.onSuccess { gamification = it }
                                            gamificationLoading = false
                                        }
                                    }) { Text(if (cosmetic.equipped) (if (language == "ar") "مفعّل" else "On") else if (cosmetic.unlocked) (if (language == "ar") "تفعيل" else "Equip") else (if (language == "ar") "مقفل" else "Locked"), fontSize = 10.sp) }
                                }
                            }
                        }
                    }
                }
            }
            // Follow Requests Inbox (for Private Accounts)
            if (followRequests.isNotEmpty()) {
                item {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.surface,
                        modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.35f), RoundedCornerShape(16.dp))
                    ) {
                        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("${extra.followRequestsTitle} (${followRequests.size})", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            followRequests.forEach { fr ->
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text("${fr.displayName} (@${fr.username})", fontSize = 12.sp, modifier = Modifier.weight(1f))
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                        TextButton(onClick = {
                                            coroutine.launch {
                                                runCatching { api.respondFollowRequest(fr.id, true) }.onSuccess {
                                                    followRequests = followRequests.filterNot { it.id == fr.id }
                                                }
                                            }
                                        }) { Text(s.accept, color = FicgGreen, fontSize = 11.sp) }
                                        TextButton(onClick = {
                                            coroutine.launch {
                                                runCatching { api.respondFollowRequest(fr.id, false) }.onSuccess {
                                                    followRequests = followRequests.filterNot { it.id == fr.id }
                                                }
                                            }
                                        }) { Text(s.decline, color = FicgRose, fontSize = 11.sp) }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Creator Studio Drafts & Saved Videos
            item {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(16.dp))
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Text("${extra.creatorStudioTitle} (${draftsList.size} · ${savedVideos.size + savedPosts.size})", fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        draftsList.forEach { d ->
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text("📝 ${d.title.ifBlank { d.content.take(30) }}", fontSize = 12.sp, modifier = Modifier.weight(1f))
                                TextButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.deleteDraft(d.id) }.onSuccess {
                                            draftsList = draftsList.filterNot { it.id == d.id }
                                        }
                                    }
                                }) { Text(extra.deleteAction, color = FicgRose, fontSize = 11.sp) }
                            }
                        }
                        savedVideos.take(5).forEach { sv ->
                            Text("🔖 ${sv.title} (@${sv.authorUsername})", fontSize = 12.sp, color = FicgMuted)
                        }
                        if (savedPosts.isNotEmpty()) {
                            Text(if (language == "ar") "المنشورات المحفوظة (${savedPosts.size})" else "Saved posts (${savedPosts.size})", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = FicgPurpleGlow)
                            savedPosts.take(5).forEach { saved ->
                                Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text("🔖 ${saved.content.ifBlank { saved.gameName }.take(64)}", fontSize = 11.sp, modifier = Modifier.weight(1f), maxLines = 2)
                                    TextButton(onClick = {
                                        coroutine.launch {
                                            runCatching { api.toggleSavedPost(saved.id) }.onSuccess {
                                                savedPosts = savedPosts.filterNot { it.id == saved.id }
                                            }
                                        }
                                    }) { Text(if (language == "ar") "إزالة" else "Remove", color = FicgRose, fontSize = 10.sp) }
                                }
                            }
                        }
                        Spacer(modifier = Modifier.height(8.dp))
                        Text("${if (language == "ar") "إعادات النشر" else "Reposts"} (${repostsList.size})", fontWeight = FontWeight.Bold, fontSize = 12.sp, color = FicgRose)
                        if (repostsList.isEmpty()) {
                            Text(if (language == "ar") "لا توجد إعادات نشر بعد" else "No reposts yet", fontSize = 11.sp, color = FicgMuted)
                        } else {
                            repostsList.forEach { repost ->
                                Column(
                                    modifier = Modifier.fillMaxWidth().background(MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.45f), RoundedCornerShape(10.dp)).padding(10.dp),
                                    verticalArrangement = Arrangement.spacedBy(3.dp)
                                ) {
                                    Text(
                                        if (repost.targetType == "video") {
                                            if (language == "ar") "🎬 فيديو مُعاد نشره" else "🎬 Reposted video"
                                        } else {
                                            if (language == "ar") "📝 منشور مُعاد نشره" else "📝 Reposted post"
                                        },
                                        fontSize = 10.sp, color = FicgRose, fontWeight = FontWeight.Bold
                                    )
                                    Text(repost.title.ifBlank { if (language == "ar") "محتوى بدون عنوان" else "Untitled content" }, fontSize = 12.sp, fontWeight = FontWeight.SemiBold)
                                    if (repost.caption.isNotBlank()) Text(repost.caption, fontSize = 11.sp, color = FicgMuted, maxLines = 2)
                                    Text(
                                        "@${repost.originalUsername} · ${repost.gameName}",
                                        fontSize = 10.sp, color = FicgMuted
                                    )
                                }
                            }
                        }
                    }
                }
            }

            // Security Center (Sessions + Password Change)
            item {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(16.dp))
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(extra.securityCenterTitle, fontWeight = FontWeight.Bold, fontSize = 14.sp, color = FicgPurpleGlow)
                        sessionsList.take(5).forEach { sess ->
                            Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(sess.userAgent.take(40), fontSize = 11.sp)
                                    Text(if (sess.isCurrent) "Active Current" else sess.ipHint, fontSize = 10.sp, color = FicgMuted)
                                }
                                if (!sess.isCurrent) {
                                    TextButton(onClick = {
                                        coroutine.launch {
                                            runCatching { api.revokeSession(sess.id) }.onSuccess {
                                                sessionsList = sessionsList.filterNot { it.id == sess.id }
                                            }
                                        }
                                    }) { Text(extra.revokeSessionBtn, color = FicgRose, fontSize = 11.sp) }
                                }
                            }
                        }

                        HorizontalDivider()
                        Text(extra.changePasswordTitle, fontWeight = FontWeight.SemiBold, fontSize = 12.sp)
                        OutlinedTextField(
                            value = currentPw,
                            onValueChange = { currentPw = it },
                            visualTransformation = PasswordVisualTransformation(),
                            label = { Text(s.passwordLabel, fontSize = 11.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                        OutlinedTextField(
                            value = newPw,
                            onValueChange = { newPw = it },
                            visualTransformation = PasswordVisualTransformation(),
                            label = { Text("New Password", fontSize = 11.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                        if (securityMsg.isNotBlank()) {
                            Text(securityMsg, fontSize = 11.sp, color = FicgGreen)
                        }
                        Button(
                            onClick = {
                                coroutine.launch {
                                    securityMsg = ""
                                    try {
                                        api.changePassword(currentPw, newPw)
                                        currentPw = ""
                                        newPw = ""
                                        securityMsg = "✓"
                                    } catch (e: Exception) {
                                        val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                        securityMsg = translateErrorCode(code, language)
                                    }
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                        ) { Text(extra.changePasswordTitle, fontSize = 11.sp) }
                    }
                }
            }

            // Safety: Blocked Users Management
            item {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, FicgRose.copy(alpha = 0.25f), RoundedCornerShape(16.dp))
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text("${s.blockedUsersTitle} (${blockedUsers.size})", fontWeight = FontWeight.Bold, fontSize = 14.sp, color = FicgRose)
                        if (blockedUsers.isEmpty()) {
                            Text(s.noBlockedUsers, fontSize = 12.sp, color = FicgMuted)
                        } else {
                            blockedUsers.forEach { b ->
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.CenterVertically
                                ) {
                                    Text("${b.displayName} (@${b.username})", fontSize = 12.sp)
                                    TextButton(onClick = {
                                        coroutine.launch {
                                            runCatching { api.unblockUser(b.id) }.onSuccess {
                                                blockedUsers = blockedUsers.filterNot { it.id == b.id }
                                                onSyncNow()
                                            }
                                        }
                                    }) {
                                        Text(s.unblock, color = FicgPink, fontSize = 11.sp)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        // Accessibility Card (works logged in or out)
        item {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(extra.accessibilityTitle, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                    Text("${extra.fontScaleLabel}: ${(fontScale * 100).toInt()}%", fontSize = 12.sp)
                    Slider(
                        value = fontScale,
                        onValueChange = onFontScaleChange,
                        valueRange = 0.85f..1.35f
                    )
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text(extra.highContrastLabel, fontSize = 12.sp)
                        Switch(checked = highContrast, onCheckedChange = onHighContrastChange)
                    }
                    Row(modifier = Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                        Text(extra.reducedMotionLabel, fontSize = 12.sp)
                        Switch(checked = reducedMotion, onCheckedChange = onReducedMotionChange)
                    }
                }
            }
        }

        // Server Connection & Offline Sync Box
        item {
            var syncStatusMsg by remember { mutableStateOf("") }
            var syncStatusOk by remember { mutableStateOf(true) }
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth()
            ) {
                Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text("FICG Server Sync", fontWeight = FontWeight.Bold, fontSize = 13.sp, color = FicgPurple)
                    if (BuildConfig.DEBUG) {
                        OutlinedTextField(
                            value = serverUrlInput,
                            onValueChange = { serverUrlInput = it },
                            singleLine = true,
                            modifier = Modifier.fillMaxWidth()
                        )
                    } else {
                        Text(
                            text = store.getServerBaseUrl(),
                            fontSize = 11.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                    if (syncStatusMsg.isNotBlank()) {
                        Text(
                            text = syncStatusMsg,
                            color = if (syncStatusOk) FicgGreen else FicgRose,
                            fontSize = 11.sp
                        )
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = {
                                try {
                                    if (BuildConfig.DEBUG) {
                                        store.setServerBaseUrl(serverUrlInput)
                                    }
                                    serverUrlInput = store.getServerBaseUrl()
                                    coroutine.launch {
                                        syncStatusMsg = ""
                                        try {
                                            val ok = api.checkHealth()
                                            syncStatusOk = ok
                                            syncStatusMsg = if (ok) "OK (200) · ${store.getServerBaseUrl()}" else s.errGeneric
                                            onSyncNow()
                                        } catch (e: Exception) {
                                            syncStatusOk = false
                                            val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                            syncStatusMsg = translateErrorCode(code, language)
                                        }
                                    }
                                } catch (e: IllegalArgumentException) {
                                    syncStatusOk = false
                                    syncStatusMsg = translateErrorCode(e.message ?: "ERR_INSECURE_SERVER_URL", language)
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                        ) {
                            Text(s.syncNow, fontSize = 12.sp)
                        }
                    }
                }
            }
        }
    }
}
