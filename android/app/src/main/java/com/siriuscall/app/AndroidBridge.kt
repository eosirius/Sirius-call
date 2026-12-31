package com.siriuscall.app

import android.webkit.JavascriptInterface

/**
 * O que o site enxerga como `window.SiriusAndroid` (veja client/src/lib/android.ts). Só texto passa por aqui.
 * O WebView só abre o endereço do seu servidor (MainActivity trava a navegação), então só o seu site chega a esta ponte.
 */
class AndroidBridge(private val activity: MainActivity) {
    @JavascriptInterface
    fun appVersion(): String = BuildConfig.VERSION_NAME

    @JavascriptInterface
    fun screenShareState(): String = ScreenShareController.state.wire

    @JavascriptInterface
    fun startScreenShare(url: String, token: String) {
        activity.runOnUiThread { activity.requestScreenShare(url, token) }
    }

    @JavascriptInterface
    fun stopScreenShare() {
        if (ScreenShareController.state != ScreenShareController.State.IDLE) ScreenShareController.requestStop()
    }

    /** Este app foi gerado com o Firebase (aviso com o app fechado disponível)? */
    @JavascriptInterface
    fun pushSupported(): Boolean = PushController.supported(activity)

    /** Pede a permissão de avisos do Android e o token do aparelho; a resposta chega pelo evento `sirius-android-push-token`. */
    @JavascriptInterface
    fun requestPushToken() {
        activity.runOnUiThread { activity.requestPushToken() }
    }

    /** Desliga o aviso neste aparelho (apaga o token no Firebase). */
    @JavascriptInterface
    fun deletePushToken() {
        PushController.deleteToken(activity)
    }

    /** O Android deixa este app mostrar avisos agora? */
    @JavascriptInterface
    fun notificationsAllowed(): Boolean = androidx.core.app.NotificationManagerCompat.from(activity).areNotificationsEnabled()
}
