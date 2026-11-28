package com.faceintel.ficg.i18n

data class LanguageMeta(
    val code: String,
    val labelInAr: String,
    val labelInEn: String,
    val nativeName: String,
    val isRtl: Boolean
)

val SUPPORTED_LANGUAGES = listOf(
    LanguageMeta("ar", "العربية", "Arabic", "العربية", true),
    LanguageMeta("en", "الإنجليزية", "English", "English", false),
    LanguageMeta("fr", "الفرنسية", "French", "Français", false),
    LanguageMeta("es", "الإسبانية", "Spanish", "Español", false),
    LanguageMeta("de", "الألمانية", "German", "Deutsch", false),
    LanguageMeta("pt", "البرتغالية", "Portuguese", "Português", false),
    LanguageMeta("tr", "التركية", "Turkish", "Türkçe", false),
    LanguageMeta("ja", "اليابانية", "Japanese", "日本語", false),
    LanguageMeta("zh", "الصينية", "Chinese", "中文", false)
)

fun getLanguageLabel(meta: LanguageMeta, uiLang: String): String {
    return when (uiLang) {
        "ar" -> meta.labelInAr
        "ja", "zh" -> meta.nativeName
        else -> if (meta.code == "ja" || meta.code == "zh") meta.labelInEn else meta.nativeName
    }
}

fun isRtlLanguage(lang: String): Boolean = lang == "ar"

data class FicgStrings(
    val navHome: String,
    val navReels: String,
    val navGames: String,
    val navChat: String,
    val navProfile: String,
    val heroTitle: String,
    val heroSubtitle: String,
    val scopeCountry: String,
    val scopeNeighbors: String,
    val scopeWorld: String,
    val popularGames: String,
    val allGames: String,
    val gta6Only: String,
    val postPlaceholder: String,
    val guestPrompt: String,
    val publishPost: String,
    val addPhoto: String,
    val uploadVideo: String,
    val translate: String,
    val showOriginal: String,
    val like: String,
    val comment: String,
    val share: String,
    val follow: String,
    val addFriend: String,
    val report: String,
    val block: String,
    val newsTab: String,
    val codesTab: String,
    val searchOffline: String,
    val savedOffline: String,
    val syncNow: String,
    val offlineBanner: String,
    val onlineReady: String,
    val copy: String,
    val copied: String,
    val loginTitle: String,
    val registerTitle: String,
    val logout: String,
    val saveProfile: String,
    val identifierLabel: String,
    val passwordLabel: String,
    val usernameLabel: String,
    val displayNameLabel: String,
    val emailLabel: String,
    val countryLabel: String,
    val regionLabel: String,
    val noRegion: String,
    val languageLabel: String,
    val platformsLabel: String,
    val minorLabel: String,
    val bioLabel: String,
    val dmLabel: String,
    val friendsOnly: String,
    val everyone: String,
    val darkMode: String,
    val lightMode: String,
    val friendsList: String,
    val friendRequests: String,
    val accept: String,
    val decline: String,
    val typeMessage: String,
    val send: String,
    val trending: String,
    val allVideos: String,
    val registerVerified: String,
    val errGeneric: String,
    val errUsernameInvalid: String,
    val errEmailInvalid: String,
    val errPasswordShort: String,
    val errAccountExists: String,
    val errInvalidLogin: String,
    val errMissingCredentials: String,
    val errServerSaveFailed: String,
    val errBackendNotDeployed: String,
    val errBackendAuthGate: String
)

private val AR = FicgStrings(
    navHome = "الرئيسية",
    navReels = "الفيديوهات",
    navGames = "الأخبار والأكواد",
    navChat = "الدردشة",
    navProfile = "الحساب",
    heroTitle = "Face Intel Community Gaming",
    heroSubtitle = "مجتمع اللاعبين العالمي · أخبار وأكواد دون إنترنت",
    scopeCountry = "بلدي",
    scopeNeighbors = "البلدان المجاورة",
    scopeWorld = "العالم",
    popularGames = "الألعاب الأكثر شعبية",
    allGames = "كل الألعاب",
    gta6Only = "قسم GTA 6",
    postPlaceholder = "شارك منشوراً مع مجتمع اللاعبين...",
    guestPrompt = "سجّل الدخول أو أنشئ حسابك للنشر والتفاعل",
    publishPost = "نشر",
    addPhoto = "صورة",
    uploadVideo = "رفع فيديو",
    translate = "ترجمة",
    showOriginal = "النص الأصلي",
    like = "إعجاب",
    comment = "تعليق",
    share = "مشاركة",
    follow = "متابعة",
    addFriend = "إضافة صديق",
    report = "إبلاغ",
    block = "حظر",
    newsTab = "أخبار الألعاب",
    codesTab = "أكواد الألعاب",
    searchOffline = "بحث في الأخبار والأكواد (دون إنترنت)...",
    savedOffline = "المحفوظة دون إنترنت",
    syncNow = "مزامنة الآن",
    offlineBanner = "وضع عدم الاتصال — التصفح من الذاكرة المحلية",
    onlineReady = "متصل · جاهز دون إنترنت",
    copy = "نسخ",
    copied = "تم",
    loginTitle = "تسجيل الدخول",
    registerTitle = "إنشاء حساب جديد",
    logout = "تسجيل الخروج",
    saveProfile = "حفظ التغييرات",
    identifierLabel = "البريد الإلكتروني أو اسم المستخدم",
    passwordLabel = "كلمة المرور (6 أحرف على الأقل)",
    usernameLabel = "اسم المستخدم (بالإنجليزية)",
    displayNameLabel = "الاسم الظاهر",
    emailLabel = "البريد الإلكتروني",
    countryLabel = "البلد",
    regionLabel = "الولاية / المنطقة (اختياري)",
    noRegion = "بدون تحديد",
    languageLabel = "لغة التطبيق المفضلة",
    platformsLabel = "منصات اللعب الخاصة بك",
    minorLabel = "حساب قاصر (منع رسائل الغرباء تلقائياً)",
    bioLabel = "نبذة عنك",
    dmLabel = "الرسائل الخاصة",
    friendsOnly = "الأصدقاء فقط",
    everyone = "الجميع",
    darkMode = "داكن",
    lightMode = "فاتح",
    friendsList = "قائمة الأصدقاء",
    friendRequests = "طلبات الصداقة",
    accept = "قبول",
    decline = "رفض",
    typeMessage = "اكتب رسالة خاصة...",
    send = "إرسال",
    trending = "الرائجة",
    allVideos = "الكل",
    registerVerified = "تم إنشاء الحساب وحفظه في قاعدة البيانات بنجاح.",
    errGeneric = "حدث خطأ غير متوقع، حاول مرة أخرى.",
    errUsernameInvalid = "اسم المستخدم يجب أن يكون 3-24 حرفاً إنجليزياً أو أرقاماً فقط.",
    errEmailInvalid = "يرجى إدخال بريد إلكتروني صحيح.",
    errPasswordShort = "كلمة المرور يجب أن تكون 6 أحرف على الأقل.",
    errAccountExists = "البريد الإلكتروني أو اسم المستخدم مسجل مسبقاً.",
    errInvalidLogin = "بيانات الدخول غير صحيحة.",
    errMissingCredentials = "يرجى إدخال البريد/اسم المستخدم وكلمة المرور.",
    errServerSaveFailed = "تعذر تأكيد حفظ الحساب في قاعدة البيانات.",
    errBackendNotDeployed = "الخادم غير منشور على هذا الرابط بعد (HTTP 404). يرجى نشر التطبيق من AI Studio أو إدخال رابط خادم يعمل في خانة المزامنة بالأسفل.",
    errBackendAuthGate = "رابط التطوير يتطلب تسجيل دخول المتصفح ولا يقبل طلبات التطبيق. استخدم رابطاً عاماً منشوراً."
)

private val EN = FicgStrings(
    navHome = "Home",
    navReels = "Reels",
    navGames = "News & Codes",
    navChat = "Chat",
    navProfile = "Account",
    heroTitle = "Face Intel Community Gaming",
    heroSubtitle = "Global Gaming Community · Offline News & Codes",
    scopeCountry = "My Country",
    scopeNeighbors = "Neighbors",
    scopeWorld = "World",
    popularGames = "Popular Games",
    allGames = "All Games",
    gta6Only = "GTA 6 Hub",
    postPlaceholder = "Share an update with gamers...",
    guestPrompt = "Sign in or register to post and interact",
    publishPost = "Publish",
    addPhoto = "Photo",
    uploadVideo = "Upload Video",
    translate = "Translate",
    showOriginal = "Original",
    like = "Like",
    comment = "Comment",
    share = "Share",
    follow = "Follow",
    addFriend = "Add Friend",
    report = "Report",
    block = "Block",
    newsTab = "Game News",
    codesTab = "Game Codes",
    searchOffline = "Search news & codes (offline)...",
    savedOffline = "Saved Offline",
    syncNow = "Sync Now",
    offlineBanner = "Offline Mode — Reading from local database",
    onlineReady = "Online · Offline Ready",
    copy = "Copy",
    copied = "Copied",
    loginTitle = "Sign In",
    registerTitle = "Create Account",
    logout = "Sign Out",
    saveProfile = "Save Profile",
    identifierLabel = "Email or Username",
    passwordLabel = "Password (min 6 chars)",
    usernameLabel = "Username (English letters/numbers)",
    displayNameLabel = "Display Name",
    emailLabel = "Email Address",
    countryLabel = "Country",
    regionLabel = "State / Region (Optional)",
    noRegion = "Not specified",
    languageLabel = "Preferred Language",
    platformsLabel = "Your Platforms",
    minorLabel = "Minor account (strict DM privacy)",
    bioLabel = "Bio",
    dmLabel = "Direct Messages",
    friendsOnly = "Friends only",
    everyone = "Everyone",
    darkMode = "Dark",
    lightMode = "Light",
    friendsList = "Friends",
    friendRequests = "Friend Requests",
    accept = "Accept",
    decline = "Decline",
    typeMessage = "Write a private message...",
    send = "Send",
    trending = "Trending",
    allVideos = "All",
    registerVerified = "Account created and verified in database.",
    errGeneric = "Unexpected error. Please try again.",
    errUsernameInvalid = "Username must be 3-24 English characters/numbers.",
    errEmailInvalid = "Please enter a valid email address.",
    errPasswordShort = "Password must be at least 6 characters.",
    errAccountExists = "Email or username already exists.",
    errInvalidLogin = "Invalid login credentials.",
    errMissingCredentials = "Please enter credentials and password.",
    errServerSaveFailed = "Could not verify account persistence.",
    errBackendNotDeployed = "Backend server is not deployed at this URL yet (HTTP 404). Deploy the app or enter a live public server URL in Server Sync below.",
    errBackendAuthGate = "This dev URL requires browser login cookies and cannot accept mobile API calls. Use a deployed public server URL."
)

fun getStrings(lang: String): FicgStrings {
    return when (lang) {
        "ar" -> AR
        "fr" -> EN.copy(
            navHome = "Accueil", navReels = "Vidéos", navGames = "Actus & Codes",
            navChat = "Messages", navProfile = "Compte", scopeCountry = "Mon Pays",
            scopeNeighbors = "Voisins", scopeWorld = "Monde", loginTitle = "Connexion",
            registerTitle = "Créer un compte", logout = "Déconnexion", syncNow = "Synchroniser",
            translate = "Traduire", countryLabel = "Pays", platformsLabel = "Plateformes"
        )
        "es" -> EN.copy(
            navHome = "Inicio", navReels = "Videos", navGames = "Noticias y Códigos",
            navChat = "Chat", navProfile = "Cuenta", scopeCountry = "Mi País",
            scopeNeighbors = "Vecinos", scopeWorld = "Mundo", loginTitle = "Iniciar sesión",
            registerTitle = "Crear cuenta", logout = "Cerrar sesión", translate = "Traducir"
        )
        "de" -> EN.copy(
            navHome = "Start", navReels = "Videos", navGames = "News & Codes",
            navChat = "Chat", navProfile = "Konto", scopeCountry = "Mein Land",
            scopeNeighbors = "Nachbarn", scopeWorld = "Welt", loginTitle = "Anmelden",
            registerTitle = "Konto erstellen", logout = "Abmelden", translate = "Übersetzen"
        )
        "pt" -> EN.copy(
            navHome = "Início", navReels = "Vídeos", navGames = "Notícias e Códigos",
            navChat = "Chat", navProfile = "Conta", scopeCountry = "Meu País",
            scopeNeighbors = "Vizinhos", scopeWorld = "Mundo", loginTitle = "Entrar",
            registerTitle = "Criar conta", logout = "Sair", translate = "Traduzir"
        )
        "tr" -> EN.copy(
            navHome = "Ana Sayfa", navReels = "Videolar", navGames = "Haberler ve Kodlar",
            navChat = "Sohbet", navProfile = "Hesap", scopeCountry = "Ülkem",
            scopeNeighbors = "Komşular", scopeWorld = "Dünya", loginTitle = "Giriş Yap",
            registerTitle = "Hesap Oluştur", logout = "Çıkış Yap", translate = "Çevir"
        )
        "ja" -> EN.copy(
            navHome = "ホーム", navReels = "動画", navGames = "ニュースとコード",
            navChat = "チャット", navProfile = "アカウント", scopeCountry = "自国",
            scopeNeighbors = "近隣諸国", scopeWorld = "世界", loginTitle = "ログイン",
            registerTitle = "アカウント作成", logout = "ログアウト", translate = "翻訳"
        )
        "zh" -> EN.copy(
            navHome = "首页", navReels = "短视频", navGames = "资讯与代码",
            navChat = "聊天", navProfile = "账号", scopeCountry = "我的国家",
            scopeNeighbors = "邻国", scopeWorld = "全球", loginTitle = "登录",
            registerTitle = "注册账号", logout = "退出登录", translate = "翻译"
        )
        else -> EN
    }
}

fun translateErrorCode(codeOrMessage: String, lang: String): String {
    val s = getStrings(lang)
    return when (codeOrMessage) {
        "ERR_USERNAME_INVALID" -> s.errUsernameInvalid
        "ERR_EMAIL_INVALID" -> s.errEmailInvalid
        "ERR_PASSWORD_SHORT" -> s.errPasswordShort
        "ERR_ACCOUNT_EXISTS" -> s.errAccountExists
        "ERR_INVALID_LOGIN" -> s.errInvalidLogin
        "ERR_MISSING_CREDENTIALS" -> s.errMissingCredentials
        "ERR_SERVER_SAVE_FAILED" -> s.errServerSaveFailed
        "ERR_BACKEND_NOT_DEPLOYED", "HTTP 404" -> s.errBackendNotDeployed
        "ERR_BACKEND_AUTH_GATE" -> s.errBackendAuthGate
        else -> if (codeOrMessage.isBlank()) s.errGeneric else codeOrMessage
    }
}
