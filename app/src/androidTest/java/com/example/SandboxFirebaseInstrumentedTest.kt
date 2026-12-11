package com.example

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.example.security.StudentPinHasher
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.Source
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SandboxFirebaseInstrumentedTest {
    @Test
    fun syntheticAuthFirestoreAndPinRoundTrip() = runBlocking {
        withTimeout(60_000L) {
            val context = InstrumentationRegistry.getInstrumentation().targetContext
            assertEquals("com.aistudio.newshape.kxmpzq.sandbox", context.packageName)
            assertTrue(context.applicationContext is SandboxApplication)
            assertEquals("demo-new-shape", FirebaseApp.getInstance().options.projectId)
            val auth = FirebaseAuth.getInstance()
            val db = FirebaseFirestore.getInstance()
            assertEquals("10.0.2.2:8085", db.firestoreSettings.host)
            val account = auth.createUserWithEmailAndPassword(
                "android-smoke@example.invalid", "SyntheticOnly-123456!"
            ).await()
            val uid = requireNotNull(account.user).uid
            try {
                val pin = "0123"
                val hash = StudentPinHasher.hashPin(pin)
                assertTrue(StudentPinHasher.verifyPin(pin, hash))
                assertFalse(StudentPinHasher.verifyPin("1234", hash))
                val ref = db.collection("users").document(uid)
                    .collection("clients").document("synthetic-client")
                ref.set(mapOf(
                    "userId" to uid, "name" to "Aluno Fictício", "phone" to "000000001",
                    "notes" to "", "active" to true, "newClient" to false,
                    "loginPinHash" to hash, "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )).await()
                val saved = ref.get(Source.SERVER).await()
                assertTrue(saved.exists())
                assertEquals("000000001", saved.getString("phone"))
                assertEquals(hash, saved.getString("loginPinHash"))
            } finally {
                auth.signOut()
            }
        }
        Unit
    }
}
