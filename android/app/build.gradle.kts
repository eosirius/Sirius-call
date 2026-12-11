import java.net.URI

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// O endereço do site vem de gradle.properties (siriusServerUrl).
val serverUrl: String = (project.findProperty("siriusServerUrl") as String?)?.trim()?.trimEnd('/') ?: "https://sirius-call.onrender.com"
val serverHost: String = URI(serverUrl).host ?: "sirius-call.onrender.com"

android {
    namespace = "com.siriuscall.app"
    compileSdk = 35

    defaultConfig {
        applicationId = "com.siriuscall.app"
        minSdk = 24
        // 34 (e não 35): o Android 15 obrigaria o app a desenhar por baixo das barras do sistema.
        targetSdk = 34
        versionCode = 1
        versionName = "1.0.0"

        buildConfigField("String", "SERVER_URL", "\"$serverUrl\"")
        buildConfigField("String", "SERVER_HOST", "\"$serverHost\"")
        manifestPlaceholders["siriusHost"] = serverHost

        // Só os processadores de celular (corta o tamanho do app pela metade).
        ndk {
            abiFilters += listOf("arm64-v8a", "armeabi-v7a")
        }
    }

    buildFeatures {
        buildConfig = true
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            // Sem chave própria: assina com a chave de teste do seu computador, o que basta para instalar nos celulares dos amigos.
            signingConfig = signingConfigs.getByName("debug")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.activity:activity-ktx:1.9.3")
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.8.1")
    // Transmissão da tela (WebRTC) para a mesma sala do LiveKit que o site usa.
    implementation("io.livekit:livekit-android:2.9.0")
}
