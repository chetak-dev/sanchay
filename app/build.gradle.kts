import java.util.Properties

plugins {
    alias(libs.plugins.android.application)
    alias(libs.plugins.kotlin.android)
    alias(libs.plugins.kotlin.compose)
    alias(libs.plugins.google.services)
}

// Load release signing config from a local, uncommitted keystore.properties.
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
val hasReleaseSigning = keystoreProps.getProperty("storeFile") != null

android {
    namespace = "com.orgexpense.app"
    compileSdk = 35

    defaultConfig {
        // Must match the Firebase-registered package + SHA-1.
        applicationId = "com.orgexpense.org_expense"
        minSdk = 24
        targetSdk = 35
        versionCode = 1
        versionName = "1.0.0"

        // App configuration (single Host + OAuth web client for Google sign-in).
        buildConfigField("String", "HOST_EMAIL", "\"chetakkumarpradhan@gmail.com\"")
        buildConfigField(
            "String",
            "WEB_CLIENT_ID",
            "\"691682980955-ubee7prheiub7vrnne8jh0uikc10rf72.apps.googleusercontent.com\""
        )
    }

    // "classic" keeps the installed package (native app); "next" installs side by side as "Sanchay" and
    // opens the live web app (https://sanchay.web.app) full screen.
    flavorDimensions += "edition"
    productFlavors {
        create("classic") { dimension = "edition" }
        create("next") {
            dimension = "edition"
            applicationIdSuffix = ".next"
            versionCode = 2
            versionName = "1.1.0"
            versionNameSuffix = "-next"
        }
    }

    // Per-ABI splits keep each release APK small, plus a universal APK that can
    // be shared directly with users regardless of their device's architecture.
    splits {
        abi {
            isEnable = true
            reset()
            include("armeabi-v7a", "arm64-v8a")
            isUniversalApk = true
        }
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = rootProject.file(keystoreProps.getProperty("storeFile"))
                storePassword = keystoreProps.getProperty("storePassword")
                keyAlias = keystoreProps.getProperty("keyAlias")
                keyPassword = keystoreProps.getProperty("keyPassword")
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = true
            isShrinkResources = true
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    buildFeatures {
        compose = true
        buildConfig = true
    }
    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation(libs.androidx.core.ktx)
    implementation(libs.androidx.lifecycle.runtime.ktx)
    implementation(libs.androidx.lifecycle.runtime.compose)
    implementation(libs.androidx.lifecycle.viewmodel.compose)
    implementation(libs.androidx.activity.compose)

    implementation(platform(libs.androidx.compose.bom))
    implementation(libs.androidx.ui)
    implementation(libs.androidx.ui.graphics)
    implementation(libs.androidx.ui.tooling.preview)
    implementation(libs.androidx.material3)
    implementation(libs.androidx.material.icons.extended)
    implementation(libs.androidx.navigation.compose)
    debugImplementation(libs.androidx.ui.tooling)

    implementation(libs.kotlinx.coroutines.play.services)

    implementation(platform(libs.firebase.bom))
    implementation(libs.firebase.auth)
    implementation(libs.firebase.firestore)

    implementation(libs.androidx.credentials)
    implementation(libs.androidx.credentials.play.services.auth)
    implementation(libs.googleid)

    implementation(libs.androidx.biometric)

    // "next" opens the live Sanchay web app full screen (Trusted Web Activity).
    "nextImplementation"(libs.androidbrowserhelper)
}
