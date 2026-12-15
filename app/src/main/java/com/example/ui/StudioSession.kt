package com.example.ui

import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.viewModelScope
import com.example.data.FirestoreStudioRepository
import com.example.data.model.ClientRecord
import com.example.data.model.PtAccountRecord
import com.example.data.model.isSuperAdminEmail
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseUser
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Job
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

internal fun hasStudioAccess(uid: String, admin: Boolean, account: PtAccountRecord?): Boolean =
    uid.isNotBlank() && (admin ||
        (account?.id == uid && account.uid == uid && account.status == "APPROVED"))

internal data class StudioAccess(
    val user: FirebaseUser?,
    val ready: Boolean = false,
    val account: PtAccountRecord? = null,
    val failed: Boolean = false
) {
    val approved: Boolean get() = ready && !failed && user != null &&
        hasStudioAccess(user.uid, isSuperAdminEmail(user.email), account)
}

// One owner per activity. Only the authenticated account listener survives
// while awaiting approval. Each approved session gets a fresh child store.
internal class StudioSession(
    private val auth: FirebaseAuth,
    private val repository: FirestoreStudioRepository
) : ViewModel(), ViewModelStoreOwner {
    override val viewModelStore = ViewModelStore()
    private val current = MutableStateFlow(StudioAccess(auth.currentUser))
    val access = current.asStateFlow()
    private var observer: Job? = null

    private val listener = FirebaseAuth.AuthStateListener { firebase ->
        observer?.cancel()
        viewModelStore.clear()
        val user = firebase.currentUser
        current.value = StudioAccess(user)
        if (user != null) observer = viewModelScope.launch {
            try {
                repository.ensurePtAccount(user.uid, user.email.orEmpty(), user.displayName.orEmpty()).getOrThrow()
                repository.observeOwnPtAccount(user.uid).collect { account ->
                    if (auth.currentUser?.uid != user.uid) return@collect
                    val next = StudioAccess(user, ready = true, account = account)
                    if (!next.approved) viewModelStore.clear()
                    current.value = next
                }
            } catch (e: CancellationException) {
                throw e
            } catch (_: Exception) {
                if (auth.currentUser?.uid == user.uid) {
                    viewModelStore.clear()
                    current.value = StudioAccess(user, ready = true, failed = true)
                }
            }
        }
    }

    init { auth.addAuthStateListener(listener) }

    override fun onCleared() {
        auth.removeAuthStateListener(listener)
        observer?.cancel()
        viewModelStore.clear()
    }
}

// In-memory confirmation scoped to this studio's ViewModel. Do not persist it
// or include the verified value in logs, saved state or generated toString().
internal class StudentSelection(val id: String, private val verifiedHash: String) {
    fun resolve(clients: List<ClientRecord>): ClientRecord? =
        clients.find { id.isNotBlank() && it.id == id && it.active && it.loginPinHash == verifiedHash }
}
