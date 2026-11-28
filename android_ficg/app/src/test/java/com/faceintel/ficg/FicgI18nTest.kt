package com.faceintel.ficg

import com.faceintel.ficg.i18n.SUPPORTED_LANGUAGES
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
            "HTTP 404"
        )
        SUPPORTED_LANGUAGES.forEach { lang ->
            val s = getStrings(lang.code)
            assertTrue(s.registerTitle.isNotBlank())
            codes.forEach { err ->
                assertTrue(translateErrorCode(err, lang.code).isNotBlank())
            }
        }
        assertEquals(getStrings("ar").errPasswordShort, translateErrorCode("ERR_PASSWORD_SHORT", "ar"))
        assertEquals(getStrings("ar").errBackendNotDeployed, translateErrorCode("HTTP 404", "ar"))
    }
}
