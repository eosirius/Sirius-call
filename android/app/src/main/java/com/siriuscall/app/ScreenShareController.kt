package com.siriuscall.app

import android.os.Handler
import android.os.Looper
import org.json.JSONObject
import java.util.concurrent.CopyOnWriteArraySet

/**
 * O estado da transmissão de tela, compartilhado entre a tela do app (MainActivity), a ponte com o site (AndroidBridge)
 * e o serviço que captura (ScreenShareService). O site recebe cada mudança como um evento na janela.
 */
object ScreenShareController {
    enum class State(val wire: String) {
        IDLE("idle"),
        STARTING("starting"),
        SHARING("sharing"),
    }

    fun interface Listener {
        /** `json` é o `detail` do evento que o site recebe: {"state": "...", "message": "..."}. */
        fun onScreenEvent(json: String)
    }

    @Volatile
    var state: State = State.IDLE
        private set

    /** Quem para a transmissão (o serviço registra enquanto está de pé). */
    @Volatile
    var stopHandler: (() -> Unit)? = null

    private val main = Handler(Looper.getMainLooper())
    private val listeners = CopyOnWriteArraySet<Listener>()

    fun addListener(listener: Listener) {
        listeners.add(listener)
    }

    fun removeListener(listener: Listener) {
        listeners.remove(listener)
    }

    fun update(newState: State) {
        state = newState
        emit(JSONObject().put("state", newState.wire))
    }

    /** A pessoa recusou a permissão de captura do Android. */
    fun denied() {
        state = State.IDLE
        emit(JSONObject().put("state", "denied"))
    }

    fun fail(message: String) {
        state = State.IDLE
        emit(JSONObject().put("state", "error").put("message", message))
    }

    fun requestStop() {
        main.post { stopHandler?.invoke() }
    }

    private fun emit(json: JSONObject) {
        val text = json.toString()
        main.post { listeners.forEach { it.onScreenEvent(text) } }
    }
}
