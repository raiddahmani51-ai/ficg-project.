# تجهيز وبناء ملف AAB للنشر على Google Play — فايس إنتل 6

هذا المجلد يحتوي على مشروع Android أصلي بالكامل مبني باستخدام **Kotlin** و**Jetpack Compose** و**Material 3** مع دعم كامل للغة العربية واتجاه RTL.

## المتطلبات
- Android Studio Ladybug أو أحدث
- JDK 17
- Android SDK Platform 35 (Android 15)

## خطوات إنشاء ملف التوقيع (Keystore) وإصدار AAB

1. افتح مجلد `android` داخل **Android Studio** وانتظر مزامنة Gradle.
2. أنشئ مفتاح توقيع الرفع (Upload Keystore) عبر سطر الأوامر داخل مجلد `android`:
   ```bash
   keytool -genkey -v -keystore app/upload-keystore.jks -keyalg RSA -keysize 2048 -validity 10000 -alias upload
   ```
3. انسخ الملف `keystore.properties.example` إلى `keystore.properties` داخل مجلد `android` وأدخل كلمة المرور واسم المفتاح (`alias`) الذي اخترته.
4. قم ببناء حزمة التطبيق بصيغة **AAB** الجاهزة لمتجر Google Play:
   - عبر Android Studio: `Build > Generate Signed Bundle / APK > Android App Bundle`
   - أو عبر سطر الأوامر:
     ```bash
     ./gradlew bundleRelease
     ```
5. ستجد ملف الـ AAB الجاهز للرفع في المسار:
   `android/app/build/outputs/bundle/release/app-release.aab`
