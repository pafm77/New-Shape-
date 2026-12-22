package com.example.ui

/** Main-thread scheduling state owned by a single ViewModel and module. */
internal class SecondaryRefreshGate {
    private var loaded = false
    private var running = false
    private var pending = false

    val isLoaded: Boolean
        get() = loaded

    val isRunning: Boolean
        get() = running

    val hasStartedOrLoaded: Boolean
        get() = loaded || running

    fun start(force: Boolean = false): Boolean {
        if (running) {
            if (force) pending = true
            return false
        }
        if (loaded && !force) return false
        running = true
        return true
    }

    /** Returns true when writes arrived during the finished request. */
    fun finish(success: Boolean): Boolean {
        if (!running) return false
        running = false
        loaded = success
        val refresh = pending
        pending = false
        return refresh
    }
}
