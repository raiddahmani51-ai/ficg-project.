package com.viceintel.gta6

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.graphics.Color as AndroidColor
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Article
import androidx.compose.material.icons.filled.Bookmark
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Key
import androidx.compose.material.icons.filled.Map
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.viceintel.gta6.data.AppSection
import com.viceintel.gta6.data.BookmarksStore
import com.viceintel.gta6.data.DossierItem
import com.viceintel.gta6.data.PlatformType
import com.viceintel.gta6.data.SecretCodeItem
import com.viceintel.gta6.ui.screens.BookmarksSheet
import com.viceintel.gta6.ui.screens.DossierReaderSheet
import com.viceintel.gta6.ui.screens.EventsAndMapScreen
import com.viceintel.gta6.ui.screens.NewsArchiveScreen
import com.viceintel.gta6.ui.screens.OverviewScreen
import com.viceintel.gta6.ui.screens.SecretCodesScreen
import com.viceintel.gta6.ui.theme.ViceIntelTheme
import com.viceintel.gta6.ui.theme.VicePalette
import kotlinx.coroutines.launch

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(
            statusBarStyle = SystemBarStyle.dark(AndroidColor.parseColor("#0D0D10")),
            navigationBarStyle = SystemBarStyle.dark(AndroidColor.parseColor("#0D0D10"))
        )

        val bookmarksStore = BookmarksStore(applicationContext)

        setContent {
            ViceIntelTheme {
                ViceIntelApp(bookmarksStore = bookmarksStore)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ViceIntelApp(bookmarksStore: BookmarksStore) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val snackbarHostState = remember { SnackbarHostState() }

    val savedDossierIds by bookmarksStore.savedDossierIds.collectAsStateWithLifecycle(initialValue = emptySet())
    val savedCodeIds by bookmarksStore.savedCodeIds.collectAsStateWithLifecycle(initialValue = emptySet())

    var activeSection by remember { mutableStateOf(AppSection.OVERVIEW) }
    var activeDossier by remember { mutableStateOf<DossierItem?>(null) }
    var bookmarksOpen by remember { mutableStateOf(false) }

    val totalSaved = savedDossierIds.size + savedCodeIds.size

    fun copyToClipboard(label: String, text: String, feedback: String) {
        val clipboard = context.getSystemService(Context.CLIPBOARD_SERVICE) as ClipboardManager
        clipboard.setPrimaryClip(ClipData.newPlainText(label, text))
        scope.launch {
            snackbarHostState.showSnackbar(feedback)
        }
    }

    fun copySecretCode(code: SecretCodeItem, platform: PlatformType = PlatformType.PC) {
        val text = when (platform) {
            PlatformType.PS5 -> "${code.name} (PS5): ${code.ps5.joinToString(" ")}"
            PlatformType.XBOX -> "${code.name} (Xbox): ${code.xbox.joinToString(" ")}"
            PlatformType.PC -> "${code.name} (PC): ${code.pc}"
            PlatformType.PHONE -> "${code.name} (Phone): ${code.phone}"
        }
        copyToClipboard(code.name, text, "تم نسخ: ${code.name}")
    }

    Scaffold(
        containerColor = VicePalette.Obsidian,
        snackbarHost = { SnackbarHost(hostState = snackbarHostState) },
        topBar = {
            Column {
                TopAppBar(
                    colors = TopAppBarDefaults.topAppBarColors(
                        containerColor = VicePalette.Obsidian,
                        titleContentColor = VicePalette.IvoryText
                    ),
                    title = {
                        Text(
                            text = "فايس إنتل 6",
                            fontSize = 19.sp,
                            fontWeight = FontWeight.Bold,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    },
                    actions = {
                        Button(
                            onClick = { bookmarksOpen = true },
                            colors = ButtonDefaults.buttonColors(
                                containerColor = VicePalette.CoralPrimary,
                                contentColor = Color.White
                            ),
                            shape = RoundedCornerShape(10.dp),
                            modifier = Modifier.padding(end = 12.dp)
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp)
                            ) {
                                Icon(
                                    imageVector = Icons.Default.Bookmark,
                                    contentDescription = null,
                                    modifier = Modifier.size(15.dp)
                                )
                                Text(
                                    text = "المحفوظات",
                                    fontSize = 12.sp,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1
                                )
                                if (totalSaved > 0) {
                                    Text(
                                        text = "($totalSaved)",
                                        fontFamily = FontFamily.Monospace,
                                        fontSize = 11.sp
                                    )
                                }
                            }
                        }
                    }
                )
                HorizontalDivider(color = VicePalette.Hairline)
            }
        },
        bottomBar = {
            Column {
                HorizontalDivider(color = VicePalette.Hairline)
                NavigationBar(
                    containerColor = VicePalette.SurfaceDark,
                    contentColor = VicePalette.IvoryText
                ) {
                    val items = listOf(
                        Triple(AppSection.OVERVIEW, "الرئيسية", Icons.Default.Home),
                        Triple(AppSection.NEWS, "الأخبار", Icons.Default.Article),
                        Triple(AppSection.EVENTS, "الخريطة", Icons.Default.Map),
                        Triple(AppSection.CODES, "الأكواد", Icons.Default.Key)
                    )
                    items.forEach { (section, title, icon) ->
                        val selected = activeSection == section
                        NavigationBarItem(
                            selected = selected,
                            onClick = { activeSection = section },
                            icon = {
                                Icon(
                                    imageVector = icon,
                                    contentDescription = title
                                )
                            },
                            label = {
                                Text(
                                    text = title,
                                    fontSize = 11.sp,
                                    maxLines = 1
                                )
                            },
                            colors = NavigationBarItemDefaults.colors(
                                selectedIconColor = VicePalette.CoralPrimary,
                                selectedTextColor = VicePalette.CoralSoft,
                                indicatorColor = VicePalette.CoralPrimary.copy(alpha = 0.14f),
                                unselectedIconColor = VicePalette.MutedText,
                                unselectedTextColor = VicePalette.MutedText
                            )
                        )
                    }
                }
            }
        }
    ) { innerPadding ->
        Box(
            modifier = Modifier
                .fillMaxSize()
                .padding(innerPadding)
        ) {
            when (activeSection) {
                AppSection.OVERVIEW -> OverviewScreen(
                    savedDossierIds = savedDossierIds,
                    onToggleSaveDossier = { id -> scope.launch { bookmarksStore.toggleDossier(id) } },
                    onOpenDossier = { activeDossier = it },
                    onNavigate = { activeSection = it },
                    onCopyCode = { code -> copySecretCode(code, PlatformType.PC) }
                )
                AppSection.NEWS -> NewsArchiveScreen(
                    savedDossierIds = savedDossierIds,
                    onToggleSaveDossier = { id -> scope.launch { bookmarksStore.toggleDossier(id) } },
                    onOpenDossier = { activeDossier = it }
                )
                AppSection.EVENTS -> EventsAndMapScreen()
                AppSection.CODES -> SecretCodesScreen(
                    savedCodeIds = savedCodeIds,
                    onToggleSaveCode = { id -> scope.launch { bookmarksStore.toggleCode(id) } },
                    onCopyCode = { code, platform -> copySecretCode(code, platform) }
                )
            }
        }
    }

    DossierReaderSheet(
        item = activeDossier,
        isSaved = activeDossier?.let { it.id in savedDossierIds } ?: false,
        onToggleSave = { id -> scope.launch { bookmarksStore.toggleDossier(id) } },
        onCopySummary = { item ->
            val summaryText = "${item.title}\n\n${item.summary}\n\n- ${item.keyFacts.joinToString("\n- ")}"
            copyToClipboard(item.title, summaryText, "تم نسخ ملخص التقرير")
        },
        onDismiss = { activeDossier = null }
    )

    BookmarksSheet(
        open = bookmarksOpen,
        savedDossierIds = savedDossierIds,
        savedCodeIds = savedCodeIds,
        onRemoveDossier = { id -> scope.launch { bookmarksStore.toggleDossier(id) } },
        onRemoveCode = { id -> scope.launch { bookmarksStore.toggleCode(id) } },
        onOpenDossier = { activeDossier = it },
        onCopyCode = { code -> copySecretCode(code, PlatformType.PC) },
        onDismiss = { bookmarksOpen = false }
    )
}
