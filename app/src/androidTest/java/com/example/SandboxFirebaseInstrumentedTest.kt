package com.example

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.example.security.StudentPinHasher
import com.example.data.FirestoreStudioRepository
import com.example.data.OperationType
import com.example.data.handleFirestoreError
import com.example.data.model.BookingRecord
import com.example.data.model.TrainingSessionRecord
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Source
import kotlinx.coroutines.runBlocking
import kotlinx.coroutines.tasks.await
import kotlinx.coroutines.withTimeout
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class SandboxFirebaseInstrumentedTest {
    // The Firebase status table uses Android's SparseArray.
    @Test
    fun nestedErrorsKeepOnlyTheStandardCode() {
        val cause = FirebaseFirestoreException("synthetic-only", FirebaseFirestoreException.Code.PERMISSION_DENIED)
        assertEquals("""{"operationType":"get","code":"PERMISSION_DENIED"}""",
            handleFirestoreError(IllegalStateException("example", cause), OperationType.GET, "synthetic-only"))
    }

    @Test
    fun syntheticAuthFirestoreAndPinRoundTrip() = runBlocking {
        withTimeout(100_000L) {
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
                val repository = FirestoreStudioRepository(db, auth)
                val nextHash = StudentPinHasher.hashPin("0042")
                assertTrue(repository.updateClientPinHash(uid, ref.id, nextHash, hash).isSuccess)
                assertTrue(repository.updateClientPinHash(uid, ref.id, "", hash).isFailure)
                val updated = ref.get(Source.SERVER).await()
                assertEquals(nextHash, updated.getString("loginPinHash"))
                assertEquals(saved.getString("phone"), updated.getString("phone"))

                val studio = db.collection("users").document(uid)
                val session = studio.collection("sessions").document("local-session")
                val common = mapOf(
                    "userId" to uid, "weekKey" to "2026-W50",
                    "createdAt" to FieldValue.serverTimestamp(), "updatedAt" to FieldValue.serverTimestamp()
                )
                session.set(common + mapOf(
                    "dayOfWeek" to 1, "dateLabel" to "Segunda", "timeLabel" to "12:00",
                    "durationMinutes" to 60, "capacity" to 6, "note" to "",
                    "startMillis" to System.currentTimeMillis(), "bookedCount" to 2
                )).await()
                for (status in listOf("CONFIRMED", "PENDING")) {
                    studio.collection("bookings").document("local-$status").set(common + mapOf(
                        "sessionId" to session.id, "clientId" to ref.id,
                        "status" to status, "requestedAtMillis" to 1L
                    )).await()
                }
                suspend fun checkCount(observed: Int, expected: Long) {
                    repository.syncSessionBookedCounts(uid, mapOf(session.id to observed)).getOrThrow()
                    assertEquals(expected, session.get(Source.SERVER).await().getLong("bookedCount") ?: -1L)
                }
                checkCount(3, 2L)
                checkCount(2, 1L)
                checkCount(1, 1L)
                val pending = BookingRecord(id = "local-PENDING", userId = uid, weekKey = "2026-W50",
                    sessionId = session.id, clientId = ref.id, status = "PENDING", requestedAtMillis = 1L)
                val confirmed = pending.copy(status = "CONFIRMED")
                val first = confirmed.copy(id = "local-CONFIRMED")
                suspend fun assertBooking(count: Long, status: String?) {
                    val live = studio.collection("bookings").document(pending.id).get(Source.SERVER).await()
                    assertEquals(status, live.getString("status"))
                    assertEquals(count, session.get(Source.SERVER).await().getLong("bookedCount") ?: -1L)
                }
                awaitAll(
                    async { repository.confirmClientBookings(listOf(pending, pending)).getOrThrow() },
                    async { repository.confirmClientBookings(listOf(pending)).getOrThrow() }
                )
                assertBooking(2L,"CONFIRMED")
                awaitAll(
                    async { repository.restoreBookings(listOf(pending)).getOrThrow() },
                    async { repository.restoreBookings(listOf(pending)).getOrThrow() }
                )
                assertBooking(1L,"PENDING")
                assertTrue(repository.confirmClientBookings(listOf(pending, first.copy(sessionId = "old-session"))).isFailure)
                assertBooking(1L,"PENDING")
                repository.confirmClientBookings(listOf(pending)).getOrThrow()
                awaitAll(
                    async { repository.removeBooking(first.id,first).getOrThrow() },
                    async { repository.removeBooking(confirmed.id,confirmed).getOrThrow() }
                )
                repository.removeBooking(first.id,first).getOrThrow()
                assertBooking(0L,null)
                val week = "2026-W50"
                val days = mapOf(session.id to 1)
                val slots = mapOf(session.id to TrainingSessionRecord(id = session.id, weekKey = week, dayOfWeek = 1))
                suspend fun readWeek() = studio.collection("bookings")
                    .whereEqualTo("clientId", ref.id).whereEqualTo("weekKey", week)
                    .get(Source.SERVER).await().toObjects(BookingRecord::class.java)
                suspend fun submit(ids: Set<String>, prior: List<BookingRecord>) =
                    repository.submitStudentBookings(week,ref.id,ids,prior,days,slots)
                submit(setOf(session.id),emptyList()).getOrThrow()
                val request = readWeek().single()
                assertEquals("PENDING",request.status)
                assertTrue(submit(setOf(session.id),emptyList()).isFailure)
                repository.confirmClientBookings(listOf(request)).getOrThrow()
                assertTrue(submit(emptySet(),listOf(request)).isFailure)
                assertEquals(1L,session.get(Source.SERVER).await().getLong("bookedCount") ?: -1L)
                submit(emptySet(),readWeek()).getOrThrow()
                val cancellation = readWeek().single()
                assertEquals("CANCELLED",cancellation.status)
                assertEquals(0L,session.get(Source.SERVER).await().getLong("bookedCount") ?: -1L)
                repository.confirmClientBookings(listOf(cancellation)).getOrThrow()
                repository.upsertWeekResponse(week,ref.id,"UNAVAILABLE",emptyList(),slots).getOrThrow()
                repository.upsertWeekResponse(week,ref.id,"UNAVAILABLE",emptyList(),slots).getOrThrow()
                submit(setOf(session.id),emptyList()).getOrThrow()
                assertEquals("PENDING",readWeek().single().status)
                val reply = studio.collection("week_responses").document("${week}_${ref.id}")
                assertFalse(reply.get(Source.SERVER).await().exists())
            } finally {
                auth.signOut()
            }
        }
        Unit
    }
}
