package com.siriuscall.app

import android.content.Context
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArraySet

/**
 * O aviso com o app fechado (FCM), compartilhado entre a tela (MainActivity), a ponte com o site (AndroidBridge) e o serviço
 * que recebe as mensagens (SiriusMessagingService). O site recebe o token como um evento na janela e o entrega ao servidor.
 * Sem `google-services.json` no build o Firebase não existe: `supported` é falso e nada aqui faz nada.
 */
object PushController {
    fun interface Listener {
        /** `json` é o `detail` do evento `sirius-android-push-token`: {"token": "..."} ou {"error": "..."}. */
        fun onPushEvent(json: String)
    }

    private val listeners = CopyOnWriteArraySet<Listener>()

    /** O app está na tela? Com ele aberto o site já mostra a mensagem; não duplicamos com um aviso do sistema. */
    @Volatile
    var foreground: Boolean = false

    fun addListener(listener: Listener) {
        listeners.add(listener)
    }

    fun removeListener(listener: Listener) {
        listeners.remove(listener)
    }

    fun supported(context: Context): Boolean =
        try {
            FirebaseApp.getApps(context).isNotEmpty()
        } catch (e: Exception) {
            false
        }

    /** Pede o token do aparelho ao Firebase e o entrega aos ouvintes (ou um erro). */
    fun fetchToken(context: Context, deniedMessage: String? = null) {
        if (deniedMessage != null) {
            emit(JSONObject().put("error", deniedMessage))
            return
        }
        if (!supported(context)) {
            emit(JSONObject().put("error", context.getString(R.string.push_unavailable)))
            return
        }
        try {
            FirebaseMessaging.getInstance().token.addOnCompleteListener { task ->
                val token = if (task.isSuccessful) task.result else null
                if (token.isNullOrEmpty()) {
                    emit(JSONObject().put("error", context.getString(R.string.push_unavailable)))
                } else {
                    emit(JSONObject().put("token", token))
                }
            }
        } catch (e: Exception) {
            emit(JSONObject().put("error", context.getString(R.string.push_unavailable)))
        }
    }

    /** Apaga o token deste aparelho no Firebase (ao desligar o aviso): o token antigo deixa de valer. */
    fun deleteToken(context: Context) {
        if (!supported(context)) return
        try {
            FirebaseMessaging.getInstance().deleteToken()
        } catch (e: Exception) {
            // sem Firebase pronto: nada a apagar
        }
    }

    /** Um token novo (o Firebase renova de vez em quando): o site registra de novo se o aviso estava ligado. */
    fun tokenRefreshed(token: String) {
        emit(JSONObject().put("token", token))
    }

    private fun emit(json: JSONObject) {
        val text = json.toString()
        for (listener in listeners) listener.onPushEvent(text)
    }
}
