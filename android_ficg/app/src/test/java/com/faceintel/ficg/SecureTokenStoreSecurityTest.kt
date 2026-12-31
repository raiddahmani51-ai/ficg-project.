package com.faceintel.ficg

import com.faceintel.ficg.data.KeyValueStorage
import com.faceintel.ficg.data.SecureTokenStore
import com.faceintel.ficg.data.ServerUrlPolicy
import com.faceintel.ficg.data.TokenCryptoProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertThrows
import org.junit.Assert.assertTrue
import org.junit.Test
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

private class InMemoryKeyValueStorage : KeyValueStorage {
    val map = mutableMapOf<String, Any>()

    override fun getString(key: String, defaultValue: String?): String? =
        (map[key] as? String) ?: defaultValue

    override fun putString(key: String, value: String) {
        map[key] = value
    }

    override fun remove(key: String) {
        map.remove(key)
    }

    override fun getBoolean(key: String, defaultValue: Boolean): Boolean =
        (map[key] as? Boolean) ?: defaultValue

    override fun putBoolean(key: String, value: Boolean) {
        map[key] = value
    }

    override fun getFloat(key: String, defaultValue: Float): Float =
        (map[key] as? Float) ?: defaultValue

    override fun putFloat(key: String, value: Float) {
        map[key] = value
    }
}

private class JvmAesGcmCryptoProvider : TokenCryptoProvider {
    private val key: SecretKey = KeyGenerator.getInstance("AES").apply {
        init(256, SecureRandom())
    }.generateKey()

    override fun encrypt(plaintext: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, key)
        val iv = Base64.getEncoder().encodeToString(cipher.iv)
        val enc = Base64.getEncoder().encodeToString(cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8)))
        return "v1:$iv:$enc"
    }

    override fun decrypt(payload: String): String? {
        if (!payload.startsWith("v1:")) return null
        return try {
            val parts = payload.removePrefix("v1:").split(":")
            if (parts.size != 2) return null
            val iv = Base64.getDecoder().decode(parts[0])
            val enc = Base64.getDecoder().decode(parts[1])
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, key, GCMParameterSpec(128, iv))
            String(cipher.doFinal(enc), Charsets.UTF_8)
        } catch (_: Exception) {
            null
        }
    }
}

private class FailingCryptoProvider : TokenCryptoProvider {
    override fun encrypt(plaintext: String): String {
        throw SecurityException("Simulated Keystore failure")
    }

    override fun decrypt(payload: String): String? = null
}

class SecureTokenStoreSecurityTest {
    private val prodDefault = "https://ais-dev-n5sy25ucnd3vdvqcc3qwwt-1015787591101.europe-west2.run.app"

    @Test
    fun storesEncryptedTokenAndDecryptsRoundTrip() {
        val storage = InMemoryKeyValueStorage()
        val store = SecureTokenStore(storage, JvmAesGcmCryptoProvider(), prodDefault, isProduction = true)
        val secretToken = "ficg_jwt_secret_token_payload_12345"

        store.setSessionToken(secretToken)

        val storedRaw = storage.getString("session_token")!!
        assertTrue(storedRaw.startsWith("v1:"))
        assertFalse(storedRaw.contains(secretToken))
        assertNotEquals(secretToken, storedRaw)
        assertEquals(secretToken, store.getSessionToken())
    }

    @Test
    fun encryptionFailureThrowsAndNeverFallsBackToPlaintext() {
        val storage = InMemoryKeyValueStorage()
        val store = SecureTokenStore(storage, FailingCryptoProvider(), prodDefault, isProduction = true)

        assertThrows(SecurityException::class.java) {
            store.setSessionToken("sensitive_plaintext_token")
        }

        assertNull(storage.getString("session_token"))
        assertNull(store.getSessionToken())
    }

    @Test
    fun unencryptedLegacyTokenIsPurgedAndRejectedOnRead() {
        val storage = InMemoryKeyValueStorage()
        storage.putString("session_token", "legacy_plaintext_token")
        val store = SecureTokenStore(storage, JvmAesGcmCryptoProvider(), prodDefault, isProduction = true)

        assertNull(store.getSessionToken())
        assertNull(storage.getString("session_token"))
    }

    @Test
    fun corruptedEncryptedTokenIsPurgedOnRead() {
        val storage = InMemoryKeyValueStorage()
        storage.putString("session_token", "v1:invalid_iv:corrupted_ciphertext")
        val store = SecureTokenStore(storage, JvmAesGcmCryptoProvider(), prodDefault, isProduction = true)

        assertNull(store.getSessionToken())
        assertNull(storage.getString("session_token"))
    }

    @Test
    fun productionRestrictsToOfficialBackendOriginAndRejectsOtherDomains() {
        val storage = InMemoryKeyValueStorage()
        val store = SecureTokenStore(storage, JvmAesGcmCryptoProvider(), prodDefault, isProduction = true)

        assertTrue(ServerUrlPolicy.isProductionDefaultValid(BuildConfig.DEFAULT_BASE_URL))
        assertEquals(prodDefault, store.getServerBaseUrl())

        val badUrls = listOf(
            "http://ficg-project.onrender.com",
            "https://ais-dev-n5sy25ucnd3vdvqcc3qwwt-1015787591101.europe-west2.run.app:8443",
            "https://ais-dev-n5sy25ucnd3vdvqcc3qwwt-1015787591101.europe-west2.run.app/custom-path",
            "https://ficg-project.onrender.com",
            "https://api.faceintel-gaming.com/",
            "https://evil-attacker.example.com",
            "http://10.0.2.2:3000",
            "http://localhost:3000",
            "https://localhost:3000",
            "https://127.0.0.1:3000",
            "https://192.168.1.50:3000",
            "https://ais-dev-example.run.app",
            "https://user:pass@ficg-project.onrender.com"
        )
        for (bad in badUrls) {
            assertThrows("Expected rejection for $bad", IllegalArgumentException::class.java) {
                store.setServerBaseUrl(bad)
            }
            // Even if an unauthorized URL was previously persisted, getServerBaseUrl scrubs it
            storage.putString("server_base_url", bad)
            assertEquals(prodDefault, store.getServerBaseUrl())
            assertNull(storage.getString("server_base_url"))
        }

        store.setServerBaseUrl("https://ais-dev-n5sy25ucnd3vdvqcc3qwwt-1015787591101.europe-west2.run.app/api/health")
        assertEquals(prodDefault, store.getServerBaseUrl())
    }

    @Test
    fun serverUrlPolicyRejectsAllIpv6AndNonDecimalIpv4BypassForms() {
        val storage = InMemoryKeyValueStorage()
        val prodStore = SecureTokenStore(storage, JvmAesGcmCryptoProvider(), prodDefault, isProduction = true)
        val debugStore = SecureTokenStore(storage, JvmAesGcmCryptoProvider(), prodDefault, isProduction = false)

        val bypassUrls = listOf(
            "https://[::1]",
            "https://[0:0:0:0:0:0:0:1]:3000",
            "https://[::]:3000",
            "https://[::ffff:127.0.0.1]:3000",
            "https://[fe80::1]:3000",
            "https://[fc00::1]:3000",
            "https://[fd12:3456:789a::1]:3000",
            "https://2130706433",
            "https://0x7f000001",
            "https://0177.0.0.1",
            "https://127.1",
            "https://100.64.0.1",
            "https://169.254.169.254",
            "https://172.16.0.1",
            "https://0.0.0.0",
            "//ais-dev-n5sy25ucnd3vdvqcc3qwwt-1015787591101.europe-west2.run.app",
            "ftp://ficg-project.onrender.com"
        )

        for (bad in bypassUrls) {
            assertThrows("Expected prod rejection for $bad", IllegalArgumentException::class.java) {
                prodStore.setServerBaseUrl(bad)
            }
            assertThrows("Expected debug rejection for $bad", IllegalArgumentException::class.java) {
                debugStore.setServerBaseUrl(bad)
            }
        }
    }

    @Test
    fun debugAllowsLocalLoopbackHttpOnly() {
        val storage = InMemoryKeyValueStorage()
        val store = SecureTokenStore(storage, JvmAesGcmCryptoProvider(), prodDefault, isProduction = false)

        store.setServerBaseUrl("http://10.0.2.2:3000")
        assertEquals("http://10.0.2.2:3000", store.getServerBaseUrl())

        assertThrows(IllegalArgumentException::class.java) {
            store.setServerBaseUrl("http://evil.example.com")
        }
    }
}
