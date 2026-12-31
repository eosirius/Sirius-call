import java.net.URI
import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Aviso com o app fechado (FCM): só liga se app/google-services.json existir (arquivo do SEU projeto Firebase, fora do git).
// Sem ele o app compila e funciona igual; só não recebe aviso com o app fechado.
if (file("google-services.json").exists()) {
    apply(plugin = "com.google.gms.google-services")
}

// Chave de assinatura própria (para o .aab da Play Store): android/keystore.properties, fora do git. Sem ele, assina com a chave de teste.
val keystoreProps = Properties().apply {
    val f = rootProject.file("keystore.properties")
    if (f.exists()) f.inputStream().use { load(it) }
}
val hasReleaseKey = keystoreProps.getProperty("storeFile") != null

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

    signingConfigs {
        if (hasReleaseKey) {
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
            isMinifyEnabled = false
            // Com keystore.properties: chave própria (Play Store). Sem ele: a chave de teste do seu computador, que basta para instalar nos celulares dos amigos.
            signingConfig = signingConfigs.getByName(if (hasReleaseKey) "release" else "debug")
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
    // Aviso com o app fechado (FCM). Sem google-services.json o código detecta que o Firebase não está configurado e não faz nada.
    implementation(platform("com.google.firebase:firebase-bom:33.7.0"))
    implementation("com.google.firebase:firebase-messaging")
}
