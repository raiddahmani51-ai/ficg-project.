package com.viceintel.gta6.data

import android.content.Context
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringSetPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map

private val Context.bookmarksDataStore by preferencesDataStore(name = "vice_intel_bookmarks")

class BookmarksStore(private val context: Context) {

    private val dossiersKey = stringSetPreferencesKey("saved_dossiers")
    private val codesKey = stringSetPreferencesKey("saved_codes")

    val savedDossierIds: Flow<Set<String>> = context.bookmarksDataStore.data.map { prefs ->
        prefs[dossiersKey] ?: emptySet()
    }

    val savedCodeIds: Flow<Set<String>> = context.bookmarksDataStore.data.map { prefs ->
        prefs[codesKey] ?: emptySet()
    }

    suspend fun toggleDossier(id: String) {
        context.bookmarksDataStore.edit { prefs ->
            val current = prefs[dossiersKey] ?: emptySet()
            prefs[dossiersKey] = if (id in current) current - id else current + id
        }
    }

    suspend fun toggleCode(id: String) {
        context.bookmarksDataStore.edit { prefs ->
            val current = prefs[codesKey] ?: emptySet()
            prefs[codesKey] = if (id in current) current - id else current + id
        }
    }
}
