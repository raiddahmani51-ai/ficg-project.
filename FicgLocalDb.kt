package com.faceintel.ficg.data

import android.content.ContentValues
import android.content.Context
import android.database.sqlite.SQLiteDatabase
import android.database.sqlite.SQLiteOpenHelper
import com.faceintel.ficg.model.CommunityPost
import com.faceintel.ficg.model.CountryOption
import com.faceintel.ficg.model.GameCode
import com.faceintel.ficg.model.GameInfo
import com.faceintel.ficg.model.NewsArticle
import com.faceintel.ficg.model.SyncManifest
import org.json.JSONArray

class FicgLocalDb(context: Context) : SQLiteOpenHelper(context, "ficg_offline.db", null, 2) {

    override fun onCreate(db: SQLiteDatabase) {
        createTables(db)
        seedOfflineFallback(db)
    }

    private fun createTables(db: SQLiteDatabase) {
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS games (
                id TEXT PRIMARY KEY,
                slug TEXT NOT NULL,
                name TEXT NOT NULL,
                genre TEXT NOT NULL,
                category TEXT NOT NULL DEFAULT 'Action',
                description TEXT NOT NULL DEFAULT '',
                developer TEXT NOT NULL DEFAULT '',
                latest_update_note TEXT NOT NULL DEFAULT '',
                followers_count INTEGER NOT NULL DEFAULT 0,
                is_following INTEGER NOT NULL DEFAULT 0,
                cover_image TEXT NOT NULL,
                is_popular INTEGER NOT NULL
            )
            """
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS news_articles (
                id TEXT PRIMARY KEY,
                game_id TEXT NOT NULL,
                title TEXT NOT NULL,
                summary TEXT NOT NULL,
                category TEXT NOT NULL,
                credibility TEXT NOT NULL,
                image_url TEXT NOT NULL,
                source TEXT NOT NULL,
                published_at TEXT NOT NULL,
                updated_at TEXT NOT NULL,
                is_trending INTEGER NOT NULL,
                full_content_json TEXT NOT NULL
            )
            """
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS game_codes (
                id TEXT PRIMARY KEY,
                game_id TEXT NOT NULL,
                title TEXT NOT NULL,
                effect TEXT NOT NULL,
                category TEXT NOT NULL,
                status TEXT NOT NULL,
                ps5_json TEXT NOT NULL,
                xbox_json TEXT NOT NULL,
                pc_code TEXT NOT NULL,
                mobile_code TEXT NOT NULL,
                note TEXT,
                updated_at TEXT NOT NULL
            )
            """
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS saved_offline (
                item_key TEXT PRIMARY KEY
            )
            """
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS cached_posts (
                id TEXT PRIMARY KEY,
                author_id TEXT NOT NULL,
                author_username TEXT NOT NULL,
                author_display_name TEXT NOT NULL,
                author_avatar_color TEXT NOT NULL,
                author_is_vip INTEGER NOT NULL,
                author_platforms_json TEXT NOT NULL,
                game_id TEXT NOT NULL,
                game_name TEXT NOT NULL,
                country_code TEXT NOT NULL,
                country_name TEXT NOT NULL,
                region_state TEXT NOT NULL,
                content TEXT NOT NULL,
                media_url TEXT NOT NULL,
                media_type TEXT NOT NULL,
                is_trending INTEGER NOT NULL,
                likes_count INTEGER NOT NULL,
                comments_count INTEGER NOT NULL,
                liked_by_me INTEGER NOT NULL DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """
        )
        db.execSQL(
            """
            CREATE TABLE IF NOT EXISTS sync_manifest (
                id INTEGER PRIMARY KEY,
                release_version INTEGER NOT NULL,
                release_label TEXT NOT NULL,
                last_weekly_published_at TEXT NOT NULL,
                last_client_synced_at TEXT NOT NULL
            )
            """
        )
    }

    override fun onUpgrade(db: SQLiteDatabase, oldVersion: Int, newVersion: Int) {
        if (oldVersion < 2) {
            db.execSQL("DROP TABLE IF EXISTS games")
            db.execSQL("DROP TABLE IF EXISTS news_articles")
            db.execSQL("DROP TABLE IF EXISTS game_codes")
            db.execSQL("DROP TABLE IF EXISTS cached_posts")
            db.execSQL("DROP TABLE IF EXISTS sync_manifest")
            createTables(db)
            seedOfflineFallback(db)
        }
    }

    private fun seedOfflineFallback(db: SQLiteDatabase) {
        val defaultGames = listOf(
            GameInfo("gta6", "gta-6", "GTA 6", "عالم مفتوح وأكشن", "Open World", "قسم ليونيدا وأخبار GTA VI.", "Rockstar Games", "تحديث استقرار طور الأونلاين", 18420, false, 0, 0, 0, 0, "", true),
            GameInfo("gta5", "gta-5", "GTA 5", "عالم مفتوح وأونلاين", "Open World", "مجتمع لوس سانتوس والشفرات.", "Rockstar Games", "فعالية المهام المضاعفة", 14300, false, 0, 0, 0, 0, "", true),
            GameInfo("minecraft", "minecraft", "Minecraft", "بناء وبقاء", "Sandbox", "عوالم البناء والريدستون.", "Mojang Studios", "تحسين غرف التحدي والأداء", 16250, false, 0, 0, 0, 0, "", true),
            GameInfo("roblox", "roblox", "Roblox", "عوالم إبداعية", "Sandbox", "مراجعات المابات وأكواد الهدايا.", "Roblox Corporation", "أكواد موسمية جديدة", 15110, false, 0, 0, 0, 0, "", true),
            GameInfo("freefire", "free-fire", "Free Fire", "باتل رويال موبايل", "Battle Royale", "سكوادات وحساسية وأكواد استرداد.", "Garena", "الموسم التنافسي لبرمودا", 19850, false, 0, 0, 0, 0, "", true),
            GameInfo("pubg", "pubg-mobile", "PUBG Mobile", "باتل رويال تكتيكي", "Battle Royale", "تعديلات الأسلحة والحساسية.", "KRAFTON", "توازن بنادق إيرانغل", 17640, false, 0, 0, 0, 0, "", true),
            GameInfo("cod", "call-of-duty", "Call of Duty", "تصويب منظور أول", "FPS", "تخصيصات Warzone وCOD Mobile.", "Activision", "خرائط الموسم الجديد", 13920, false, 0, 0, 0, 0, "", true),
            GameInfo("eafc", "ea-sports-fc", "EA SPORTS FC", "رياضة وكرة قدم", "Sports", "تكتيكات وتشكيلات وبطولات.", "EA Sports", "تحديث تشكيلة الأسبوع", 12480, false, 0, 0, 0, 0, "", true),
            GameInfo("fortnite", "fortnite", "Fortnite", "باتل رويال وبناء", "Battle Royale", "خرائط UEFN ومواجهات البناء.", "Epic Games", "مركبات الفصل الجديد", 14790, false, 0, 0, 0, 0, "", true),
            GameInfo("valorant", "valorant", "Valorant", "تصويب تكتيكي 5v5", "FPS", "تشكيلات العملاء والتصويب.", "Riot Games", "تحديث توازن العملاء", 9640, false, 0, 0, 0, 0, "", true),
            GameInfo("apex", "apex-legends", "Apex Legends", "باتل رويال بالقدرات", "Battle Royale", "استراتيجيات الأساطير والتصنيف.", "Respawn Entertainment", "تحديث حلبة التصنيف", 8120, false, 0, 0, 0, 0, "", true)
        )
        defaultGames.forEach { g ->
            val cv = ContentValues().apply {
                put("id", g.id)
                put("slug", g.slug)
                put("name", g.name)
                put("genre", g.genre)
                put("category", g.category)
                put("description", g.description)
                put("developer", g.developer)
                put("latest_update_note", g.latestUpdateNote)
                put("followers_count", g.followersCount)
                put("is_following", if (g.isFollowing) 1 else 0)
                put("cover_image", g.coverImage)
                put("is_popular", if (g.isPopular) 1 else 0)
            }
            db.insert("games", null, cv)
        }

        val fallbackNews = ContentValues().apply {
            put("id", "dossier-launch-nov-2026")
            put("game_id", "gta6")
            put("title", "إطلاق جي تي اي 6 الرسمي: تفاصيل ولاية ليونيدا وطور الأونلاين")
            put("summary", "ملخص رسمي محفوظ للقراءة دون إنترنت حول خريطة ليونيدا ومحرك RAGE 9.")
            put("category", "أخبار رسمية")
            put("credibility", "مؤكد رسمياً")
            put("image_url", "")
            put("source", "Rockstar Games")
            put("published_at", "2026-11-19")
            put("updated_at", "2026-11-21")
            put("is_trending", 1)
            put("full_content_json", JSONArray(listOf(
                "هذه المقالة متاحة للقراءة دون اتصال بالإنترنت وسيتم تحديثها تلقائياً عند المزامنة مع الخادم."
            )).toString())
        }
        db.insert("news_articles", null, fallbackNews)

        val fallbackCode = ContentValues().apply {
            put("id", "cheat-invincibility")
            put("game_id", "gta6")
            put("title", "المناعة المؤقتة (عدم الموت)")
            put("effect", "يجعل الشخصية منيعة ضد الرصاص والانفجارات لمدة 5 دقائق.")
            put("category", "القدرات والصحة")
            put("status", "نمط RAGE كلاسيكي")
            put("ps5_json", JSONArray(listOf("→", "✕", "→", "←", "→", "R1", "→", "←", "✕", "△")).toString())
            put("xbox_json", JSONArray(listOf("→", "A", "→", "←", "→", "RB", "→", "←", "A", "Y")).toString())
            put("pc_code", "PAINKILLER")
            put("mobile_code", "1-999-724-654-5537")
            put("note", "يعطل الإنجازات في الجلسة الحالية")
            put("updated_at", "2026-11-21")
        }
        db.insert("game_codes", null, fallbackCode)
    }

    fun writeBundle(
        manifest: SyncManifest,
        games: List<GameInfo>,
        news: List<NewsArticle>,
        codes: List<GameCode>
    ) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("games", null, null)
            games.forEach { g ->
                db.insert("games", null, ContentValues().apply {
                    put("id", g.id)
                    put("slug", g.slug)
                    put("name", g.name)
                    put("genre", g.genre)
                    put("category", g.category)
                    put("description", g.description)
                    put("developer", g.developer)
                    put("latest_update_note", g.latestUpdateNote)
                    put("followers_count", g.followersCount)
                    put("is_following", if (g.isFollowing) 1 else 0)
                    put("cover_image", g.coverImage)
                    put("is_popular", if (g.isPopular) 1 else 0)
                })
            }

            db.delete("news_articles", null, null)
            news.forEach { n ->
                db.insert("news_articles", null, ContentValues().apply {
                    put("id", n.id)
                    put("game_id", n.gameId)
                    put("title", n.title)
                    put("summary", n.summary)
                    put("category", n.category)
                    put("credibility", n.credibility)
                    put("image_url", n.imageUrl)
                    put("source", n.source)
                    put("published_at", n.publishedAt)
                    put("updated_at", n.updatedAt)
                    put("is_trending", if (n.isTrending) 1 else 0)
                    put("full_content_json", JSONArray(n.fullContent).toString())
                })
            }

            db.delete("game_codes", null, null)
            codes.forEach { c ->
                db.insert("game_codes", null, ContentValues().apply {
                    put("id", c.id)
                    put("game_id", c.gameId)
                    put("title", c.title)
                    put("effect", c.effect)
                    put("category", c.category)
                    put("status", c.status)
                    put("ps5_json", JSONArray(c.ps5).toString())
                    put("xbox_json", JSONArray(c.xbox).toString())
                    put("pc_code", c.pcCode)
                    put("mobile_code", c.mobileCode)
                    put("note", c.note)
                    put("updated_at", c.updatedAt)
                })
            }

            db.delete("sync_manifest", null, null)
            db.insert("sync_manifest", null, ContentValues().apply {
                put("id", 1)
                put("release_version", manifest.releaseVersion)
                put("release_label", manifest.releaseLabel)
                put("last_weekly_published_at", manifest.lastWeeklyPublishedAt)
                put("last_client_synced_at", manifest.lastClientSyncedAt)
            })

            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun readManifest(): SyncManifest? {
        readableDatabase.rawQuery(
            "SELECT release_version, release_label, last_weekly_published_at, last_client_synced_at FROM sync_manifest WHERE id = 1",
            null
        ).use { cursor ->
            if (cursor.moveToFirst()) {
                return SyncManifest(
                    releaseVersion = cursor.getInt(0),
                    releaseLabel = cursor.getString(1),
                    lastWeeklyPublishedAt = cursor.getString(2),
                    lastClientSyncedAt = cursor.getString(3)
                )
            }
        }
        return null
    }

    fun readGames(): List<GameInfo> {
        val list = mutableListOf<GameInfo>()
        readableDatabase.rawQuery(
            "SELECT id, slug, name, genre, category, description, developer, latest_update_note, followers_count, is_following, cover_image, is_popular FROM games",
            null
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    GameInfo(
                        id = c.getString(0),
                        slug = c.getString(1),
                        name = c.getString(2),
                        genre = c.getString(3),
                        category = c.getString(4),
                        description = c.getString(5),
                        developer = c.getString(6),
                        latestUpdateNote = c.getString(7),
                        followersCount = c.getInt(8),
                        isFollowing = c.getInt(9) == 1,
                        coverImage = c.getString(10),
                        isPopular = c.getInt(11) == 1
                    )
                )
            }
        }
        return list
    }

    fun readNews(): List<NewsArticle> {
        val list = mutableListOf<NewsArticle>()
        readableDatabase.rawQuery(
            "SELECT id, game_id, title, summary, category, credibility, image_url, source, published_at, updated_at, is_trending, full_content_json FROM news_articles ORDER BY published_at DESC",
            null
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    NewsArticle(
                        id = c.getString(0),
                        gameId = c.getString(1),
                        title = c.getString(2),
                        summary = c.getString(3),
                        category = c.getString(4),
                        credibility = c.getString(5),
                        imageUrl = c.getString(6),
                        source = c.getString(7),
                        publishedAt = c.getString(8),
                        updatedAt = c.getString(9),
                        isTrending = c.getInt(10) == 1,
                        fullContent = jsonArrayToList(c.getString(11))
                    )
                )
            }
        }
        return list
    }

    fun readCodes(): List<GameCode> {
        val list = mutableListOf<GameCode>()
        readableDatabase.rawQuery(
            "SELECT id, game_id, title, effect, category, status, ps5_json, xbox_json, pc_code, mobile_code, note, updated_at FROM game_codes ORDER BY updated_at DESC",
            null
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    GameCode(
                        id = c.getString(0),
                        gameId = c.getString(1),
                        title = c.getString(2),
                        effect = c.getString(3),
                        category = c.getString(4),
                        status = c.getString(5),
                        ps5 = jsonArrayToList(c.getString(6)),
                        xbox = jsonArrayToList(c.getString(7)),
                        pcCode = c.getString(8),
                        mobileCode = c.getString(9),
                        note = c.getString(10),
                        updatedAt = c.getString(11)
                    )
                )
            }
        }
        return list
    }

    fun readSavedKeys(): Set<String> {
        val out = mutableSetOf<String>()
        readableDatabase.rawQuery("SELECT item_key FROM saved_offline", null).use { c ->
            while (c.moveToNext()) out.add(c.getString(0))
        }
        return out
    }

    fun toggleSavedKey(key: String): Set<String> {
        val db = writableDatabase
        val exists = db.rawQuery("SELECT 1 FROM saved_offline WHERE item_key = ?", arrayOf(key)).use {
            it.moveToFirst()
        }
        if (exists) {
            db.delete("saved_offline", "item_key = ?", arrayOf(key))
        } else {
            db.insert("saved_offline", null, ContentValues().apply { put("item_key", key) })
        }
        return readSavedKeys()
    }

    fun cachePosts(posts: List<CommunityPost>) {
        val db = writableDatabase
        db.beginTransaction()
        try {
            db.delete("cached_posts", null, null)
            posts.forEach { p ->
                db.insert("cached_posts", null, ContentValues().apply {
                    put("id", p.id)
                    put("author_id", p.authorId)
                    put("author_username", p.authorUsername)
                    put("author_display_name", p.authorDisplayName)
                    put("author_avatar_color", p.authorAvatarColor)
                    put("author_is_vip", if (p.authorIsVip) 1 else 0)
                    put("author_platforms_json", JSONArray(p.authorPlatforms).toString())
                    put("game_id", p.gameId)
                    put("game_name", p.gameName)
                    put("country_code", p.countryCode)
                    put("country_name", p.countryName)
                    put("region_state", p.regionState)
                    put("content", p.content)
                    put("media_url", p.mediaUrl)
                    put("media_type", p.mediaType)
                    put("is_trending", if (p.isTrending) 1 else 0)
                    put("likes_count", p.likesCount)
                    put("comments_count", p.commentsCount)
                    put("liked_by_me", if (p.likedByMe) 1 else 0)
                    put("created_at", p.createdAt)
                })
            }
            db.setTransactionSuccessful()
        } finally {
            db.endTransaction()
        }
    }

    fun readCachedPosts(): List<CommunityPost> {
        val list = mutableListOf<CommunityPost>()
        readableDatabase.rawQuery(
            "SELECT id, author_id, author_username, author_display_name, author_avatar_color, author_is_vip, author_platforms_json, game_id, game_name, country_code, country_name, region_state, content, media_url, media_type, is_trending, likes_count, comments_count, liked_by_me, created_at FROM cached_posts ORDER BY created_at DESC",
            null
        ).use { c ->
            while (c.moveToNext()) {
                list.add(
                    CommunityPost(
                        id = c.getString(0),
                        authorId = c.getString(1),
                        authorUsername = c.getString(2),
                        authorDisplayName = c.getString(3),
                        authorAvatarColor = c.getString(4),
                        authorIsVip = c.getInt(5) == 1,
                        authorPlatforms = jsonArrayToList(c.getString(6)),
                        gameId = c.getString(7),
                        gameName = c.getString(8),
                        countryCode = c.getString(9),
                        countryName = c.getString(10),
                        regionState = c.getString(11),
                        content = c.getString(12),
                        mediaUrl = c.getString(13),
                        mediaType = c.getString(14),
                        isTrending = c.getInt(15) == 1,
                        likesCount = c.getInt(16),
                        commentsCount = c.getInt(17),
                        likedByMe = c.getInt(18) == 1,
                        createdAt = c.getString(19)
                    )
                )
            }
        }
        return list
    }

    private fun jsonArrayToList(raw: String): List<String> {
        val arr = try {
            JSONArray(raw)
        } catch (_: Exception) {
            JSONArray()
        }
        return List(arr.length()) { i -> arr.optString(i) }
    }

    companion object {
        val DEFAULT_COUNTRIES = listOf(
            CountryOption("DZ", "الجزائر", "Algeria", "🇩🇿", listOf("TN", "MA", "LY", "EG"), listOf("الجزائر العاصمة", "وهران", "قسنطينة", "عنابة")),
            CountryOption("MA", "المغرب", "Morocco", "🇲🇦", listOf("DZ", "TN", "ES"), listOf("الدار البيضاء", "الرباط", "طنجة", "مراكش")),
            CountryOption("TN", "تونس", "Tunisia", "🇹🇳", listOf("DZ", "MA", "LY"), listOf("تونس العاصمة", "صفاقس", "سوسة")),
            CountryOption("EG", "مصر", "Egypt", "🇪🇬", listOf("LY", "SA", "DZ"), listOf("القاهرة", "الإسكندرية", "الجيزة")),
            CountryOption("SA", "السعودية", "Saudi Arabia", "🇸🇦", listOf("EG", "AE", "KW"), listOf("الرياض", "جدة", "الدمام")),
            CountryOption("AE", "الإمارات", "UAE", "🇦🇪", listOf("SA", "OM", "QA"), listOf("دبي", "أبوظبي", "الشارقة")),
            CountryOption("FR", "فرنسا", "France", "🇫🇷", listOf("ES", "DE"), listOf("Paris", "Lyon", "Marseille")),
            CountryOption("US", "الولايات المتحدة", "United States", "🇺🇸", listOf("BR", "ES"), listOf("Florida", "California", "New York"))
        )
    }
}
