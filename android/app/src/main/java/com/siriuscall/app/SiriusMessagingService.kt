package com.siriuscall.app

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Build
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage

/**
 * Recebe os avisos do servidor (FCM, mensagem só de dados: { title, body, tag, channelId, threadId }) e mostra a notificação,
 * mesmo com o app fechado. Tocar nela abre o app no canal (MainActivity lê o extra `channelId`).
 */
class SiriusMessagingService : FirebaseMessagingService() {
    override fun onNewToken(token: String) {
        PushController.tokenRefreshed(token)
    }

    override fun onMessageReceived(message: RemoteMessage) {
        // Com o app na tela o site já mostrou a mensagem.
        if (PushController.foreground) return
        val data = message.data
        val title = data["title"]?.takeIf { it.isNotBlank() } ?: getString(R.string.app_name)
        val body = data["body"] ?: ""
        val channelId = data["channelId"]?.takeIf { MainActivity.isValidChannelId(it) }
        val tag = data["tag"]?.takeIf { it.isNotBlank() } ?: channelId ?: "sirius-call"

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU &&
            ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED
        ) return
        ensureChannel(this)

        val open = Intent(this, MainActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP
            if (channelId != null) putExtra(MainActivity.EXTRA_CHANNEL_ID, channelId)
        }
        val pending = PendingIntent.getActivity(
            this,
            tag.hashCode(),
            open,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(this, CHANNEL_ID)
            .setSmallIcon(R.drawable.ic_stat_message)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setAutoCancel(true)
            .setCategory(NotificationCompat.CATEGORY_MESSAGE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setContentIntent(pending)
            .build()
        try {
            // Mesma `tag` = mesma notificação (a conversa se atualiza em vez de empilhar uma por mensagem).
            NotificationManagerCompat.from(this).notify(tag, 1, notification)
        } catch (e: SecurityException) {
            // permissão retirada no meio do caminho: sem aviso
        }
    }

    companion object {
        const val CHANNEL_ID = "mensagens"

        fun ensureChannel(context: Context) {
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
            val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (manager.getNotificationChannel(CHANNEL_ID) != null) return
            val channel = NotificationChannel(CHANNEL_ID, context.getString(R.string.messages_channel_name), NotificationManager.IMPORTANCE_HIGH)
            channel.description = context.getString(R.string.messages_channel_description)
            manager.createNotificationChannel(channel)
        }
    }
}
