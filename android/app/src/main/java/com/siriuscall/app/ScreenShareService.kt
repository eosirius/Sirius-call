package com.siriuscall.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.core.content.IntentCompat
import io.livekit.android.AudioOptions
import io.livekit.android.LiveKit
import io.livekit.android.LiveKitOverrides
import io.livekit.android.audio.NoAudioHandler
import io.livekit.android.room.Room
import io.livekit.android.room.track.Track
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch

/**
 * Captura a tela (MediaProjection) e publica na mesma sala do LiveKit em que o site está, por uma conexão própria
 * (o servidor dá a ela um token só de transmissão; o site a esconde da lista de gente).
 *
 * É um serviço em primeiro plano porque o Android exige isso para capturar a tela e para o microfone da chamada
 * continuar funcionando quando você sai do app para mostrar outro (um jogo, por exemplo).
 */
class ScreenShareService : Service() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var job: Job? = null
    private var room: Room? = null

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        ScreenShareController.stopHandler = { if (job != null) job?.cancel() else stopSelf() }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            if (job != null) job?.cancel() else stopSelf()
            return START_NOT_STICKY
        }

        // Quem chama startForegroundService() precisa chamar startForeground() logo: por isso é a primeira coisa.
        startAsForeground()

        val url = intent?.getStringExtra(EXTRA_URL)
        val token = intent?.getStringExtra(EXTRA_TOKEN)
        val projection = intent?.let { IntentCompat.getParcelableExtra(it, EXTRA_PROJECTION, Intent::class.java) }
        if (url == null || token == null || projection == null) {
            ScreenShareController.fail(getString(R.string.share_invalid))
            stopSelf()
            return START_NOT_STICKY
        }
        if (job?.isActive == true) return START_NOT_STICKY // já transmitindo

        begin(url, token, projection)
        return START_NOT_STICKY
    }

    private fun begin(url: String, token: String, projection: Intent) {
        job = scope.launch {
            try {
                ScreenShareController.update(ScreenShareController.State.STARTING)
                val newRoom = LiveKit.create(
                    appContext = applicationContext,
                    // O som da chamada é do site (WebView): esta conexão só envia vídeo e não mexe no áudio do aparelho.
                    overrides = LiveKitOverrides(audioOptions = AudioOptions(audioHandler = NoAudioHandler())),
                )
                room = newRoom
                newRoom.connect(url, token)
                newRoom.localParticipant.setScreenShareEnabled(true, projection)
                ScreenShareController.update(ScreenShareController.State.SHARING)

                // Se o Android parar a captura (barra de status, "Parar" da notificação) ou a conexão cair, encerra.
                while (isActive) {
                    delay(2000)
                    val ended = newRoom.state == Room.State.DISCONNECTED ||
                        newRoom.localParticipant.getTrackPublication(Track.Source.SCREEN_SHARE) == null
                    if (ended) break
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                ScreenShareController.fail(e.message ?: getString(R.string.share_error))
            } finally {
                shutdown()
            }
        }
    }

    private fun releaseRoom() {
        val current = room
        room = null
        if (current != null) {
            try {
                current.disconnect()
            } catch (e: Exception) {
                // já desconectada
            }
            try {
                current.release()
            } catch (e: Exception) {
                // já liberada
            }
        }
    }

    private fun shutdown() {
        releaseRoom()
        ScreenShareController.update(ScreenShareController.State.IDLE)
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        ScreenShareController.stopHandler = null
        scope.cancel()
        releaseRoom()
        if (ScreenShareController.state != ScreenShareController.State.IDLE) {
            ScreenShareController.update(ScreenShareController.State.IDLE)
        }
        super.onDestroy()
    }

    private fun startAsForeground() {
        val manager = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            manager.createNotificationChannel(
                NotificationChannel(CHANNEL_ID, getString(R.string.share_channel_name), NotificationManager.IMPORTANCE_LOW),
            )
        }

        var types = 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            types = ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PROJECTION
            // Com o tipo "microfone" o Android deixa o microfone da chamada (no site) continuar com o app em segundo plano.
            val hasMic = ContextCompat.checkSelfPermission(this, android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R && hasMic) {
                types = types or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
            }
        }
        ServiceCompat.startForeground(this, NOTIFICATION_ID, buildNotification(), types)
    }

    private fun buildNotification(): Notification {
        val immutable = PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT
        val open = PendingIntent.getActivity(this, 0, Intent(this, MainActivity::class.java), immutable)
        val stop = PendingIntent.getService(
            this,
            1,
            Intent(this, ScreenShareService::class.java).setAction(ACTION_STOP),
            immutable,
        )
        return NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_share)
            .setContentTitle(getString(R.string.share_notification_title))
            .setContentText(getString(R.string.share_notification_text))
            .setContentIntent(open)
            .addAction(0, getString(R.string.share_notification_stop), stop)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
            .build()
    }

    companion object {
        private const val CHANNEL_ID = "sirius_screen_share"
        private const val NOTIFICATION_ID = 4601
        private const val ACTION_STOP = "com.siriuscall.app.STOP_SCREEN_SHARE"
        private const val EXTRA_URL = "url"
        private const val EXTRA_TOKEN = "token"
        private const val EXTRA_PROJECTION = "projection"

        fun startIntent(context: Context, url: String, token: String, projection: Intent): Intent =
            Intent(context, ScreenShareService::class.java)
                .putExtra(EXTRA_URL, url)
                .putExtra(EXTRA_TOKEN, token)
                .putExtra(EXTRA_PROJECTION, projection)
    }
}
