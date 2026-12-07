package com.faceintel.ficg.ui.screens

import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Delete
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.Verified
import androidx.compose.material.icons.filled.Warning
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
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.translateErrorCode
import com.faceintel.ficg.model.*
import com.faceintel.ficg.ui.theme.*
import kotlinx.coroutines.launch

@Composable
fun MarketplaceScreen(
    language: String,
    user: UserProfile?,
    api: FicgApiClient,
    onNavigateToAuth: () -> Unit
) {
    val s = getStrings(language)
    val extra = getExtraStrings(language)
    val coroutine = rememberCoroutineScope()

    var stores by remember { mutableStateOf<List<BusinessStoreItem>>(emptyList()) }
    var products by remember { mutableStateOf<List<StoreProductItem>>(emptyList()) }
    var paymentNotice by remember { mutableStateOf(extra.storeDisclaimer) }
    var searchQuery by remember { mutableStateOf("") }
    var selectedCategory by remember { mutableStateOf("all") }
    var loading by remember { mutableStateOf(false) }
    var notice by remember { mutableStateOf("") }
    var loadError by remember { mutableStateOf("") }

    // Store Owner Panel
    var myStoreDashboard by remember { mutableStateOf<StoreOwnerDashboard?>(null) }
    var newTitle by remember { mutableStateOf("") }
    var newCategory by remember { mutableStateOf("أجهزة كونسول") }
    var newPrice by remember { mutableStateOf("") }
    var newDesc by remember { mutableStateOf("") }
    var prodError by remember { mutableStateOf("") }

    // Review dialog
    var reviewStoreTarget by remember { mutableStateOf<BusinessStoreItem?>(null) }
    var reviewRating by remember { mutableStateOf(5) }
    var reviewComment by remember { mutableStateOf("") }

    fun loadMarket() {
        coroutine.launch {
            loading = true
            loadError = ""
            runCatching { api.fetchMarketplace(searchQuery, selectedCategory) }
                .onSuccess {
                    stores = it.stores
                    products = it.products
                    if (it.paymentNotice.isNotBlank()) paymentNotice = it.paymentNotice
                }
                .onFailure { err ->
                    val code = if (err is ApiException) err.errorCode else (err.message ?: "")
                    loadError = translateErrorCode(code, language)
                }
            if (user?.accountType == "business") {
                runCatching { api.fetchMyStore() }.onSuccess { myStoreDashboard = it }
            }
            loading = false
        }
    }

    LaunchedEffect(user?.id, selectedCategory) {
        loadMarket()
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Surface(
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth().border(1.dp, FicgGold.copy(alpha = 0.45f), RoundedCornerShape(16.dp))
            ) {
                Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(extra.marketplaceTitle, fontWeight = FontWeight.Bold, fontSize = 16.sp)
                    Text(paymentNotice, fontSize = 12.sp, color = FicgGold)
                }
            }
        }

        if (notice.isNotBlank()) {
            item {
                Surface(
                    shape = RoundedCornerShape(10.dp),
                    color = FicgGreen.copy(alpha = 0.16f),
                    modifier = Modifier.fillMaxWidth().clickable { notice = "" }
                ) {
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
                        TextButton(onClick = { loadMarket() }) { Text(s.retryLabel, fontSize = 11.sp) }
                    }
                }
            }
        }

        // Store Owner Panel (only for business accounts)
        if (user?.accountType == "business") {
            item {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surface,
                    modifier = Modifier.fillMaxWidth().border(1.dp, FicgGreen.copy(alpha = 0.45f), RoundedCornerShape(16.dp))
                ) {
                    Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(
                            text = "${extra.storeOwnerPanelTitle}: ${myStoreDashboard?.store?.storeName ?: ""}",
                            fontWeight = FontWeight.Bold,
                            fontSize = 14.sp,
                            color = FicgGreen
                        )
                        OutlinedTextField(
                            value = newTitle,
                            onValueChange = { newTitle = it },
                            label = { Text("Product Title", fontSize = 11.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(
                                value = newCategory,
                                onValueChange = { newCategory = it },
                                label = { Text("Category", fontSize = 11.sp) },
                                modifier = Modifier.weight(1f)
                            )
                            OutlinedTextField(
                                value = newPrice,
                                onValueChange = { newPrice = it },
                                label = { Text("USD", fontSize = 11.sp) },
                                modifier = Modifier.weight(0.6f)
                            )
                        }
                        OutlinedTextField(
                            value = newDesc,
                            onValueChange = { newDesc = it },
                            label = { Text("Description", fontSize = 11.sp) },
                            modifier = Modifier.fillMaxWidth()
                        )
                        if (prodError.isNotBlank()) {
                            Text(prodError, color = FicgRose, fontSize = 12.sp)
                        }
                        Button(
                            onClick = {
                                val price = newPrice.toDoubleOrNull() ?: 0.0
                                if (newTitle.trim().length < 3 || price <= 0.0) return@Button
                                coroutine.launch {
                                    prodError = ""
                                    try {
                                        api.createStoreProduct(newTitle.trim(), newDesc.trim(), newCategory.trim(), price)
                                        newTitle = ""
                                        newPrice = ""
                                        newDesc = ""
                                        loadMarket()
                                    } catch (e: Exception) {
                                        val code = if (e is ApiException) e.errorCode else (e.message ?: "")
                                        prodError = translateErrorCode(code, language)
                                    }
                                }
                            },
                            colors = ButtonDefaults.buttonColors(containerColor = FicgGreen),
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(s.publishPost, color = Color.Black, fontWeight = FontWeight.Bold)
                        }

                        myStoreDashboard?.products?.forEach { p ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text("${p.title} ($${p.priceUsd})", fontSize = 12.sp, modifier = Modifier.weight(1f))
                                IconButton(onClick = {
                                    coroutine.launch {
                                        runCatching { api.deleteStoreProduct(p.id) }.onSuccess { loadMarket() }
                                    }
                                }) {
                                    Icon(Icons.Default.Delete, contentDescription = null, tint = FicgRose)
                                }
                            }
                        }
                    }
                }
            }
        }

        // Search & Categories
        item {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                    OutlinedTextField(
                        value = searchQuery,
                        onValueChange = { searchQuery = it },
                        placeholder = { Text(s.searchGames, fontSize = 12.sp) },
                        singleLine = true,
                        modifier = Modifier.weight(1f)
                    )
                    Button(
                        onClick = { loadMarket() },
                        colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                    ) {
                        Icon(Icons.Default.Search, contentDescription = null)
                    }
                }
                LazyRow(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    items(listOf("all", "أجهزة كونسول", "إكسسوارات", "ألعاب فيزيائية", "بطاقات رسمية")) { cat ->
                        FilterChip(
                            selected = selectedCategory == cat,
                            onClick = { selectedCategory = cat },
                            label = { Text(if (cat == "all") s.allGames else cat, fontSize = 11.sp) }
                        )
                    }
                }
            }
        }

        if (loading && stores.isEmpty()) {
            item {
                Box(modifier = Modifier.fillMaxWidth().padding(16.dp), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(color = FicgPurpleGlow)
                }
            }
        }

        // Verified Stores
        items(stores, key = { "store_${it.id}" }) { st ->
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth().border(1.dp, FicgPurple.copy(alpha = 0.25f), RoundedCornerShape(14.dp))
            ) {
                Column(modifier = Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            Text(st.storeName, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            if (st.isVerified) {
                                Icon(Icons.Default.Verified, contentDescription = null, tint = FicgGreen, modifier = Modifier.size(16.dp))
                            }
                        }
                        Text("★ ${String.format("%.1f", st.ratingAvg)} (${st.ratingCount})", color = FicgGold, fontSize = 12.sp, fontWeight = FontWeight.Bold)
                    }
                    if (st.description.isNotBlank()) {
                        Text(st.description, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        TextButton(onClick = {
                            if (user == null) onNavigateToAuth() else reviewStoreTarget = st
                        }) {
                            Icon(Icons.Default.Star, contentDescription = null, tint = FicgGold, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text("Review", fontSize = 11.sp)
                        }
                        TextButton(onClick = {
                            if (user == null) onNavigateToAuth() else coroutine.launch {
                                runCatching { api.reportContent("store", st.id, "Reported store") }
                                    .onSuccess { notice = s.reportedToast }
                            }
                        }) {
                            Icon(Icons.Default.Warning, contentDescription = null, tint = FicgRose, modifier = Modifier.size(14.dp))
                            Spacer(Modifier.width(4.dp))
                            Text(s.report, fontSize = 11.sp, color = FicgRose)
                        }
                    }
                }
            }
        }

        // Products Grid
        items(products, key = { "prod_${it.id}" }) { p ->
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surface,
                modifier = Modifier.fillMaxWidth().border(1.dp, Color.White.copy(alpha = 0.08f), RoundedCornerShape(14.dp))
            ) {
                Row(
                    modifier = Modifier.padding(12.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    Column(modifier = Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        Text(p.title, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                        Text("${p.storeName} · ${p.category}", fontSize = 11.sp, color = FicgPurpleGlow)
                        if (p.description.isNotBlank()) {
                            Text(p.description, fontSize = 12.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                    Text("$${String.format("%.2f", p.priceUsd)}", color = FicgGreen, fontWeight = FontWeight.ExtraBold, fontSize = 15.sp)
                }
            }
        }
    }

    reviewStoreTarget?.let { target ->
        AlertDialog(
            onDismissRequest = { reviewStoreTarget = null },
            title = { Text(target.storeName, fontWeight = FontWeight.Bold) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        (1..5).forEach { r ->
                            FilterChip(
                                selected = reviewRating == r,
                                onClick = { reviewRating = r },
                                label = { Text("$r★", fontSize = 11.sp) }
                            )
                        }
                    }
                    OutlinedTextField(
                        value = reviewComment,
                        onValueChange = { reviewComment = it },
                        label = { Text(s.comment, fontSize = 12.sp) },
                        modifier = Modifier.fillMaxWidth()
                    )
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        coroutine.launch {
                            runCatching { api.submitStoreReview(target.id, reviewRating, reviewComment.trim()) }.onSuccess {
                                reviewStoreTarget = null
                                reviewComment = ""
                                loadMarket()
                            }
                        }
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = FicgPurple)
                ) {
                    Text(s.send)
                }
            },
            dismissButton = {
                TextButton(onClick = { reviewStoreTarget = null }) { Text("✕") }
            }
        )
    }
}
