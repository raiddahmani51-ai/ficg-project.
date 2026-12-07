package com.faceintel.ficg

import com.faceintel.ficg.i18n.SUPPORTED_LANGUAGES
import com.faceintel.ficg.i18n.getExtraStrings
import com.faceintel.ficg.i18n.getLanguageLabel
import com.faceintel.ficg.i18n.getStrings
import com.faceintel.ficg.i18n.isRtlLanguage
import com.faceintel.ficg.i18n.translateErrorCode
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class FicgI18nTest {
    @Test
    fun arabicIsDefaultRtlAndOthersLtr() {
        assertTrue(isRtlLanguage("ar"))
        listOf("en", "fr", "es", "de", "pt", "tr", "ja", "zh").forEach { code ->
            assertFalse("$code must be LTR", isRtlLanguage(code))
        }
    }

    @Test
    fun noCjkCharactersLeakIntoArabicOrEnglishLabels() {
        val cjkRegex = Regex("[\\u3040-\\u30ff\\u4e00-\\u9fff]")
        listOf("ar", "en", "fr", "es", "de", "pt", "tr").forEach { ui ->
            SUPPORTED_LANGUAGES.forEach { lang ->
                val label = getLanguageLabel(lang, ui)
                assertFalse("CJK leaked for ${lang.code} in $ui", cjkRegex.containsMatchIn(label))
            }
        }
    }

    @Test
    fun errorCodesTranslateInAllSupportedLanguages() {
        val codes = listOf(
            "ERR_USERNAME_INVALID",
            "ERR_EMAIL_INVALID",
            "ERR_PASSWORD_SHORT",
            "ERR_ACCOUNT_EXISTS",
            "ERR_SERVER_SAVE_FAILED",
            "ERR_BACKEND_NOT_DEPLOYED",
            "ERR_BACKEND_AUTH_GATE",
            "VIDEO_TOO_LARGE",
            "IMAGE_TOO_LARGE",
            "INVALID_MEDIA_SIGNATURE",
            "ERR_FRIENDS_ONLY",
            "ERR_DM_DISABLED",
            "ERR_FRIEND_REQUESTS_DISABLED",
            "ERR_SPAM_DETECTED",
            "ERR_RATE_LIMITED",
            "ERR_CONTENT_MODERATION",
            "ERR_BLOCKED",
            "ERR_FORBIDDEN_PRODUCT",
            "ERR_CHILD_LIVE_BLOCKED",
            "ERR_LIVE_INFRA_NOT_READY",
            "ERR_REPOST_DISABLED",
            "ERR_COMMENTS_DISABLED",
            "ERR_AI_UNAVAILABLE",
            "ERR_NO_INTERNET",
            "ERR_SERVER_TIMEOUT",
            "ERR_ENDPOINT_NOT_FOUND:/api/stories",
            "HTTP 404"
        )
        SUPPORTED_LANGUAGES.forEach { lang ->
            val s = getStrings(lang.code)
            val ex = getExtraStrings(lang.code)
            assertTrue(s.registerTitle.isNotBlank())
            assertTrue(s.chatsTab.isNotBlank())
            assertTrue(s.findPlayersTab.isNotBlank())
            assertTrue(s.navHomeFull.isNotBlank())
            assertTrue(s.navReelsFull.isNotBlank())
            assertTrue(s.navGamesShort.isNotBlank())
            assertTrue(s.navFriendsShort.isNotBlank())
            assertTrue(s.navProfileFull.isNotBlank())
            assertTrue(s.createActionTitle.isNotBlank())
            assertTrue(ex.navExplore.isNotBlank())
            assertTrue(ex.navMarketplace.isNotBlank())
            assertTrue(ex.navCommunity.isNotBlank())
            assertTrue(ex.vipBadgeNote.isNotBlank())
            codes.forEach { err ->
                assertTrue(translateErrorCode(err, lang.code).isNotBlank())
            }
        }
        assertEquals(getStrings("ar").errPasswordShort, translateErrorCode("ERR_PASSWORD_SHORT", "ar"))
        assertEquals(getStrings("ar").errBackendNotDeployed, translateErrorCode("HTTP 404", "ar"))
        assertEquals(getStrings("ar").errFriendsOnly, translateErrorCode("ERR_FRIENDS_ONLY", "ar"))
        assertEquals(getStrings("en").errSpamDetected, translateErrorCode("ERR_SPAM_DETECTED", "en"))
        assertEquals(getExtraStrings("ar").errForbiddenProduct, translateErrorCode("ERR_FORBIDDEN_PRODUCT", "ar"))
        assertEquals(getExtraStrings("en").childLiveBlocked, translateErrorCode("ERR_CHILD_LIVE_BLOCKED", "en"))
        assertTrue(translateErrorCode("ERR_ENDPOINT_NOT_FOUND:/api/stories", "ar").contains("/api/stories"))
        assertTrue(translateErrorCode("ERR_NO_INTERNET", "ar").isNotBlank())
        assertTrue(translateErrorCode("ERR_SERVER_TIMEOUT", "en").isNotBlank())
    }
}
