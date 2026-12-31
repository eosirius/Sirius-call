// Arquivo raiz: só declara as versões dos plugins. O app fica em app/build.gradle.kts.
plugins {
    id("com.android.application") version "8.7.3" apply false
    id("org.jetbrains.kotlin.android") version "2.0.21" apply false
    // Só é aplicado no app se existir app/google-services.json (aviso com o app fechado pelo FCM; veja README).
    id("com.google.gms.google-services") version "4.4.2" apply false
}
