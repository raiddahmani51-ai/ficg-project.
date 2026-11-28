package com.viceintel.gta6.data

import androidx.annotation.DrawableRes

enum class AppSection(val label: String) {
    OVERVIEW("الرئيسية"),
    NEWS("الأخبار والتسريبات"),
    EVENTS("الأحداث والخريطة"),
    CODES("الأكواد السرية")
}

enum class NewsCategory(val label: String) {
    ALL("الكل"),
    OFFICIAL("أخبار رسمية"),
    LEAKS("تسريبات تقنية"),
    MAP("تحليل الخريطة"),
    STORY("الشخصيات والقصة")
}

enum class CredibilityFilter(val label: String) {
    ALL("الكل"),
    CONFIRMED("مؤكد رسمياً"),
    VERIFIED_LEAK("تسريب موثوق"),
    PENDING("قيد التحقق")
}

data class DossierItem(
    val id: String,
    val title: String,
    val summary: String,
    val category: NewsCategory,
    val credibility: CredibilityFilter,
    val date: String,
    val readTime: String,
    val source: String,
    @DrawableRes val imageRes: Int,
    val imageCaption: String,
    val keyFacts: List<String>,
    val fullContent: List<String>
)

enum class TimelinePhase(val label: String) {
    ALL("الكل"),
    ARCHIVE("الماضي والأرشيف"),
    OFFICIAL("الإعلانات الرسمية"),
    UPDATES_2026("تحديثات 2026")
}

data class TimelineEvent(
    val id: String,
    val dateLabel: String,
    val year: String,
    val title: String,
    val description: String,
    val phase: TimelinePhase,
    val impact: String
)

data class LeonidaRegion(
    val id: String,
    val nameAr: String,
    val nameEn: String,
    val biome: String,
    val coordinates: String,
    val description: String,
    val landmarks: List<String>,
    val secretNote: String,
    @DrawableRes val imageRes: Int
)

enum class CheatCategory(val label: String) {
    ALL("الكل"),
    ABILITIES("القدرات والصحة"),
    WEAPONS("الأسلحة والقتال"),
    VEHICLES("المركبات"),
    POLICE("الشرطة والمطاردة"),
    WEATHER("الطقس والبيئة")
}

enum class PlatformType(val label: String) {
    PS5("PlayStation 5"),
    XBOX("Xbox Series X|S"),
    PC("PC (وحدة الأوامر)"),
    PHONE("الهاتف داخل اللعبة")
}

data class SecretCodeItem(
    val id: String,
    val name: String,
    val effect: String,
    val category: CheatCategory,
    val status: String,
    val ps5: List<String>,
    val xbox: List<String>,
    val pc: String,
    val phone: String,
    val note: String? = null
)

data class HiddenMystery(
    val id: String,
    val title: String,
    val region: String,
    val coordinates: String,
    val summary: String,
    val clue: String,
    val discoveryType: String
)
