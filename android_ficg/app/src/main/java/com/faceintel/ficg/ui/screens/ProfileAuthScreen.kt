package com.faceintel.ficg.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.faceintel.ficg.data.ApiException
import com.faceintel.ficg.data.FicgApiClient
import com.faceintel.ficg.data.SecureTokenStore
import com.faceintel.ficg.i18n.SUPPORTED_LANGUAGES
import com.faceintel.ficg.i18n.getLanguageLabel
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.CountryOption
import com.faceintel.ficg.model.UserProfile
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
    user: UserProfile?,
    onUserChange: (UserProfile?) -> Unit,
    countries: List<CountryOption>,
    api: FicgApiClient,
    store: SecureTokenStore,
    onSyncNow: () -> Unit
) {
    val s = getStrings(language)
    val coroutine = rememberCoroutineScope()

    var mode by remember { mutableStateOf("register") }
    var identifier by remember { mutableStateOf("") }
    var username by remember { mutableStateOf("") }
    var displayName by remember { mutableStateOf("") }
    var email by remember { mutableStateOf("") }
    var password by remember { mutableStateOf("") }
    var countryCode by remember { mutableStateOf("DZ") }
    var regionState by remember { mutableStateOf("") }
    var regLanguage by remember(language) { mutableStateOf(language) }
    var selectedPlatforms by remember { mutableStateOf(listOf("Mobile", "PC")) }
    var isMinor by remember { mutableStateOf(false) }

    var editDisplayName by remember(user) { mutableStateOf(user?.displayName ?: "") }
    var editCountryCode by remember(user) { mutableStateOf(user?.countryCode ?: "DZ") }
    var editRegionState by remember(user) { mutableStateOf(user?.regionState ?: "") }
    var editPlatforms by remember(user) { mutableStateOf(user?.platforms ?: listOf("Mobile")) }
    var editBio by remember(user) { mutableStateOf(user?.bio ?: "") }
    var editAllowDm by remember(user) { mutableStateOf(user?.allowDmFrom ?: "friends") }

    var serverUrlInput by remember { mutableStateOf(store.getServerBaseUrl()) }
    var showCountryMenu by remember { mutableStateOf(false) }
    var showStateMenu by remember { mutableStateOf(false) }

    var loading by remember { mutableStateOf(false) }
    var errorMsg by remember { mutableStateOf("") }
    var successMsg by remember { mutableStateOf("") }

    val activeCountry = countries.find { it.code == if (user != null) editCountryCode else countryCode } ?: countries.first()
    fun countryName(c: CountryOption): String = if (language == "ar") c.nameAr else c.nameEn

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

                            // Country Dropdown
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

                            // Optional Region/State Dropdown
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

                            // Platforms multi-select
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

                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                modifier = Modifier.clickable { isMinor = !isMinor }
                            ) {
                                Checkbox(checked = isMinor, onCheckedChange = { isMinor = it })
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
                                                isMinor = isMinor
                                            )
                                            onUserChange(created)
                                            onChangeLanguage(created.language)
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
                                Text(s.registerTitle)
                            }
                        }
                    }
                }
            }
        } else {
            // Active Player Profile
            item {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, FicgPink.copy(alpha = 0.3f), RoundedCornerShape(16.dp))
                ) {
                    Column(modifier = Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                Box(
                                    modifier = Modifier
                                        .size(52.dp)
                                        .clip(CircleShape)
                                        .background(parseHexColor(user.avatarColor)),
                                    contentAlignment = Alignment.Center
                                ) {
                                    Text(user.displayName.take(2).uppercase(), color = Color.White, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                                }
                                Column {
                                    Text(user.displayName, fontWeight = FontWeight.Bold, fontSize = 18.sp)
                                    Text("@${user.username}", fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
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

                        if (!user.isMinor) {
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(
                                    selected = editAllowDm == "friends",
                                    onClick = { editAllowDm = "friends" },
                                    label = { Text("${s.dmLabel}: ${s.friendsOnly}", fontSize = 11.sp) }
                                )
                                FilterChip(
                                    selected = editAllowDm == "everyone",
                                    onClick = { editAllowDm = "everyone" },
                                    label = { Text(s.everyone, fontSize = 11.sp) }
                                )
                            }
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
                                            editDisplayName.trim(),
                                            editCountryCode,
                                            editRegionState,
                                            language,
                                            editPlatforms,
                                            editBio.trim(),
                                            editAllowDm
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
                    OutlinedTextField(
                        value = serverUrlInput,
                        onValueChange = { serverUrlInput = it },
                        singleLine = true,
                        modifier = Modifier.fillMaxWidth()
                    )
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
                                store.setServerBaseUrl(serverUrlInput)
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
