plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

android {
    namespace = "ai.galaxycut.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "ai.galaxycut.app"
        minSdk = 24
        targetSdk = 34
        versionCode = 170
        versionName = "1.7.0"
        ndk {
            abiFilters += listOf("armeabi-v7a", "arm64-v8a")
        }
    }

    signingConfigs {
        create("release") {
            storeFile = file("keystore/galaxycut.keystore")
            storePassword = "galaxycut2026"
            keyAlias = "galaxycut"
            keyPassword = "galaxycut2026"
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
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
        viewBinding = true
        buildConfig = true
    }

    packaging {
        resources {
            excludes += "META-INF/*.version"
            excludes += "META-INF/version-control-info.textproto"
            excludes += "META-INF/com/android/build/gradle/app-metadata.properties"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.constraintlayout:constraintlayout:2.1.4")
    implementation("androidx.recyclerview:recyclerview:1.3.2")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.8.7")

    // Player de preview (ExoPlayer é estável; o export usa MediaCodec puro)
    implementation("androidx.media3:media3-exoplayer:1.5.1")
    implementation("androidx.media3:media3-common:1.5.1")

    // Tradução de legendas no aparelho (modelos baixados via Play Services)
    implementation("com.google.mlkit:translate:17.0.3")

    // v1.7.0 — recorte de fundo IA (segmentação selfie, modelo no aparelho)
    implementation("com.google.mlkit:segmentation-selfie:16.0.0-beta6")

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
}
