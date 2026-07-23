# Keep Firestore model classes (reflected during (de)serialization).
-keep class com.orgexpense.app.data.model.** { *; }
-keepattributes Signature, *Annotation*, EnclosingMethod, InnerClasses

# Firebase Firestore
-keepclassmembers class ** {
    @com.google.firebase.firestore.PropertyName <methods>;
}

# Credential Manager / Google ID
-if class androidx.credentials.CredentialManager
-keep class androidx.credentials.playservices.** { *; }
