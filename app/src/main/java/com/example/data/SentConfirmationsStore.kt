package com.example.data

import android.content.Context
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Lightweight device-local tracker (zero Firestore reads/writes) of which
 * confirmation messages have already been sent per (studioUid, weekKey, clientId)
 * for a given set of confirmed session IDs.
 *
 * When a student's confirmed sessions change (new booking or swapped slot),
 * the fingerprint changes automatically so they reappear ready to notify.
 */
object SentConfirmationsStore {
    private const val PREFS_NAME = "newshape_sent_confirm_v1"
    private const val MAX_ENTRIES = 400

    private val _version = MutableStateFlow(0)
    val version: StateFlow<Int> = _version.asStateFlow()

    fun buildSessionsFingerprint(sessionIds: Collection<String>): String =
        sessionIds.asSequence()
            .filter { it.isNotBlank() }
            .distinct()
            .sorted()
            .joinToString(",")

    private fun prefKey(uid: String, weekKey: String, clientId: String): String =
        "${uid.ifBlank { "default" }}|$weekKey|$clientId"

    fun isConfirmationSent(
        context: Context,
        uid: String,
        weekKey: String,
        clientId: String,
        sessionIds: Collection<String>
    ): Boolean {
        if (weekKey.isBlank() || clientId.isBlank() || sessionIds.isEmpty()) return false
        val fp = buildSessionsFingerprint(sessionIds)
        if (fp.isBlank()) return false
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        return prefs.getString(prefKey(uid, weekKey, clientId), null) == fp
    }

    fun markConfirmationSent(
        context: Context,
        uid: String,
        weekKey: String,
        clientId: String,
        sessionIds: Collection<String>
    ) {
        if (weekKey.isBlank() || clientId.isBlank() || sessionIds.isEmpty()) return
        val fp = buildSessionsFingerprint(sessionIds)
        if (fp.isBlank()) return
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val key = prefKey(uid, weekKey, clientId)
        if (prefs.getString(key, null) == fp) return
        val editor = prefs.edit().putString(key, fp)
        val allKeys = prefs.all.keys
        if (allKeys.size > MAX_ENTRIES) {
            allKeys.take(allKeys.size - MAX_ENTRIES).forEach { oldKey ->
                if (oldKey != key) editor.remove(oldKey)
            }
        }
        editor.apply()
        _version.value += 1
    }

    fun clearConfirmationSent(
        context: Context,
        uid: String,
        weekKey: String,
        clientId: String
    ) {
        if (weekKey.isBlank() || clientId.isBlank()) return
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val key = prefKey(uid, weekKey, clientId)
        if (!prefs.contains(key)) return
        prefs.edit().remove(key).apply()
        _version.value += 1
    }
}
