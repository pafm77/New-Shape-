package com.example

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.FirebaseAuthUserCollisionException
import kotlinx.coroutines.launch
import kotlinx.coroutines.tasks.await

/** Fixed synthetic identities; never request a real Google account or user credentials. */
@Composable
fun SandboxSignInScreen() {
    val scope = rememberCoroutineScope()
    var busy by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf("") }
    Column(
        modifier = Modifier.fillMaxSize().padding(24.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.Center
    ) {
        Text("NEW SHAPE — TESTE LOCAL", style = MaterialTheme.typography.titleLarge)
        Text("Apenas dados fictícios. Emuladores locais obrigatórios.")
        Spacer(Modifier.height(16.dp))
        for (index in listOf("a", "b")) {
            Button(enabled = !busy, onClick = {
                busy = true
                error = ""
                scope.launch {
                    try {
                        val email = "test-pt-$index@example.invalid"
                        val password = "SandboxOnly-123456!"
                        val auth = FirebaseAuth.getInstance()
                        try {
                            auth.createUserWithEmailAndPassword(email, password).await()
                        } catch (_: FirebaseAuthUserCollisionException) {
                            auth.signInWithEmailAndPassword(email, password).await()
                        }
                    } catch (_: Exception) {
                        error = "Não foi possível iniciar sessão no emulador local."
                    } finally {
                        busy = false
                    }
                }
            }) { Text("Entrar como PT fictício ${index.uppercase()}") }
        }
        if (error.isNotEmpty()) Text(error, color = MaterialTheme.colorScheme.error)
    }
}
