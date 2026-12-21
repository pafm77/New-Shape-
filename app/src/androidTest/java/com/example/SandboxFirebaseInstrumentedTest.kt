package com.example

import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.example.security.StudentPinHasher
import com.example.data.FirestoreStudioRepository
import com.example.data.OperationType
import com.example.data.handleFirestoreError
import com.example.data.model.BookingRecord
import com.example.data.model.TrainingSessionRecord
import com.example.data.model.WaitlistEntryRecord
import com.google.firebase.firestore.DocumentReference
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
                val notice = repository.createStudioAnnouncement("Teste", "Aviso fictício", 1).getOrThrow()
                suspend fun acknowledge() = repository.markAnnouncementRead(notice, ref.id, "Teste")
                awaitAll(async { acknowledge().getOrThrow() }, async { acknowledge().getOrThrow() })
                val receipts = studio.collection("announcement_reads")
                val firstReceipt = receipts.get(Source.SERVER).await().documents.single()
                assertEquals(ref.id,firstReceipt.getString("clientId"))
                assertEquals(notice,firstReceipt.getString("announcementId"))
                acknowledge().getOrThrow()
                assertEquals(firstReceipt.data, receipts.get(Source.SERVER).await().documents.single().data)
                repository.closeStudioAnnouncement(notice).getOrThrow()
                assertTrue(repository.markAnnouncementRead(notice,"another-client","Teste").isFailure)
                assertEquals(firstReceipt.data, receipts.get(Source.SERVER).await().documents.single().data)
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
                checkTrainerBookings(repository, studio, ref.id, session, common)
                checkManualBookingHistory(repository, FirestoreStudioRepository(db, auth), studio, ref.id, session, common)
                val old = studio.collection("bookings").document("old-cancelled")
                for (makeup in listOf(true, false)) {
                    val snapshot = pending.copy(id = old.id, status = "CANCELLED", makeup = makeup)
                    old.set(common + mapOf("sessionId" to session.id, "clientId" to ref.id,
                        "status" to "CANCELLED", "requestedAtMillis" to 1L, "makeup" to makeup)).await()
                    repository.confirmClientBookings(listOf(snapshot)).getOrThrow()
                    assertFalse(old.get(Source.SERVER).await().exists())
                    repository.restoreBookings(listOf(snapshot)).getOrThrow()
                    val recovered = old.get(Source.SERVER).await()
                    assertEquals(makeup, recovered.getBoolean("makeup"))
                    assertEquals("CANCELLED", recovered.getString("status"))
                    repository.confirmClientBookings(listOf(snapshot)).getOrThrow()
                }
                val week = "2026-W50"
                val days = mapOf(session.id to 1)
                val slots = mapOf(session.id to TrainingSessionRecord(id = session.id, weekKey = week, dayOfWeek = 1))
                suspend fun readWeek() = studio.collection("bookings")
                    .whereEqualTo("clientId", ref.id).whereEqualTo("weekKey", week)
                    .get(Source.SERVER).await().toObjects(BookingRecord::class.java)
                suspend fun submit(ids: Set<String>, prior: List<BookingRecord>) =
                    repository.submitStudentBookings(week,ref.id,ids,prior,days,slots)
                val reply = studio.collection("week_responses").document("${week}_${ref.id}")
                // A cached empty result must never authorize an offline write.
                assertTrue(readWeek().isEmpty())
                db.disableNetwork().await()
                try {
                    val error = submit(setOf(session.id),emptyList()).exceptionOrNull()
                    assertEquals(FirebaseFirestoreException.Code.UNAVAILABLE,
                        (error as? FirebaseFirestoreException)?.code)
                } finally {
                    db.enableNetwork().await()
                }
                db.waitForPendingWrites().await()
                assertTrue(readWeek().isEmpty())
                assertFalse(reply.get(Source.SERVER).await().exists())
                assertEquals(0L,session.get(Source.SERVER).await().getLong("bookedCount") ?: -1L)
                val fullSlot = studio.collection("sessions").document("full-slot")
                val fullData = requireNotNull(session.get(Source.SERVER).await().data) + common + ("bookedCount" to 6L)
                fullSlot.set(fullData).await()
                val priorSlot = TrainingSessionRecord(id = fullSlot.id, weekKey = week, dayOfWeek = 1, bookedCount = 5)
                assertTrue(repository.submitStudentBookings(week,ref.id,setOf(fullSlot.id),emptyList(),
                    mapOf(fullSlot.id to 1),mapOf(fullSlot.id to priorSlot)).isFailure)
                assertTrue(readWeek().isEmpty())
                assertEquals(6L,fullSlot.get(Source.SERVER).await().getLong("bookedCount") ?: -1L)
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
                assertEquals(request.id,cancellation.id)
                assertEquals(0L,session.get(Source.SERVER).await().getLong("bookedCount") ?: -1L)
                repository.confirmClientBookings(listOf(cancellation)).getOrThrow()
                repository.upsertWeekResponse(week,ref.id,"UNAVAILABLE",emptyList(),slots).getOrThrow()
                repository.upsertWeekResponse(week,ref.id,"UNAVAILABLE",emptyList(),slots).getOrThrow()
                assertTrue(submit(setOf(session.id),emptyList()).isFailure)
                assertTrue(readWeek().isEmpty())
                assertEquals("UNAVAILABLE", reply.get(Source.SERVER).await().getString("status"))
                repository.submitStudentBookings(week,ref.id,setOf(session.id),emptyList(),days,slots,
                    wasUnavailable = true).getOrThrow()
                assertEquals("PENDING",readWeek().single().status)
                assertFalse(reply.get(Source.SERVER).await().exists())
                val privateSlot = slots.getValue(session.id).copy(ptPrivatePersonal = true)
                session.update("ptPrivatePersonal", true, "updatedAt", FieldValue.serverTimestamp()).await()
                val protected = readWeek().single()
                repository.upsertWeekResponse(week,ref.id,"UNAVAILABLE",emptyList(),mapOf(session.id to privateSlot)).getOrThrow()
                assertEquals(protected, readWeek().single())
                assertEquals("UNAVAILABLE", reply.get(Source.SERVER).await().getString("status"))
            } finally {
                auth.signOut()
            }
        }
        Unit
    }

    private suspend fun checkTrainerBookings(
        repository: FirestoreStudioRepository, studio: DocumentReference, clientId: String,
        session: DocumentReference, common: Map<String, Any>
    ) = kotlinx.coroutines.coroutineScope {
        val week = "2026-W50"
        val wait = studio.collection("waitlist_entries").document("local-wait")
        val entry = WaitlistEntryRecord(id = wait.id, userId = studio.id, weekKey = week,
            sessionId = session.id, clientId = clientId, createdAtMillis = 1L)
        wait.set(common + mapOf("sessionId" to session.id, "clientId" to clientId, "createdAtMillis" to 1L)).await()
        assertTrue(repository.promoteWaitlistEntry(entry.copy(createdAtMillis = 2L)).isFailure)
        assertTrue(wait.get(Source.SERVER).await().exists())
        suspend fun oneWinner(request: suspend () -> Result<Unit>) {
            val results = awaitAll(async { request() }, async { request() })
            assertEquals(1, results.count { it.isSuccess })
            assertEquals("Marcação já em curso. Aguarda um momento.",
                results.single { it.isFailure }.exceptionOrNull()?.message)
        }
        suspend fun onlyBooking(id: String): BookingRecord {
            val booking = studio.collection("bookings").get(Source.SERVER).await()
                .toObjects(BookingRecord::class.java).single()
            assertEquals(id, booking.sessionId)
            assertEquals("CONFIRMED", booking.status)
            return booking
        }
        suspend fun count(slot: DocumentReference) = slot.get(Source.SERVER).await().getLong("bookedCount") ?: -1L
        oneWinner { repository.promoteWaitlistEntry(entry) }
        assertFalse(wait.get(Source.SERVER).await().exists())
        assertEquals(1L, count(session))
        val promoted = onlyBooking(session.id)
        val base = requireNotNull(session.get(Source.SERVER).await().data) + common + ("bookedCount" to 0L)
        val target = studio.collection("sessions").document("local-transfer")
        val next = studio.collection("sessions").document("local-next")
        target.set(base).await()
        next.set(base + ("weekKey" to "2026-W51")).await()
        oneWinner { repository.moveBookingToSession(promoted, target.id) }
        val moved = onlyBooking(target.id)
        assertEquals(promoted.id, moved.id)
        assertEquals(0L, count(session))
        assertEquals(1L, count(target))
        val destination = TrainingSessionRecord(id = next.id, userId = studio.id, weekKey = "2026-W51")
        oneWinner { repository.swapBookingToSession(moved, destination) }
        val swapped = onlyBooking(next.id)
        assertEquals(destination.weekKey, swapped.weekKey)
        assertEquals(0L, count(target))
        assertEquals(1L, count(next))
        repository.removeBooking(swapped.id, swapped).getOrThrow()
        oneWinner { repository.addManualBooking(session.id, week, clientId) }
        val manual = onlyBooking(session.id)
        assertEquals(1L, count(session))
        val alternate = studio.collection("clients").document("synthetic-alternate")
        alternate.set(mapOf(
            "userId" to studio.id, "name" to "Aluno Suplente", "phone" to "000000002",
            "notes" to "", "active" to true, "newClient" to false,
            "createdAt" to FieldValue.serverTimestamp(), "updatedAt" to FieldValue.serverTimestamp()
        )).await()
        val waiting = entry.copy(clientId = alternate.id, createdAtMillis = 3L)
        wait.set(common + mapOf("sessionId" to session.id, "clientId" to alternate.id,
            "createdAtMillis" to waiting.createdAtMillis)).await()
        awaitAll(
            async { repository.removeBooking(manual.id, manual).getOrThrow() },
            async { repository.promoteWaitlistEntry(waiting).getOrThrow() }
        )
        val replacement = onlyBooking(session.id)
        assertEquals(alternate.id, replacement.clientId)
        assertFalse(wait.get(Source.SERVER).await().exists())
        assertEquals(1L, count(session))
        repository.removeBooking(replacement.id, replacement).getOrThrow()
        assertEquals(0L, count(session))

        // Two different legacy requests for one student compete for one slot.
        val otherSlot = studio.collection("sessions").document("local-other")
        otherSlot.set(base).await()
        val bookings = studio.collection("bookings")
        listOf(session, otherSlot).forEachIndexed { index, slot ->
            val id = "legacy-request-$index"
            bookings.document(id).set(common + mapOf(
                "sessionId" to slot.id, "clientId" to clientId, "status" to "PENDING",
                "requestedAtMillis" to 1L
            )).await()
        }
        val requests = bookings.get(Source.SERVER).await().toObjects(BookingRecord::class.java)
        assertEquals(2, requests.size)
        val moves = requests.map { async { repository.moveBookingToSession(it, target.id) } }.awaitAll()
        assertEquals(1, moves.count { it.isSuccess })
        val afterMoves = bookings.get(Source.SERVER).await().toObjects(BookingRecord::class.java)
        assertEquals(2, afterMoves.size)
        val winner = afterMoves.single { it.sessionId == target.id }
        val loser = requests.single { it.id != winner.id }
        assertEquals("CONFIRMED", winner.status)
        assertEquals(loser, afterMoves.single { it.id == loser.id })
        assertEquals(1L, count(target))
        repository.removeBooking(winner.id, winner).getOrThrow()

        val competing = awaitAll(
            async { repository.moveBookingToSession(loser, target.id) },
            async { repository.addManualBooking(target.id, week, clientId) }
        )
        assertEquals(1, competing.count { it.isSuccess })
        val remaining = bookings.get(Source.SERVER).await().toObjects(BookingRecord::class.java)
        assertEquals("CONFIRMED", remaining.single { it.sessionId == target.id }.status)
        assertEquals(1L, count(target))
        for (row in remaining) repository.removeBooking(row.id, row).getOrThrow()
        assertEquals(0L, count(target))
    }

    // Both repositories use the same test account and SDK, but their in-flight sets are independent.
    private suspend fun checkManualBookingHistory(
        first: FirestoreStudioRepository, second: FirestoreStudioRepository, studio: DocumentReference,
        clientId: String, session: DocumentReference, common: Map<String, Any>
    ) = kotlinx.coroutines.coroutineScope {
        val bookings = studio.collection("bookings")
        val week = common.getValue("weekKey") as String
        val seed = studio.firestore.batch()
        repeat(7) { index ->
            seed.set(bookings.document("cancelled-$index"), common + mapOf(
                "sessionId" to session.id, "clientId" to clientId, "status" to "CANCELLED",
                "requestedAtMillis" to index + 1L
            ))
        }
        seed.commit().await()
        suspend fun read() = bookings.get(Source.SERVER).await().documents.associate { it.id to it.data }
        val original = read()
        assertEquals(7, original.size)
        assertTrue(original.values.all { it?.get("status") == "CANCELLED" })
        val results = listOf(first, second).map { repo ->
            async { repo.addManualBooking(session.id, week, clientId) }
        }.awaitAll()
        assertEquals(1, results.count { it.isSuccess })
        val rejection = requireNotNull(results.single { it.isFailure }.exceptionOrNull())
        assertTrue(generateSequence(rejection) { it.cause }.any {
            it.message == "A agenda foi alterada. Atualiza antes de continuar." ||
                it.message == "O aluno já tem uma marcação neste horário."
        })
        val after = read()
        val id = (after.keys - original.keys).single()
        assertTrue(original == after - id)
        assertEquals("CONFIRMED", after[id]?.get("status"))
        assertEquals(session.id, after[id]?.get("sessionId"))
        assertEquals(clientId, after[id]?.get("clientId"))
        assertEquals(1L, session.get(Source.SERVER).await().getLong("bookedCount"))
        first.removeBooking(id).getOrThrow()
        assertTrue(original == read())
        assertEquals(0L, session.get(Source.SERVER).await().getLong("bookedCount"))
        val clear = studio.firestore.batch()
        for (oldId in original.keys) clear.delete(bookings.document(oldId))
        clear.commit().await()
        Unit
    }
}
