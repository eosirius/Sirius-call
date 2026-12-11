package com.siriuscall.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.view.WindowManager
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.OnBackPressedCallback
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat

/**
 * O app: um WebView com o seu site (toda a lógica continua no site e no servidor) mais a transmissão de tela, que o
 * navegador do Android não sabe fazer. O site conversa com este código por `window.SiriusAndroid` (AndroidBridge).
 */
class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView

    private var pendingShareUrl: String? = null
    private var pendingShareToken: String? = null
    private var pendingWebPermission: PermissionRequest? = null
    private var fileCallback: ValueCallback<Array<Uri>>? = null

    // Os "launchers" precisam ser criados antes de a tela iniciar: por isso ficam aqui, como propriedades.
    private val projectionLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val data = result.data
        val url = pendingShareUrl
        val token = pendingShareToken
        pendingShareUrl = null
        pendingShareToken = null
        if (result.resultCode == Activity.RESULT_OK && data != null && url != null && token != null) {
            try {
                ContextCompat.startForegroundService(this, ScreenShareService.startIntent(this, url, token, data))
            } catch (e: Exception) {
                ScreenShareController.fail(getString(R.string.share_error))
            }
        } else {
            ScreenShareController.denied()
        }
    }

    private val permissionLauncher = registerForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) {
        val request = pendingWebPermission ?: return@registerForActivityResult
        pendingWebPermission = null
        grantAllowed(request)
    }

    private val notificationLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) {
        // Sem a permissão de notificações a transmissão funciona igual; só o aviso fixo fica escondido.
    }

    private val fileChooserLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        fileCallback?.onReceiveValue(uris)
        fileCallback = null
    }

    private val screenListener = ScreenShareController.Listener { json ->
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('sirius-android-screen',{detail:$json}))", null)
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        webView = WebView(this)
        setContentView(webView)

        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        with(webView.settings) {
            javaScriptEnabled = true
            domStorageEnabled = true
            mediaPlaybackRequiresUserGesture = false
            allowFileAccess = false
            allowContentAccess = false
            mixedContentMode = WebSettings.MIXED_CONTENT_NEVER_ALLOW
            // O site reconhece o app por esta marca (e pela ponte), mas continua se comportando como Chrome no Android.
            userAgentString = userAgentString + " SiriusAndroid/" + BuildConfig.VERSION_NAME
        }
        webView.addJavascriptInterface(AndroidBridge(this), "SiriusAndroid")
        webView.webViewClient = object : WebViewClient() {
            // O app só mostra o seu site; qualquer outro link abre no navegador do celular.
            override fun shouldOverrideUrlLoading(view: WebView?, request: WebResourceRequest?): Boolean {
                val uri = request?.url ?: return false
                if (isOurSite(uri)) return false
                try {
                    startActivity(Intent(Intent.ACTION_VIEW, uri))
                } catch (e: ActivityNotFoundException) {
                    // sem navegador para abrir: ignora
                }
                return true
            }
        }
        webView.webChromeClient = object : WebChromeClient() {
            override fun onPermissionRequest(request: PermissionRequest?) {
                if (request == null) return
                runOnUiThread { handleWebPermission(request) }
            }

            override fun onShowFileChooser(
                webView: WebView?,
                filePathCallback: ValueCallback<Array<Uri>>?,
                fileChooserParams: FileChooserParams?,
            ): Boolean {
                if (filePathCallback == null || fileChooserParams == null) return false
                fileCallback?.onReceiveValue(null)
                fileCallback = filePathCallback
                return try {
                    fileChooserLauncher.launch(fileChooserParams.createIntent())
                    true
                } catch (e: ActivityNotFoundException) {
                    fileCallback = null
                    false
                }
            }
        }

        onBackPressedDispatcher.addCallback(
            this,
            object : OnBackPressedCallback(true) {
                override fun handleOnBackPressed() {
                    if (webView.canGoBack()) {
                        webView.goBack()
                    } else {
                        isEnabled = false
                        onBackPressedDispatcher.onBackPressed()
                    }
                }
            },
        )

        ScreenShareController.addListener(screenListener)

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) webView.loadUrl(startUrl(intent))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Um link do seu site (convite) aberto com o app já rodando.
        val uri = intent.data
        if (uri != null && isOurSite(uri)) webView.loadUrl(uri.toString())
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        ScreenShareController.removeListener(screenListener)
        // Sem onPause/pauseTimers de propósito: a chamada precisa continuar com o app em segundo plano.
        webView.destroy()
        super.onDestroy()
    }

    private fun startUrl(intent: Intent?): String {
        val uri = intent?.data
        return if (uri != null && isOurSite(uri)) uri.toString() else BuildConfig.SERVER_URL
    }

    private fun isOurSite(uri: Uri): Boolean = uri.scheme == "https" && uri.host == BuildConfig.SERVER_HOST

    // ---- Microfone e câmera da chamada (o site pede; o Android pergunta à pessoa) ----------------------------------

    private fun granted(permission: String): Boolean =
        ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

    private fun androidPermissionFor(resource: String): String? = when (resource) {
        PermissionRequest.RESOURCE_AUDIO_CAPTURE -> Manifest.permission.RECORD_AUDIO
        PermissionRequest.RESOURCE_VIDEO_CAPTURE -> Manifest.permission.CAMERA
        else -> null
    }

    private fun handleWebPermission(request: PermissionRequest) {
        if (request.origin.host != BuildConfig.SERVER_HOST) {
            request.deny()
            return
        }
        val missing = request.resources.mapNotNull { androidPermissionFor(it) }.filter { !granted(it) }.distinct()
        if (missing.isEmpty()) {
            grantAllowed(request)
            return
        }
        pendingWebPermission?.deny()
        pendingWebPermission = request
        permissionLauncher.launch(missing.toTypedArray())
    }

    private fun grantAllowed(request: PermissionRequest) {
        val allowed = request.resources.filter { resource ->
            val permission = androidPermissionFor(resource)
            permission != null && granted(permission)
        }
        if (allowed.isEmpty()) request.deny() else request.grant(allowed.toTypedArray())
    }

    // ---- Transmissão de tela ----------------------------------------------------------------------------------------

    /** Chamado pela ponte (já na thread da tela): pede a permissão de captura do Android e, se vier, liga o serviço. */
    fun requestScreenShare(url: String, token: String) {
        if (ScreenShareController.state != ScreenShareController.State.IDLE) return
        if (!url.startsWith("wss://") || token.isEmpty() || token.length > 8192) {
            ScreenShareController.fail(getString(R.string.share_invalid))
            return
        }
        pendingShareUrl = url
        pendingShareToken = token
        ScreenShareController.update(ScreenShareController.State.STARTING)

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !granted(Manifest.permission.POST_NOTIFICATIONS)) {
            notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
        }

        try {
            val manager = getSystemService(Context.MEDIA_PROJECTION_SERVICE) as MediaProjectionManager
            projectionLauncher.launch(manager.createScreenCaptureIntent())
        } catch (e: Exception) {
            pendingShareUrl = null
            pendingShareToken = null
            ScreenShareController.fail(getString(R.string.share_error))
        }
    }
}
