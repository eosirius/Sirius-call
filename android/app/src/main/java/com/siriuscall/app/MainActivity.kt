package com.siriuscall.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.media.projection.MediaProjectionManager
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.os.SystemClock
import android.animation.ObjectAnimator
import android.animation.PropertyValuesHolder
import android.animation.ValueAnimator
import android.view.View
import android.view.WindowManager
import android.view.animation.AccelerateDecelerateInterpolator
import android.webkit.PermissionRequest
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebSettings
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.TextView
import androidx.activity.OnBackPressedCallback
import androidx.activity.ComponentActivity
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import org.json.JSONObject

/**
 * O app: um WebView com o seu site (toda a lógica continua no site e no servidor) mais a transmissão de tela, que o
 * navegador do Android não sabe fazer. O site conversa com este código por `window.SiriusAndroid` (AndroidBridge).
 */
class MainActivity : ComponentActivity() {
    private lateinit var webView: WebView

    // Tela de carregamento (a estrela pulsando): cobre o site até ele abrir, toda vez que o app é aberto.
    private lateinit var splash: View
    private lateinit var splashStar: View
    private lateinit var splashStatus: TextView
    private lateinit var splashRetry: Button
    private var splashPulse: ObjectAnimator? = null
    private var splashDone = false
    private var splashStartedAt = 0L
    private var loadFailed = false
    private val splashHandler = Handler(Looper.getMainLooper())
    private val slowRunnable = Runnable { splashStatus.setText(R.string.splash_slow) }
    private val hideRunnable = Runnable {
        splash.animate().alpha(0f).setDuration(SPLASH_FADE_MS).withEndAction {
            splash.visibility = View.GONE
            splashPulse?.cancel()
        }.start()
    }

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

    // Pedido de aviso com o app fechado esperando a resposta da permissão de notificações.
    private var pendingPushRequest = false

    private val notificationLauncher = registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        // Sem a permissão de notificações a transmissão funciona igual; só o aviso fixo fica escondido.
        if (pendingPushRequest) {
            pendingPushRequest = false
            PushController.fetchToken(this, if (granted) null else getString(R.string.push_denied))
        }
    }

    private val fileChooserLauncher = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
        val uris = WebChromeClient.FileChooserParams.parseResult(result.resultCode, result.data)
        fileCallback?.onReceiveValue(uris)
        fileCallback = null
    }

    private val screenListener = ScreenShareController.Listener { json ->
        webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('sirius-android-screen',{detail:$json}))", null)
    }

    // O token do FCM (ou um erro) volta para o site, que o entrega ao servidor.
    private val pushListener = PushController.Listener { json ->
        runOnUiThread { webView.evaluateJavascript("window.dispatchEvent(new CustomEvent('sirius-android-push-token',{detail:$json}))", null) }
    }

    @SuppressLint("SetJavaScriptEnabled")
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)

        setContentView(R.layout.activity_main)
        webView = findViewById(R.id.webView)
        // Sem isto o WebView pisca branco antes de o site pintar o fundo.
        webView.setBackgroundColor(ContextCompat.getColor(this, R.color.sirius_background))
        splash = findViewById(R.id.splash)
        splashStar = findViewById(R.id.splashStar)
        splashStatus = findViewById(R.id.splashStatus)
        splashRetry = findViewById(R.id.splashRetry)
        splashRetry.setOnClickListener {
            startSplash()
            webView.loadUrl(startUrl(intent))
        }
        startSplash()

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
            override fun onPageStarted(view: WebView?, url: String?, favicon: Bitmap?) {
                loadFailed = false
            }

            // O site terminou de carregar (o React já desenhou a primeira tela por baixo): tira a tela de carregamento.
            override fun onPageFinished(view: WebView?, url: String?) {
                if (!loadFailed) hideSplash()
            }

            // Sem internet (ou servidor fora do ar): em vez da página de erro do Android, avisa e deixa tentar de novo.
            override fun onReceivedError(view: WebView?, request: WebResourceRequest?, error: WebResourceError?) {
                if (request?.isForMainFrame == true) showSplashError()
            }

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
        PushController.addListener(pushListener)
        SiriusMessagingService.ensureChannel(this)

        if (savedInstanceState == null || webView.restoreState(savedInstanceState) == null) webView.loadUrl(startUrl(intent))
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        // Tocar num aviso com o app já rodando: o site abre o canal (evento), sem recarregar.
        val channelId = channelIdOf(intent)
        if (channelId != null) {
            webView.evaluateJavascript(
                "window.dispatchEvent(new CustomEvent('sirius-android-open-channel',{detail:{channelId:${JSONObject.quote(channelId)}}}))",
                null,
            )
            return
        }
        // Um link do seu site (convite) aberto com o app já rodando.
        val uri = intent.data
        if (uri != null && isOurSite(uri)) webView.loadUrl(uri.toString())
    }

    override fun onStart() {
        super.onStart()
        PushController.foreground = true
    }

    override fun onStop() {
        PushController.foreground = false
        super.onStop()
    }

    override fun onSaveInstanceState(outState: Bundle) {
        super.onSaveInstanceState(outState)
        webView.saveState(outState)
    }

    override fun onDestroy() {
        splashHandler.removeCallbacksAndMessages(null)
        splashPulse?.cancel()
        ScreenShareController.removeListener(screenListener)
        PushController.removeListener(pushListener)
        // Sem onPause/pauseTimers de propósito: a chamada precisa continuar com o app em segundo plano.
        webView.destroy()
        super.onDestroy()
    }

    // ---- Tela de carregamento -----------------------------------------------------------------------------------------

    /** Mostra a estrela pulsando e começa a contar o tempo (ela fica pelo menos [SPLASH_MIN_MS], para não piscar). */
    private fun startSplash() {
        splashDone = false
        loadFailed = false
        splashStartedAt = SystemClock.elapsedRealtime()
        splashHandler.removeCallbacks(hideRunnable)
        splashHandler.removeCallbacks(slowRunnable)
        splash.animate().cancel()
        splash.alpha = 1f
        splash.visibility = View.VISIBLE
        splashStatus.setText(R.string.splash_loading)
        splashRetry.visibility = View.GONE

        val pulse = splashPulse ?: ObjectAnimator.ofPropertyValuesHolder(
            splashStar,
            PropertyValuesHolder.ofFloat(View.SCALE_X, 0.85f, 1.15f),
            PropertyValuesHolder.ofFloat(View.SCALE_Y, 0.85f, 1.15f),
            PropertyValuesHolder.ofFloat(View.ALPHA, 0.55f, 1f),
            PropertyValuesHolder.ofFloat(View.ROTATION, 0f, 12f),
        ).apply {
            duration = 1400
            repeatCount = ValueAnimator.INFINITE
            repeatMode = ValueAnimator.REVERSE
            interpolator = AccelerateDecelerateInterpolator()
        }
        splashPulse = pulse
        if (!pulse.isStarted) pulse.start()
        // O servidor gratuito dorme quando ninguém usa: a primeira abertura do dia pode demorar. Avisa em vez de parecer travado.
        splashHandler.postDelayed(slowRunnable, SPLASH_SLOW_MS)
    }

    private fun hideSplash() {
        if (splashDone) return
        splashDone = true
        splashHandler.removeCallbacks(slowRunnable)
        val wait = (SPLASH_MIN_MS - (SystemClock.elapsedRealtime() - splashStartedAt)).coerceAtLeast(0L)
        splashHandler.postDelayed(hideRunnable, wait)
    }

    private fun showSplashError() {
        loadFailed = true
        splashDone = false
        splashHandler.removeCallbacks(slowRunnable)
        splashHandler.removeCallbacks(hideRunnable)
        splash.animate().cancel()
        splash.alpha = 1f
        splash.visibility = View.VISIBLE
        splashPulse?.cancel()
        splashStar.alpha = 0.6f
        splashStar.scaleX = 1f
        splashStar.scaleY = 1f
        splashStar.rotation = 0f
        splashStatus.setText(R.string.splash_offline)
        splashRetry.visibility = View.VISIBLE
    }

    private fun startUrl(intent: Intent?): String {
        val uri = intent?.data
        if (uri != null && isOurSite(uri)) return uri.toString()
        // App fechado e a pessoa tocou num aviso: abre direto no canal (o site lê ?canal=).
        val channelId = channelIdOf(intent)
        return if (channelId != null) BuildConfig.SERVER_URL + "/?canal=" + Uri.encode(channelId) else BuildConfig.SERVER_URL
    }

    private fun channelIdOf(intent: Intent?): String? = intent?.getStringExtra(EXTRA_CHANNEL_ID)?.takeIf { isValidChannelId(it) }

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

    // ---- Aviso com o app fechado (FCM) ------------------------------------------------------------------------------

    /** Chamado pela ponte (já na thread da tela): garante a permissão de notificações do Android e pede o token ao Firebase. */
    fun requestPushToken() {
        if (!PushController.supported(this)) {
            PushController.fetchToken(this)
            return
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU && !granted(Manifest.permission.POST_NOTIFICATIONS)) {
            pendingPushRequest = true
            notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
            return
        }
        PushController.fetchToken(this)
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

    companion object {
        /** Extra da notificação: o canal que o toque abre. */
        const val EXTRA_CHANNEL_ID = "channelId"

        /** Os ids de canal do site só têm letras, números e `: _ . -`. Qualquer outra coisa (vinda de fora do app) é ignorada. */
        fun isValidChannelId(value: String): Boolean = value.length in 1..120 && value.all { it.isLetterOrDigit() || it == ':' || it == '_' || it == '.' || it == '-' }

        private const val SPLASH_MIN_MS = 1000L
        private const val SPLASH_FADE_MS = 250L
        private const val SPLASH_SLOW_MS = 8000L
    }
}
