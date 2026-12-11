pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
        // O LiveKit usa uma biblioteca de áudio publicada no JitPack.
        maven("https://jitpack.io")
    }
}

rootProject.name = "Sirius-call"
include(":app")
