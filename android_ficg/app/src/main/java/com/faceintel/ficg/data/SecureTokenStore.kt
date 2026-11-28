package com.faceintel.ficg.data

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.faceintel.ficg.BuildConfig
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

class SecureTokenStore(context: Context) {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("ficg_secure_prefs", Context.MODE_PRIVATE)

    private fun getOrCreateAesKey(): SecretKey? {
        return try {
            val ks = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
            val existing = ks.getKey(KEY_ALIAS, null) as? SecretKey
            if (existing != null) return existing

            val gen = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
            val spec = KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
            gen.init(spec)
            gen.generateKey()
        } catch (_: Exception) {
            null
        }
    }

    fun getSessionToken(): String? {
        val raw = prefs.getString(KEY_TOKEN, null) ?: return null
        if (!raw.startsWith("v1:")) return raw
        return try {
            val parts = raw.removePrefix("v1:").split(":")
            if (parts.size != 2) return null
            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val cipherText = Base64.decode(parts[1], Base64.NO_WRAP)
            val key = getOrCreateAesKey() ?: return null
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            String(cipher.doFinal(cipherText), Charsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }

    fun setSessionToken(token: String?) {
        prefs.edit().apply {
            if (token == null) {
                remove(KEY_TOKEN)
            } else {
                val key = getOrCreateAesKey()
                val stored = if (key != null) {
                    val cipher = Cipher.getInstance("AES/GCM/NoPadding")
                    cipher.init(Cipher.ENCRYPT_MODE, key)
                    val ivB64 = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
                    val encB64 = Base64.encodeToString(
                        cipher.doFinal(token.toByteArray(Charsets.UTF_8)),
                        Base64.NO_WRAP
                    )
                    "v1:$ivB64:$encB64"
                } else {
                    token
                }
                putString(KEY_TOKEN, stored)
            }
        }.apply()
    }

    fun getLanguage(): String = prefs.getString(KEY_LANG, "ar") ?: "ar"

    fun setLanguage(lang: String) {
        prefs.edit().putString(KEY_LANG, lang).apply()
    }

    fun getDarkTheme(): Boolean = prefs.getBoolean(KEY_DARK, true)

    fun setDarkTheme(dark: Boolean) {
        prefs.edit().putBoolean(KEY_DARK, dark).apply()
    }

    fun getCountryCode(): String = prefs.getString(KEY_COUNTRY, "DZ") ?: "DZ"

    fun setCountryCode(code: String) {
        prefs.edit().putString(KEY_COUNTRY, code).apply()
    }

    fun getServerBaseUrl(): String {
        val saved = prefs.getString(KEY_SERVER_URL, null)
        val raw = if (saved.isNullOrBlank()) BuildConfig.DEFAULT_BASE_URL else saved
        return normalizeBaseUrl(raw)
    }

    fun setServerBaseUrl(url: String) {
        val clean = normalizeBaseUrl(url)
        prefs.edit().apply {
            if (url.trim().isEmpty() || clean == normalizeBaseUrl(BuildConfig.DEFAULT_BASE_URL)) {
                remove(KEY_SERVER_URL)
            } else {
                putString(KEY_SERVER_URL, clean)
            }
        }.apply()
    }

    private fun normalizeBaseUrl(raw: String): String {
        var clean = raw.trim()
        if (clean.isEmpty()) return BuildConfig.DEFAULT_BASE_URL.trimEnd('/')
        if (!clean.startsWith("http://") && !clean.startsWith("https://")) {
            clean = "https://$clean"
        }
        clean = clean.trimEnd('/')
        for (suffix in listOf("/api/auth/register", "/api/auth/login", "/api/health", "/api")) {
            if (clean.endsWith(suffix)) {
                clean = clean.removeSuffix(suffix).trimEnd('/')
            }
        }
        return clean
    }

    companion object {
        private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
        private const val KEY_ALIAS = "ficg_session_aes_key"
        private const val KEY_TOKEN = "session_token"
        private const val KEY_LANG = "app_language"
        private const val KEY_DARK = "dark_theme"
        private const val KEY_COUNTRY = "country_code"
        private const val KEY_SERVER_URL = "server_base_url"
    }
}
