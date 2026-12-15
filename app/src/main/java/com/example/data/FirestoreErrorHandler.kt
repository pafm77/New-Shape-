package com.example.data

import android.util.Log
import com.google.firebase.firestore.FirebaseFirestoreException

enum class OperationType(val value: String) {
    CREATE("create"),
    UPDATE("update"),
    DELETE("delete"),
    LIST("list"),
    GET("get"),
    WRITE("write"),
}

// Keep diagnostics on a fixed vocabulary. An exception message, path or
// authentication provider can contain personal or confidential information.
internal fun firestoreDiagnostic(exception: Throwable, operationType: OperationType): String {
    val code = generateSequence(exception) { it.cause }
        .take(12)
        .filterIsInstance<FirebaseFirestoreException>()
        .firstOrNull()?.code?.name ?: "UNKNOWN"
    return """{"operationType":"${operationType.value}","code":"$code"}"""
}

fun handleFirestoreError(
    exception: Throwable, operationType: OperationType, @Suppress("UNUSED_PARAMETER") path: String?
): String {
    val diagnostic = firestoreDiagnostic(exception, operationType)
    Log.e("FirestoreError", diagnostic)
    return diagnostic
}
