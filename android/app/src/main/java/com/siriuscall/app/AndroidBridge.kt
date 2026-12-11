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
}
