# Keep Jetpack Compose & DataStore runtime classes intact
-keepattributes *Annotation*
-keepclassmembers class * {
    @androidx.compose.runtime.Composable <methods>;
}
-keep class androidx.datastore.** { *; }
-dontwarn androidx.datastore.**
