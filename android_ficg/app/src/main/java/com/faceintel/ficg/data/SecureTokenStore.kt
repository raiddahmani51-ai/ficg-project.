package com.faceintel.ficg.data

import android.content.Context
import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import com.faceintel.ficg.BuildConfig
import java.net.URI
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

interface KeyValueStorage {
    fun getString(key: String, defaultValue: String? = null): String?
    fun putString(key: String, value: String)
    fun remove(key: String)
    fun getBoolean(key: String, defaultValue: Boolean): Boolean
    fun putBoolean(key: String, value: Boolean)
    fun getFloat(key: String, defaultValue: Float): Float
    fun putFloat(key: String, value: Float)
}

interface TokenCryptoProvider {
    fun encrypt(plaintext: String): String
    fun decrypt(payload: String): String?
}

private class SharedPreferencesKeyValueStorage(context: Context) : KeyValueStorage {
    private val prefs: SharedPreferences =
        context.getSharedPreferences("ficg_secure_prefs", Context.MODE_PRIVATE)

    override fun getString(key: String, defaultValue: String?): String? =
        prefs.getString(key, defaultValue)

    override fun putString(key: String, value: String) {
        prefs.edit().putString(key, value).apply()
    }

    override fun remove(key: String) {
        prefs.edit().remove(key).apply()
    }

    override fun getBoolean(key: String, defaultValue: Boolean): Boolean =
        prefs.getBoolean(key, defaultValue)

    override fun putBoolean(key: String, value: Boolean) {
        prefs.edit().putBoolean(key, value).apply()
    }

    override fun getFloat(key: String, defaultValue: Float): Float =
        prefs.getFloat(key, defaultValue)

    override fun putFloat(key: String, value: Float) {
        prefs.edit().putFloat(key, value).apply()
    }
}

private class AndroidKeyStoreCryptoProvider : TokenCryptoProvider {
    private fun getOrCreateAesKey(): SecretKey {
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
        return gen.generateKey()
    }

    override fun encrypt(plaintext: String): String {
        return try {
            val key = getOrCreateAesKey()
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.ENCRYPT_MODE, key)
            val ivB64 = Base64.encodeToString(cipher.iv, Base64.NO_WRAP)
            val encB64 = Base64.encodeToString(
                cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8)),
                Base64.NO_WRAP
            )
            "v1:$ivB64:$encB64"
        } catch (e: SecurityException) {
            throw e
        } catch (e: Exception) {
            throw SecurityException("AndroidKeyStore encryption failed", e)
        }
    }

    override fun decrypt(payload: String): String? {
        if (!payload.startsWith("v1:")) return null
        return try {
            val parts = payload.removePrefix("v1:").split(":")
            if (parts.size != 2) return null
            val iv = Base64.decode(parts[0], Base64.NO_WRAP)
            val cipherText = Base64.decode(parts[1], Base64.NO_WRAP)
            val ks = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
            val key = ks.getKey(KEY_ALIAS, null) as? SecretKey ?: return null
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            String(cipher.doFinal(cipherText), Charsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }

    companion object {
        private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
        private const val KEY_ALIAS = "ficg_session_aes_key"
    }
}

object ServerUrlPolicy {
    const val PRODUCTION_ORIGIN = "https://ais-dev-n5sy25ucnd3vdvqcc3qwwt-1015787591101.europe-west2.run.app"
    private const val PRODUCTION_HOST = "ais-dev-n5sy25ucnd3vdvqcc3qwwt-1015787591101.europe-west2.run.app"
    private val DECIMAL_OR_SHORT_IPV4_REGEX =
        Regex("^(?:0x[0-9a-f]+|0[0-7]*|\\d+)(?:\\.(?:0x[0-9a-f]+|0[0-7]*|\\d+)){0,3}$", RegexOption.IGNORE_CASE)
    private val API_SUFFIXES = listOf("/api/auth/register", "/api/auth/login", "/api/health", "/api")

    fun isProductionDefaultValid(url: String): Boolean {
        return runCatching {
            validateAndNormalize(url, isProduction = true, defaultBaseUrl = PRODUCTION_ORIGIN) == PRODUCTION_ORIGIN
        }.getOrDefault(false)
    }

    fun validateAndNormalize(
        raw: String,
        isProduction: Boolean,
        defaultBaseUrl: String = PRODUCTION_ORIGIN
    ): String {
        val trimmed = raw.trim()
        if (trimmed.isEmpty()) {
            val fallback = defaultBaseUrl.trim().ifEmpty { PRODUCTION_ORIGIN }
            return if (fallback == trimmed) PRODUCTION_ORIGIN else validateAndNormalize(fallback, isProduction, PRODUCTION_ORIGIN)
        }
        val lower = trimmed.lowercase()
        if (trimmed.startsWith("//") || (!lower.startsWith("https://") && !lower.startsWith("http://"))) {
            throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
        }

        val uri = try {
            URI(trimmed)
        } catch (_: Exception) {
            throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
        }

        if (uri.userInfo != null || uri.rawAuthority?.contains("@") == true || uri.rawQuery != null || uri.rawFragment != null) {
            throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
        }

        val scheme = uri.scheme?.lowercase().orEmpty()
        if (scheme != "https" && scheme != "http") {
            throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
        }

        val host = uri.host?.trim().orEmpty()
        if (host.isEmpty()) {
            throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
        }

        val bare = host.removePrefix("[").removeSuffix("]")
        if (host.startsWith("[") || host.endsWith("]") || bare.contains(":")) {
            throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
        }

        var path = (uri.rawPath ?: "").trimEnd('/')
        for (suffix in API_SUFFIXES) {
            if (path.endsWith(suffix)) {
                path = path.removeSuffix(suffix).trimEnd('/')
                break
            }
        }
        if (path.isNotEmpty()) {
            throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
        }

        val lowerHost = bare.lowercase()
        val isNumericHost = DECIMAL_OR_SHORT_IPV4_REGEX.matches(lowerHost)
        if (isNumericHost) {
            val octets = lowerHost.split(".")
            val validCanonicalIpv4 = octets.size == 4 && octets.all { part ->
                part.isNotEmpty() && !(part.length > 1 && part.startsWith("0")) && (part.toIntOrNull() in 0..255)
            }
            if (!validCanonicalIpv4) {
                throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
            }
            if (isProduction) {
                throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
            }
            val isDebugLoopbackIpv4 = lowerHost == "127.0.0.1" || lowerHost == "10.0.2.2"
            if (!isDebugLoopbackIpv4) {
                throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
            }
        }

        if (isProduction) {
            if (scheme != "https" || (uri.port != -1 && uri.port != 443) || lowerHost != PRODUCTION_HOST) {
                throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
            }
            return PRODUCTION_ORIGIN
        }

        if (scheme == "http") {
            val isDebugLoopbackHost = lowerHost == "localhost" || lowerHost == "127.0.0.1" || lowerHost == "10.0.2.2"
            if (!isDebugLoopbackHost) {
                throw IllegalArgumentException("ERR_INSECURE_SERVER_URL")
            }
        }

        return if (uri.port != -1) "$scheme://$lowerHost:${uri.port}" else "$scheme://$lowerHost"
    }
}

class SecureTokenStore(
    private val storage: KeyValueStorage,
    private val crypto: TokenCryptoProvider,
    private val defaultBaseUrl: String = ServerUrlPolicy.PRODUCTION_ORIGIN,
    private val isProduction: Boolean = !BuildConfig.DEBUG
) {
    constructor(context: Context) : this(
        storage = SharedPreferencesKeyValueStorage(context.applicationContext),
        crypto = AndroidKeyStoreCryptoProvider(),
        defaultBaseUrl = BuildConfig.DEFAULT_BASE_URL,
        isProduction = !BuildConfig.DEBUG
    )

    fun getSessionToken(): String? {
        val raw = storage.getString(KEY_TOKEN, null) ?: return null
        if (!raw.startsWith("v1:")) {
            storage.remove(KEY_TOKEN)
            return null
        }
        val decrypted = crypto.decrypt(raw)
        if (decrypted == null) {
            storage.remove(KEY_TOKEN)
            return null
        }
        return decrypted
    }

    fun setSessionToken(token: String?) {
        if (token == null) {
            storage.remove(KEY_TOKEN)
            return
        }
        val encrypted = try {
            crypto.encrypt(token)
        } catch (e: SecurityException) {
            storage.remove(KEY_TOKEN)
            throw e
        } catch (e: Exception) {
            storage.remove(KEY_TOKEN)
            throw SecurityException("Encrypted token storage failed", e)
        }
        if (!encrypted.startsWith("v1:")) {
            storage.remove(KEY_TOKEN)
            throw SecurityException("Encrypted token payload missing v1 prefix")
        }
        storage.putString(KEY_TOKEN, encrypted)
    }

    fun getLanguage(): String = storage.getString(KEY_LANG, "ar") ?: "ar"

    fun setLanguage(lang: String) {
        storage.putString(KEY_LANG, lang)
    }

    fun getDarkTheme(): Boolean = storage.getBoolean(KEY_DARK, true)

    fun setDarkTheme(dark: Boolean) {
        storage.putBoolean(KEY_DARK, dark)
    }

    fun getCountryCode(): String = storage.getString(KEY_COUNTRY, "DZ") ?: "DZ"

    fun setCountryCode(code: String) {
        storage.putString(KEY_COUNTRY, code)
    }

    fun getServerBaseUrl(): String {
        val resolvedDefault = ServerUrlPolicy.validateAndNormalize(
            defaultBaseUrl,
            isProduction = isProduction,
            defaultBaseUrl = ServerUrlPolicy.PRODUCTION_ORIGIN
        )
        val saved = storage.getString(KEY_SERVER_URL, null)
        if (saved.isNullOrBlank()) {
            return resolvedDefault
        }
        val validated = runCatching {
            ServerUrlPolicy.validateAndNormalize(
                saved,
                isProduction = isProduction,
                defaultBaseUrl = resolvedDefault
            )
        }.getOrNull()
        if (validated == null) {
            storage.remove(KEY_SERVER_URL)
            return resolvedDefault
        }
        return validated
    }

    fun setServerBaseUrl(url: String) {
        if (url.trim().isEmpty()) {
            storage.remove(KEY_SERVER_URL)
            return
        }
        val resolvedDefault = ServerUrlPolicy.validateAndNormalize(
            defaultBaseUrl,
            isProduction = isProduction,
            defaultBaseUrl = ServerUrlPolicy.PRODUCTION_ORIGIN
        )
        val clean = ServerUrlPolicy.validateAndNormalize(
            url,
            isProduction = isProduction,
            defaultBaseUrl = resolvedDefault
        )
        if (clean == resolvedDefault) {
            storage.remove(KEY_SERVER_URL)
        } else {
            storage.putString(KEY_SERVER_URL, clean)
        }
    }

    fun getFontScale(): Float = storage.getFloat(KEY_FONT_SCALE, 1.0f).coerceIn(0.85f, 1.35f)

    fun setFontScale(scale: Float) {
        storage.putFloat(KEY_FONT_SCALE, scale.coerceIn(0.85f, 1.35f))
    }

    fun getHighContrast(): Boolean = storage.getBoolean(KEY_HIGH_CONTRAST, false)

    fun setHighContrast(enabled: Boolean) {
        storage.putBoolean(KEY_HIGH_CONTRAST, enabled)
    }

    fun getReducedMotion(): Boolean = storage.getBoolean(KEY_REDUCED_MOTION, false)

    fun setReducedMotion(enabled: Boolean) {
        storage.putBoolean(KEY_REDUCED_MOTION, enabled)
    }

    fun getLocalVideoDraftsJson(): String = storage.getString(KEY_LOCAL_VIDEO_DRAFTS, "[]") ?: "[]"

    fun saveLocalVideoDraftsJson(json: String) {
        storage.putString(KEY_LOCAL_VIDEO_DRAFTS, json)
    }

    companion object {
        private const val KEY_TOKEN = "session_token"
        private const val KEY_LANG = "app_language"
        private const val KEY_DARK = "dark_theme"
        private const val KEY_COUNTRY = "country_code"
        private const val KEY_SERVER_URL = "server_base_url"
        private const val KEY_FONT_SCALE = "a11y_font_scale"
        private const val KEY_HIGH_CONTRAST = "a11y_high_contrast"
        private const val KEY_REDUCED_MOTION = "a11y_reduced_motion"
        private const val KEY_LOCAL_VIDEO_DRAFTS = "local_video_drafts"
    }
}
