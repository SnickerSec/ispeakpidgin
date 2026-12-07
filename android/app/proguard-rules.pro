# ChokePidgin ProGuard rules
-keepattributes *Annotation*, InnerClasses
-dontnote kotlinx.serialization.AnnotationsKt
-keepclassmembers class kotlinx.serialization.json.** {
    *** Companion;
}
-keepclasseswithmembers class kotlinx.serialization.json.** {
    kotlinx.serialization.KSerializer serializer(...);
}
-keep,includedescriptorclasses class com.chokepidgin.app.data.model.**$$serializer { *; }
-keepclassmembers class com.chokepidgin.app.data.model.** {
    *** Companion;
}
-keepclasseswithmembers class com.chokepidgin.app.data.model.** {
    kotlinx.serialization.KSerializer serializer(...);
}
