package com.example.data

import com.example.data.model.*
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.Source
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.tasks.await
import java.util.Calendar
import java.util.TimeZone

data class ImportResult(
    val added: Int,
    val ignored: Int,
    val errors: List<String>
)

class FirestoreStudioRepository(
    private val db: FirebaseFirestore,
    private val auth: FirebaseAuth = Firebase.auth
) {
    private val inFlightStudentBookingKeys = java.util.Collections.synchronizedSet(mutableSetOf<String>())

    private fun requireUserId(): String {
        return auth.currentUser?.uid?.takeIf { it.isNotBlank() }
            ?: throw IllegalStateException("Inicia sessão com o Google antes de aceder ao Firestore.")
    }

    private fun userDoc(uid: String) = db.collection("users").document(uid)

    /** Stable Monday 00:00 UTC cutoff so Firestore SQLite disk cache hits across launches all week. */
    private fun startOfIsoWeekWeeksAgoMillis(weeksAgo: Int): Long {
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            firstDayOfWeek = Calendar.MONDAY
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            val dow = get(Calendar.DAY_OF_WEEK)
            val daysSinceMonday = if (dow == Calendar.SUNDAY) 6 else dow - Calendar.MONDAY
            add(Calendar.DAY_OF_YEAR, -daysSinceMonday - weeksAgo * 7)
        }
        return cal.timeInMillis
    }

    /** Stable UTC midnight cutoff for active/non-expired comparisons. */
    private fun startOfUtcDayMillis(daysAgo: Int = 0): Long {
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
            if (daysAgo != 0) add(Calendar.DAY_OF_YEAR, -daysAgo)
        }
        return cal.timeInMillis
    }

    private fun weekKeyWeeksAgo(weeksAgo: Int): String {
        val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
            timeInMillis = startOfIsoWeekWeeksAgoMillis(weeksAgo)
        }
        return SeedCatalog.formatWeekKey(cal)
    }

    private inline fun <reified T : Any> observeQuery(
        uid: String,
        path: String,
        query: Query,
        crossinline sort: (List<T>) -> List<T> = { it }
    ): Flow<List<T>> = flow {
        require(uid.isNotBlank()) { "UID inválido para consulta Firestore." }
        emitAll(
            query
                .snapshots()
                .map { snapshot ->
                    val list = snapshot.toObjects(T::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    sort(list)
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    val toLog = firestoreError ?: (error as? Exception)
                    if (toLog != null && auth.currentUser?.uid == uid) {
                        handleFirestoreError(toLog, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    private suspend inline fun <reified T : Any> fetchQueryOnce(
        uid: String,
        path: String,
        query: Query,
        crossinline sort: (List<T>) -> List<T> = { it }
    ): Result<List<T>> = try {
        require(uid.isNotBlank()) { "UID inválido para consulta Firestore." }
        val snap = query.get().await()
        val list = snap.toObjects(T::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
        Result.success(sort(list))
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.LIST, path)
        Result.failure(e)
    }

    private inline fun <reified T : Any> observeSubcollection(
        uid: String,
        subcollection: String,
        crossinline sort: (List<T>) -> List<T> = { it }
    ): Flow<List<T>> = observeQuery(
        uid = uid,
        path = "users/$uid/$subcollection",
        query = userDoc(uid).collection(subcollection),
        sort = sort
    )

    fun observeClients(uid: String): Flow<List<ClientRecord>> =
        observeSubcollection<ClientRecord>(uid, "clients") { list ->
            list.sortedWith(compareByDescending<ClientRecord> { it.newClient }.thenBy { it.name.lowercase() })
        }

    fun observeWeeks(uid: String, includeFullHistory: Boolean = false): Flow<List<TrainingWeekRecord>> {
        val col = userDoc(uid).collection("weeks")
        val q: Query = if (includeFullHistory) {
            col
        } else {
            col.whereGreaterThanOrEqualTo("startDateMillis", startOfIsoWeekWeeksAgoMillis(4))
        }
        return observeQuery(uid, "users/$uid/weeks", q) { it.sortedBy { w -> w.startDateMillis } }
    }

    fun observeSessions(uid: String, includeFullHistory: Boolean = false): Flow<List<TrainingSessionRecord>> {
        val col = userDoc(uid).collection("sessions")
        val q: Query = if (includeFullHistory) {
            col
        } else {
            col.whereGreaterThanOrEqualTo("startMillis", startOfIsoWeekWeeksAgoMillis(4))
        }
        return observeQuery(uid, "users/$uid/sessions", q) { it.sortedBy { s -> s.startMillis } }
    }

    fun observeBookings(uid: String, includeFullHistory: Boolean = false): Flow<List<BookingRecord>> {
        val col = userDoc(uid).collection("bookings")
        val q: Query = if (includeFullHistory) {
            col
        } else {
            col.whereGreaterThanOrEqualTo("requestedAtMillis", startOfIsoWeekWeeksAgoMillis(4))
        }
        return observeQuery(uid, "users/$uid/bookings", q) { it.sortedBy { b -> b.requestedAtMillis } }
    }

    fun observeWeekResponses(uid: String, includeFullHistory: Boolean = false): Flow<List<WeekResponseRecord>> {
        val col = userDoc(uid).collection("week_responses")
        val q: Query = if (includeFullHistory) {
            col
        } else {
            col.whereGreaterThanOrEqualTo("weekKey", weekKeyWeeksAgo(4))
        }
        return observeQuery(uid, "users/$uid/week_responses", q)
    }

    fun observePayments(uid: String): Flow<List<PaymentRecord>> =
        observeSubcollection<PaymentRecord>(uid, "payments") { it.sortedByDescending { p -> p.paidAtMillis } }

    fun observeFidelizacoes(uid: String): Flow<List<FidelizacaoRecord>> =
        observeSubcollection<FidelizacaoRecord>(uid, "fidelizacoes") { it.sortedBy { f -> f.endDateMillis } }

    fun observeExercises(uid: String): Flow<List<ExerciseRecord>> = flow {
        require(uid.isNotBlank()) { "UID inválido para consulta Firestore." }
        val path = "users/$uid/exercises"
        emitAll(
            userDoc(uid).collection("exercises")
                .whereEqualTo("custom", true)
                .snapshots()
                .map { snapshot ->
                    val customList = snapshot.toObjects(ExerciseRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    val merged = LinkedHashMap<String, ExerciseRecord>()
                    SeedCatalog.defaultExercises.forEach { ex ->
                        merged[ex.id] = ex.copy(userId = uid, custom = false)
                    }
                    customList.forEach { ex ->
                        merged[ex.id] = ex
                    }
                    merged.values.sortedWith(compareBy<ExerciseRecord> { it.muscleGroup }.thenBy { it.name })
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    val toLog = firestoreError ?: (error as? Exception)
                    if (toLog != null && auth.currentUser?.uid == uid) {
                        handleFirestoreError(toLog, OperationType.LIST, path)
                    }
                    throw error
                }
        )
    }

    fun observeWorkoutPlans(uid: String): Flow<List<WorkoutPlanRecord>> =
        observeSubcollection<WorkoutPlanRecord>(uid, "workout_plans") { it.sortedByDescending { p -> p.createdAtMillis } }

    fun observeWorkoutPlanItems(uid: String): Flow<List<WorkoutPlanItemRecord>> =
        observeSubcollection<WorkoutPlanItemRecord>(uid, "workout_plan_items") { it.sortedBy { i -> i.orderIndex } }

    fun observeTemplates(uid: String): Flow<List<MessageTemplateRecord>> =
        observeSubcollection(uid, "templates")

    fun observePhysicalAssessments(uid: String): Flow<List<PhysicalAssessmentRecord>> =
        observeSubcollection<PhysicalAssessmentRecord>(uid, "physical_assessments") { it.sortedBy { a -> a.dateMillis } }

    fun observePtNotifications(uid: String): Flow<List<PtNotificationRecord>> =
        observeQuery(
            uid = uid,
            path = "users/$uid/pt_notifications",
            query = userDoc(uid).collection("pt_notifications")
                .orderBy("timestampMillis", Query.Direction.DESCENDING)
                .limit(60)
        ) { list -> list.filter { it.type != "CHAT" }.sortedByDescending { n -> n.timestampMillis } }

    fun observeWorkoutLoadLogs(uid: String): Flow<List<WorkoutLoadLogRecord>> =
        observeQuery(
            uid = uid,
            path = "users/$uid/workout_load_logs",
            query = userDoc(uid).collection("workout_load_logs")
                .orderBy("loggedAtMillis", Query.Direction.DESCENDING)
                .limit(300)
        ) { it.sortedBy { l -> l.loggedAtMillis } }

    fun observeWaitlistEntries(uid: String): Flow<List<WaitlistEntryRecord>> =
        observeQuery(
            uid = uid,
            path = "users/$uid/waitlist_entries",
            query = userDoc(uid).collection("waitlist_entries")
                .whereGreaterThanOrEqualTo("createdAtMillis", startOfIsoWeekWeeksAgoMillis(4))
        ) { it.sortedBy { w -> w.createdAtMillis } }

    fun observeStudioAnnouncements(uid: String): Flow<List<StudioAnnouncementRecord>> =
        observeQuery(
            uid = uid,
            path = "users/$uid/studio_announcements",
            query = userDoc(uid).collection("studio_announcements")
                .orderBy("createdAtMillis", Query.Direction.DESCENDING)
                .limit(30)
        ) { it.sortedByDescending { a -> a.createdAtMillis } }

    fun observeAnnouncementReads(uid: String): Flow<List<AnnouncementReadRecord>> =
        observeQuery(
            uid = uid,
            path = "users/$uid/announcement_reads",
            query = userDoc(uid).collection("announcement_reads")
                .orderBy("readAtMillis", Query.Direction.DESCENDING)
                .limit(200)
        ) { it.sortedByDescending { r -> r.readAtMillis } }

    fun observeWorkoutFeedback(uid: String): Flow<List<WorkoutFeedbackRecord>> =
        observeQuery(
            uid = uid,
            path = "users/$uid/workout_feedback",
            query = userDoc(uid).collection("workout_feedback")
                .orderBy("timestampMillis", Query.Direction.DESCENDING)
                .limit(120)
        ) { it.sortedByDescending { f -> f.timestampMillis } }

    // --- One-time (getDocs) fetchers for secondary tabs (no permanent realtime listeners) ---
    suspend fun fetchPaymentsOnce(uid: String): Result<List<PaymentRecord>> =
        fetchQueryOnce(
            uid = uid,
            path = "users/$uid/payments",
            query = userDoc(uid).collection("payments")
        ) { it.sortedByDescending { p -> p.paidAtMillis } }

    suspend fun fetchExercisesOnce(uid: String): Result<List<ExerciseRecord>> = try {
        require(uid.isNotBlank()) { "UID inválido para consulta Firestore." }
        val snap = userDoc(uid).collection("exercises")
            .whereEqualTo("custom", true)
            .get()
            .await()
        val customList = snap.toObjects(ExerciseRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
        val merged = LinkedHashMap<String, ExerciseRecord>()
        SeedCatalog.defaultExercises.forEach { ex ->
            merged[ex.id] = ex.copy(userId = uid, custom = false)
        }
        customList.forEach { ex ->
            merged[ex.id] = ex
        }
        Result.success(merged.values.sortedWith(compareBy<ExerciseRecord> { it.muscleGroup }.thenBy { it.name }))
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.LIST, "users/$uid/exercises")
        Result.failure(e)
    }

    suspend fun fetchWorkoutPlansOnce(uid: String): Result<List<WorkoutPlanRecord>> =
        fetchQueryOnce(
            uid = uid,
            path = "users/$uid/workout_plans",
            query = userDoc(uid).collection("workout_plans")
        ) { it.sortedByDescending { p -> p.createdAtMillis } }

    suspend fun fetchWorkoutPlanItemsOnce(uid: String): Result<List<WorkoutPlanItemRecord>> =
        fetchQueryOnce(
            uid = uid,
            path = "users/$uid/workout_plan_items",
            query = userDoc(uid).collection("workout_plan_items")
        ) { it.sortedBy { i -> i.orderIndex } }

    suspend fun fetchWorkoutLoadLogsOnce(uid: String): Result<List<WorkoutLoadLogRecord>> =
        fetchQueryOnce(
            uid = uid,
            path = "users/$uid/workout_load_logs",
            query = userDoc(uid).collection("workout_load_logs")
                .orderBy("loggedAtMillis", Query.Direction.DESCENDING)
                .limit(300)
        ) { it.sortedBy { l -> l.loggedAtMillis } }

    suspend fun fetchWorkoutFeedbackOnce(uid: String): Result<List<WorkoutFeedbackRecord>> =
        fetchQueryOnce(
            uid = uid,
            path = "users/$uid/workout_feedback",
            query = userDoc(uid).collection("workout_feedback")
                .orderBy("timestampMillis", Query.Direction.DESCENDING)
                .limit(120)
        ) { it.sortedByDescending { f -> f.timestampMillis } }

    suspend fun fetchPhysicalAssessmentsOnce(uid: String): Result<List<PhysicalAssessmentRecord>> =
        fetchQueryOnce(
            uid = uid,
            path = "users/$uid/physical_assessments",
            query = userDoc(uid).collection("physical_assessments")
        ) { it.sortedBy { a -> a.dateMillis } }

    suspend fun fetchTemplatesOnce(uid: String): Result<List<MessageTemplateRecord>> =
        fetchQueryOnce(
            uid = uid,
            path = "users/$uid/templates",
            query = userDoc(uid).collection("templates")
        )

    suspend fun fetchStudioAnnouncementsOnce(uid: String): Result<List<StudioAnnouncementRecord>> =
        fetchQueryOnce(
            uid = uid,
            path = "users/$uid/studio_announcements",
            query = userDoc(uid).collection("studio_announcements")
                .orderBy("createdAtMillis", Query.Direction.DESCENDING)
                .limit(30)
        ) { it.sortedByDescending { a -> a.createdAtMillis } }

    suspend fun fetchAnnouncementReadsOnce(uid: String): Result<List<AnnouncementReadRecord>> =
        fetchQueryOnce(
            uid = uid,
            path = "users/$uid/announcement_reads",
            query = userDoc(uid).collection("announcement_reads")
                .orderBy("readAtMillis", Query.Direction.DESCENDING)
                .limit(200)
        ) { it.sortedByDescending { r -> r.readAtMillis } }

    suspend fun syncSessionBookedCounts(candidates: Map<String, Int?>): Result<Unit> = try {
        if (candidates.isNotEmpty()) {
            val uid = requireUserId()
            // One server query per group: without an index each query reads the whole collection.
            candidates.keys.toList().chunked(30).forEach { ids ->
                val confirmed = userDoc(uid).collection("bookings")
                    .whereIn("sessionId", ids)
                    .get(Source.SERVER)
                    .await()
                    .documents
                    .filter { it.getString("status") == BookingStatus.CONFIRMED.name }
                    .groupingBy { it.getString("sessionId").orEmpty() }
                    .eachCount()
                for (id in ids) {
                    val observed = candidates[id]
                    val count = (confirmed[id] ?: 0).coerceAtMost(200)
                    if (count == observed) continue
                    val ref = userDoc(uid).collection("sessions").document(id)
                    db.runTransaction<Unit> { tx ->
                        val current = tx.get(ref)
                        // Changed meanwhile by a booking: leave it.
                        if (current.exists() && current.getLong("bookedCount")?.toInt() == observed) {
                            tx.update(ref, mapOf("bookedCount" to count, "updatedAt" to FieldValue.serverTimestamp()))
                        }
                    }.await()
                }
            }
        }
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/sessions")
        Result.failure(e)
    }

    fun observeOwnPtAccount(uid: String): Flow<PtAccountRecord?> = flow {
        require(uid.isNotBlank()) { "UID inválido." }
        val docRef = db.collection("pt_accounts").document(uid)
        emitAll(
            docRef.snapshots()
                .map { snap ->
                    if (snap.exists()) snap.toObject(PtAccountRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    else null
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    val toLog = firestoreError ?: (error as? Exception)
                    if (toLog != null && auth.currentUser?.uid == uid) {
                        handleFirestoreError(toLog, OperationType.GET, docRef.path)
                    }
                    throw error
                }
        )
    }

    fun observeAllPtAccounts(): Flow<List<PtAccountRecord>> = flow {
        val colRef = db.collection("pt_accounts")
        emitAll(
            colRef.snapshots()
                .map { snapshot ->
                    val list = snapshot.toObjects(PtAccountRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    list.sortedWith(
                        compareBy<PtAccountRecord> {
                            when (it.status) {
                                "PENDING" -> 0
                                "APPROVED" -> 1
                                else -> 2
                            }
                        }.thenByDescending { it.requestedAtMillis }
                    )
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    val toLog = firestoreError ?: (error as? Exception)
                    if (toLog != null) {
                        handleFirestoreError(toLog, OperationType.LIST, "pt_accounts")
                    }
                    throw error
                }
        )
    }

    suspend fun ensurePtAccount(uid: String, email: String, displayName: String): Result<PtAccountRecord> = try {
        val currentUid = requireUserId()
        check(currentUid == uid)
        val docRef = db.collection("pt_accounts").document(uid)
        val snap = docRef.get().await()
        if (snap.exists()) {
            val existing = snap.toObject(PtAccountRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: PtAccountRecord(id = uid, uid = uid, email = email, displayName = displayName)
            Result.success(existing)
        } else {
            val cleanEmail = email.trim().lowercase().ifBlank { "$uid@newshape.local" }.take(160)
            val cleanName = displayName.trim().ifBlank { cleanEmail.substringBefore("@") }.take(120)
            val admin = isSuperAdminEmail(cleanEmail)
            val status = if (admin) "APPROVED" else "PENDING"
            val now = System.currentTimeMillis()
            val reviewedAt = if (admin) now else 0L
            docRef.set(
                mapOf(
                    "uid" to uid,
                    "email" to cleanEmail,
                    "displayName" to cleanName,
                    "status" to status,
                    "isAdmin" to admin,
                    "requestedAtMillis" to now,
                    "reviewedAtMillis" to reviewedAt,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(
                PtAccountRecord(
                    id = uid,
                    uid = uid,
                    email = cleanEmail,
                    displayName = cleanName,
                    status = status,
                    isAdmin = admin,
                    requestedAtMillis = now,
                    reviewedAtMillis = reviewedAt
                )
            )
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "pt_accounts/$uid")
        Result.failure(e)
    }

    suspend fun reviewPtAccount(ptUid: String, status: String): Result<Unit> = try {
        requireUserId()
        val safeStatus = if (status == "APPROVED") "APPROVED" else "REJECTED"
        db.collection("pt_accounts").document(ptUid).update(
            mapOf(
                "status" to safeStatus,
                "reviewedAtMillis" to System.currentTimeMillis(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "pt_accounts/$ptUid")
        Result.failure(e)
    }

    suspend fun deletePtAccount(ptUid: String): Result<Unit> = try {
        requireUserId()
        db.collection("pt_accounts").document(ptUid).delete().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "pt_accounts/$ptUid")
        Result.failure(e)
    }

    suspend fun createPtNotification(
        clientId: String,
        clientName: String,
        type: String,
        summary: String,
        weekKey: String
    ): Result<Unit> = try {
        val uid = requireUserId()
        val safeType = when (type) {
            "CANCELLED", "ALTERED", "UNAVAILABLE" -> type
            else -> "ALTERED"
        }
        userDoc(uid).collection("pt_notifications").document().set(
            mapOf(
                "userId" to uid,
                "clientId" to clientId.take(128),
                "clientName" to clientName.trim().ifBlank { "Aluno" }.take(100),
                "type" to safeType,
                "summary" to summary.trim().ifBlank { "Alteração de horário" }.take(400),
                "weekKey" to weekKey.take(30),
                "read" to false,
                "timestampMillis" to System.currentTimeMillis(),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/pt_notifications")
        Result.failure(e)
    }

    suspend fun markPtNotificationRead(notificationId: String): Result<Unit> = try {
        val uid = requireUserId()
        userDoc(uid).collection("pt_notifications").document(notificationId).update(
            mapOf(
                "read" to true,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/pt_notifications/$notificationId")
        Result.failure(e)
    }

    suspend fun markAllPtNotificationsRead(unreadIds: List<String>): Result<Unit> = try {
        val uid = requireUserId()
        unreadIds.distinct().chunked(400).forEach { chunk ->
            val batch = db.batch()
            chunk.forEach { id ->
                batch.update(
                    userDoc(uid).collection("pt_notifications").document(id),
                    mapOf("read" to true, "updatedAt" to FieldValue.serverTimestamp())
                )
            }
            batch.commit().await()
        }
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/pt_notifications")
        Result.failure(e)
    }

    suspend fun deletePtNotification(notificationId: String): Result<Unit> = try {
        val uid = requireUserId()
        userDoc(uid).collection("pt_notifications").document(notificationId).delete().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/pt_notifications/$notificationId")
        Result.failure(e)
    }

    fun observeSettings(uid: String): Flow<StudioSettingsRecord?> = flow {
        require(uid.isNotBlank()) { "UID inválido." }
        val docRef = userDoc(uid).collection("settings").document("studio")
        emitAll(
            docRef.snapshots()
                .map { snap ->
                    if (snap.exists()) snap.toObject(StudioSettingsRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                    else null
                }
                .catch { error ->
                    val firestoreError = generateSequence(error) { it.cause }
                        .filterIsInstance<FirebaseFirestoreException>()
                        .firstOrNull()
                    if (firestoreError == null && error is CancellationException) throw error
                    val toLog = firestoreError ?: (error as? Exception)
                    if (toLog != null && auth.currentUser?.uid == uid) {
                        handleFirestoreError(toLog, OperationType.GET, docRef.path)
                    }
                    throw error
                }
        )
    }

    // --- Initial Seed (Idempotent) ---
    suspend fun ensureSeeded(uid: String, isSuperAdmin: Boolean = false): Result<Unit> = try {
        val currentUid = requireUserId()
        check(currentUid == uid)
        val settingsRef = userDoc(uid).collection("settings").document("studio")
        val settingsSnap = settingsRef.get().await()
        if (settingsSnap.exists() && settingsSnap.getBoolean("seeded") == true) {
            // Already seeded: avoid scanning exercises/assessments (default catalogs are bundled locally)
            val existingCode = settingsSnap.getString("studentPortalCode").orEmpty()
            val missingCode = existingCode.length < 8
            val missingCutoff = !settingsSnap.contains("cutoffMinutes")
            val missingReminderLead = !settingsSnap.contains("reminderLeadMinutes")
            if (missingCode || missingCutoff || missingReminderLead) {
                val updates = mutableMapOf<String, Any>(
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                if (missingCode) {
                    updates["studentPortalCode"] = generatePortalCode()
                }
                if (missingCutoff) {
                    updates["cutoffMinutes"] = 15
                    updates["cutoffHours"] = 0
                }
                if (missingReminderLead) {
                    updates["reminderLeadMinutes"] = 60
                }
                settingsRef.update(updates).await()
            }
            Result.success(Unit)
        } else {
            val writes = mutableListOf<Pair<com.google.firebase.firestore.DocumentReference, Map<String, Any>>>()

            // Default exercises are bundled locally in SeedCatalog (only custom items live in Firestore)
            // Templates
            SeedCatalog.defaultTemplates.forEach { tpl ->
                val ref = userDoc(uid).collection("templates").document(tpl.templateKey)
                writes += ref to mapOf(
                    "userId" to uid,
                    "templateKey" to tpl.templateKey,
                    "title" to tpl.title,
                    "description" to tpl.description,
                    "body" to tpl.body,
                    "defaultBody" to tpl.defaultBody,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }

            // Sample Clients
            val clients = listOf(
                Triple("client_ana", "Ana Ribeiro", "912345678") to ("Objetivo: recomposição corporal · Manhãs/18h" to false),
                Triple("client_bruno", "Bruno Costa", "912345602") to ("Lesão antiga joelho direito — evitar impacto" to false),
                Triple("client_eva", "Eva Martins", "912345605") to ("Treino força 3x/semana" to false),
                Triple("client_filipe", "Filipe Sousa", "912345606") to ("" to false),
                Triple("client_hugo", "Hugo Pereira", "912345608") to ("Horário pós-laboral" to false),
                Triple("client_joao", "João Almeida", "912345610") to ("" to true)
            )
            val feeDefaults = mapOf(
                "client_ana" to Triple(120.0, 12, System.currentTimeMillis() - 60 * 86_400_000L),
                "client_bruno" to Triple(95.0, 6, System.currentTimeMillis() - 145 * 86_400_000L),
                "client_eva" to Triple(120.0, 12, System.currentTimeMillis() - 30 * 86_400_000L),
                "client_filipe" to Triple(110.0, 0, 0L),
                "client_hugo" to Triple(95.0, 0, 0L),
                "client_joao" to Triple(100.0, 0, 0L)
            )
            clients.forEach { (idNamePhone, notesNew) ->
                val (cid, cname, cphone) = idNamePhone
                val (cnotes, cisNew) = notesNew
                val (feeEur, fidMonths, fidStart) = feeDefaults[cid] ?: Triple(0.0, 0, 0L)
                val trainingType = if (cid == "client_ana" || cid == "client_eva") "PERSONALIZADO" else "GRUPO"
                writes += userDoc(uid).collection("clients").document(cid) to mapOf(
                    "userId" to uid,
                    "name" to cname,
                    "phone" to cphone,
                    "notes" to cnotes,
                    "active" to true,
                    "newClient" to cisNew,
                    "trainingType" to trainingType,
                    "monthlyFeeEur" to feeEur,
                    "fidelizacaoMonths" to fidMonths,
                    "fidelizacaoStartMillis" to fidStart,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }

            // Weeks (current & next)
            val cal = Calendar.getInstance().apply {
                firstDayOfWeek = Calendar.MONDAY
                set(Calendar.DAY_OF_WEEK, Calendar.MONDAY)
                set(Calendar.HOUR_OF_DAY, 0)
                set(Calendar.MINUTE, 0)
                set(Calendar.SECOND, 0)
                set(Calendar.MILLISECOND, 0)
            }
            val currentMonday = cal.timeInMillis
            val weekKey1 = SeedCatalog.formatWeekKey(cal)
            val weekLabel1 = SeedCatalog.formatWeekRangeLabel(cal)

            val nextCal = (cal.clone() as Calendar).apply { add(Calendar.DAY_OF_YEAR, 7) }
            val nextMonday = nextCal.timeInMillis
            val weekKey2 = SeedCatalog.formatWeekKey(nextCal)
            val weekLabel2 = SeedCatalog.formatWeekRangeLabel(nextCal)

            writes += userDoc(uid).collection("weeks").document(weekKey1) to mapOf(
                "userId" to uid,
                "weekKey" to weekKey1,
                "label" to weekLabel1,
                "startDateMillis" to currentMonday,
                "published" to true,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            writes += userDoc(uid).collection("weeks").document(weekKey2) to mapOf(
                "userId" to uid,
                "weekKey" to weekKey2,
                "label" to weekLabel2,
                "startDateMillis" to nextMonday,
                "published" to true,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )

            // Sessions
            val sampleSessions = listOf(
                "ses_1" to SeedCatalog.createSession(uid, weekKey1, currentMonday, 1, 18, 0, 60, 6, ""),
                "ses_2" to SeedCatalog.createSession(uid, weekKey1, currentMonday, 1, 19, 0, 60, 6, ""),
                "ses_3" to SeedCatalog.createSession(uid, weekKey1, currentMonday, 2, 7, 30, 45, 5, "Treino de mobilidade"),
                "ses_4" to SeedCatalog.createSession(uid, weekKey1, currentMonday, 2, 19, 0, 60, 6, ""),
                "ses_5" to SeedCatalog.createSession(uid, weekKey1, currentMonday, 3, 18, 0, 60, 6, ""),
                "ses_6" to SeedCatalog.createSession(uid, weekKey1, currentMonday, 3, 19, 0, 60, 6, "Treino ao ar livre"),
                "ses_7" to SeedCatalog.createSession(uid, weekKey1, currentMonday, 5, 18, 30, 60, 6, ""),
                "ses_8" to SeedCatalog.createSession(uid, weekKey2, nextMonday, 1, 18, 0, 60, 6, ""),
                "ses_9" to SeedCatalog.createSession(uid, weekKey2, nextMonday, 3, 18, 0, 60, 6, ""),
                "ses_10" to SeedCatalog.createSession(uid, weekKey2, nextMonday, 5, 18, 30, 60, 6, "")
            )
            sampleSessions.forEach { (sid, s) ->
                val initialBookedCount = if (sid == "ses_1" || sid == "ses_5" || sid == "ses_6") 1 else 0
                writes += userDoc(uid).collection("sessions").document(sid) to mapOf(
                    "userId" to uid,
                    "weekKey" to s.weekKey,
                    "dayOfWeek" to s.dayOfWeek,
                    "dateLabel" to s.dateLabel,
                    "timeLabel" to s.timeLabel,
                    "durationMinutes" to s.durationMinutes,
                    "capacity" to s.capacity,
                    "note" to s.note,
                    "startMillis" to s.startMillis,
                    "bookedCount" to initialBookedCount,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }

            // Bookings
            val now = System.currentTimeMillis()
            val sampleBookings = listOf(
                Triple("bk_1", "ses_1", "client_ana") to (BookingStatus.CONFIRMED.name to now - 36_000_000),
                Triple("bk_2", "ses_5", "client_ana") to (BookingStatus.CONFIRMED.name to now - 36_000_000),
                Triple("bk_3", "ses_6", "client_bruno") to (BookingStatus.CONFIRMED.name to now - 30_000_000),
                Triple("bk_4", "ses_1", "client_eva") to (BookingStatus.PENDING.name to now - 28_000_000),
                Triple("bk_5", "ses_5", "client_eva") to (BookingStatus.PENDING.name to now - 28_000_000),
                Triple("bk_6", "ses_4", "client_filipe") to (BookingStatus.PENDING.name to now - 20_000_000),
                Triple("bk_7", "ses_4", "client_hugo") to (BookingStatus.ALTERED.name to now - 10_000_000),
                Triple("bk_8", "ses_7", "client_hugo") to (BookingStatus.ALTERED.name to now - 10_000_000)
            )
            sampleBookings.forEach { (idSesClient, statusTime) ->
                val (bid, sid, cid) = idSesClient
                val (st, ts) = statusTime
                writes += userDoc(uid).collection("bookings").document(bid) to mapOf(
                    "userId" to uid,
                    "sessionId" to sid,
                    "weekKey" to weekKey1,
                    "clientId" to cid,
                    "status" to st,
                    "requestedAtMillis" to ts,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }

            // Payments (only seeded for Super-Admin PT due to billing access restriction)
            val dayMs = 86_400_000L
            if (isSuperAdmin) {
                val samplePayments = listOf(
                    listOf("pay_1", "client_ana", "2026-11", "Nov 2026", 120.0, now - dayMs * 5, "MbWay"),
                    listOf("pay_2", "client_bruno", "2026-11", "Nov 2026", 95.0, now - dayMs * 3, "João"),
                    listOf("pay_3", "client_eva", "2026-11", "Nov 2026", 120.0, now - dayMs * 2, "MbWay"),
                    listOf("pay_4", "client_ana", "2026-10", "Out 2026", 120.0, now - dayMs * 35, "MbWay"),
                    listOf("pay_5", "client_bruno", "2026-10", "Out 2026", 95.0, now - dayMs * 34, "João"),
                    listOf("pay_6", "client_filipe", "2026-10", "Out 2026", 110.0, now - dayMs * 33, "Dinheiro"),
                    listOf("pay_7", "client_ana", "2026-09", "Set 2026", 120.0, now - dayMs * 65, "MbWay"),
                    listOf("pay_8", "client_eva", "2026-09", "Set 2026", 120.0, now - dayMs * 62, "Dinheiro")
                )
                samplePayments.forEach { p ->
                    writes += userDoc(uid).collection("payments").document(p[0] as String) to mapOf(
                        "userId" to uid,
                        "clientId" to (p[1] as String),
                        "monthYear" to (p[2] as String),
                        "monthLabel" to (p[3] as String),
                        "amountEur" to (p[4] as Double),
                        "paid" to true,
                        "paidAtMillis" to (p[5] as Long),
                        "note" to (p[6] as String),
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                }
            }

            // Fidelizações
            val sampleFid = listOf(
                listOf("fid_1", "client_ana", 12, now - dayMs * 60, now + dayMs * 305, "Plano Anual 3x/sem"),
                listOf("fid_2", "client_bruno", 6, now - dayMs * 145, now + dayMs * 35, "Plano Semestral 2x/sem"),
                listOf("fid_3", "client_eva", 12, now - dayMs * 30, now + dayMs * 335, "Plano Anual Personalizado")
            )
            sampleFid.forEach { f ->
                writes += userDoc(uid).collection("fidelizacoes").document(f[0] as String) to mapOf(
                    "userId" to uid,
                    "clientId" to (f[1] as String),
                    "durationMonths" to (f[2] as Int),
                    "startDateMillis" to (f[3] as Long),
                    "endDateMillis" to (f[4] as Long),
                    "notes" to (f[5] as String),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }

            // Workout Plan for Ana
            writes += userDoc(uid).collection("workout_plans").document("wp_ana_1") to mapOf(
                "userId" to uid,
                "clientId" to "client_ana",
                "title" to "Recomposição Corporal",
                "splitLabel" to "Treino A · Corpo Inteiro",
                "createdAtMillis" to now,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            val wpItems = listOf(
                listOf("wpi_1", "ex_csv_336", "Agachamento búlgaro", "Quadríceps", 4, "8-10", "20 kg", 120, "Controlar descida 3s", 0),
                listOf("wpi_2", "ex_csv_309", "Supino inclinado com halteres", "Peito", 3, "10-12", "14 kg", 90, "", 1),
                listOf("wpi_3", "ex_csv_209", "Puxada à frente", "Costas", 3, "10-12", "45 kg", 90, "", 2),
                listOf("wpi_4", "ex_csv_267", "Elevações laterais com halteres", "Ombros", 3, "12-15", "6 kg", 60, "", 3),
                listOf("wpi_5", "ex_csv_68", "Prancha", "Core", 3, "45s", "Corporal", 45, "", 4)
            )
            wpItems.forEach { wpi ->
                writes += userDoc(uid).collection("workout_plan_items").document(wpi[0] as String) to mapOf(
                    "userId" to uid,
                    "planId" to "wp_ana_1",
                    "exerciseId" to (wpi[1] as String),
                    "exerciseName" to (wpi[2] as String),
                    "muscleGroup" to (wpi[3] as String),
                    "sets" to (wpi[4] as Int),
                    "reps" to (wpi[5] as String),
                    "loadKg" to (wpi[6] as String),
                    "restSeconds" to (wpi[7] as Int),
                    "notes" to (wpi[8] as String),
                    "orderIndex" to (wpi[9] as Int),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }

            // Sample Physical Assessments for Ana
            listOf(
                listOf("pa_ana_1", now - dayMs * 60, 68.5, 29, 166.0, "F", 26.8, 36.6, 6.0, "Avaliação inicial"),
                listOf("pa_ana_2", now - dayMs * 30, 66.8, 29, 166.0, "F", 24.9, 38.2, 5.5, "Boa evolução de força"),
                listOf("pa_ana_3", now - dayMs * 2, 65.4, 29, 166.0, "F", 23.2, 39.8, 5.0, "Recomposição corporal consistente")
            ).forEach { pa ->
                val w = pa[2] as Double
                val age = pa[3] as Int
                val h = pa[4] as Double
                val sex = pa[5] as String
                writes += userDoc(uid).collection("physical_assessments").document(pa[0] as String) to mapOf(
                    "userId" to uid,
                    "clientId" to "client_ana",
                    "dateMillis" to (pa[1] as Long),
                    "weightKg" to w,
                    "ageYears" to age,
                    "heightCm" to h,
                    "sex" to sex,
                    "bodyFatPct" to (pa[6] as Double),
                    "muscleMassKg" to (pa[7] as Double),
                    "visceralFat" to (pa[8] as Double),
                    "bmi" to PhysicalCalculations.calculateBmi(w, h),
                    "bmrKcal" to PhysicalCalculations.calculateBmrMifflinStJeor(w, h, age, sex),
                    "notes" to (pa[9] as String),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }

            // Settings (marks seeded = true)
            writes += settingsRef to mapOf(
                "userId" to uid,
                "clientsCanEdit" to true,
                "cutoffHours" to 0,
                "cutoffMinutes" to 15,
                "reminderLeadMinutes" to 60,
                "whatsappWebMode" to false,
                "siteBaseUrl" to "https://newshape.vercel.app",
                "studentPortalCode" to generatePortalCode(),
                "ptWhatsappPhone" to "",
                "seeded" to true,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )

            // Commit in chunks of 400
            writes.chunked(400).forEach { chunk ->
                val batch = db.batch()
                chunk.forEach { (ref, payload) -> batch.set(ref, payload) }
                batch.commit().await()
            }
            Result.success(Unit)
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uid/settings/studio")
        Result.failure(e)
    }

    // --- Clients ---
    fun normalizePortuguesePhone(input: String): String {
        var digits = input.filter { it.isDigit() }
        if (digits.startsWith("00351")) digits = digits.drop(5)
        else if (digits.startsWith("351") && digits.length > 9) digits = digits.drop(3)
        return digits.take(9)
    }

    suspend fun addClient(
        name: String,
        phone: String,
        notes: String,
        newClient: Boolean = false,
        trainingType: String = "GRUPO",
        monthlyFeeEur: Double = 0.0,
        fidelizacaoMonths: Int = 0,
        fidelizacaoStartMillis: Long = 0L,
        weeklySessionLimit: Int = 0,
        loginPinHash: String = "",
        birthDate: String = "",
        weeklyGoalSessions: Int = 0
    ): Result<String> {
        var path = "users/unknown/clients"
        return try {
            val uid = requireUserId()
            val cleanName = name.trim().take(100)
            require(cleanName.isNotEmpty()) { "O nome do aluno é obrigatório." }
            val cleanPhone = normalizePortuguesePhone(phone)
            val safeTrainingType = normalizeTrainingType(trainingType)
            val safeMonthlyFee = if (safeTrainingType == "OUTROS") 0.0 else monthlyFeeEur.coerceIn(0.0, 100000.0)
            val docRef = userDoc(uid).collection("clients").document()
            path = docRef.path
            val payload = mutableMapOf<String, Any>(
                "userId" to uid,
                "name" to cleanName,
                "phone" to cleanPhone,
                "notes" to notes.trim().take(500),
                "active" to true,
                "newClient" to newClient,
                "trainingType" to safeTrainingType,
                "monthlyFeeEur" to safeMonthlyFee,
                "fidelizacaoMonths" to (if (fidelizacaoMonths in listOf(1, 6, 12)) fidelizacaoMonths else 0),
                "fidelizacaoStartMillis" to fidelizacaoStartMillis.coerceAtLeast(0L),
                "weeklySessionLimit" to weeklySessionLimit.coerceIn(0, 21),
                "weeklyGoalSessions" to weeklyGoalSessions.coerceIn(0, 14),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            val cleanPinHash = loginPinHash.trim().take(160)
            if (cleanPinHash.isNotEmpty()) {
                payload["loginPinHash"] = cleanPinHash
            }
            val cleanBirth = birthDate.trim()
            if (Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(cleanBirth)) {
                payload["birthDate"] = cleanBirth
            }
            docRef.set(payload).await()
            Result.success(docRef.id)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateClientPinHash(clientId: String, loginPinHash: String): Result<Unit> {
        var path = "users/unknown/clients/$clientId"
        return try {
            val uid = requireUserId()
            require(clientId.isNotBlank())
            val docRef = userDoc(uid).collection("clients").document(clientId)
            path = docRef.path
            docRef.update(
                mapOf(
                    "loginPinHash" to loginPinHash.trim().take(160),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateClientBirthDate(clientId: String, birthDate: String): Result<Unit> {
        var path = "users/unknown/clients/$clientId"
        return try {
            val uid = requireUserId()
            require(clientId.isNotBlank())
            val clean = birthDate.trim()
            require(clean.isEmpty() || Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(clean)) {
                "Data de nascimento inválida (usa AAAA-MM-DD)."
            }
            val docRef = userDoc(uid).collection("clients").document(clientId)
            path = docRef.path
            docRef.update(
                mapOf(
                    "birthDate" to clean,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateClient(client: ClientRecord): Result<Unit> {
        var path = "users/unknown/clients/${client.id}"
        return try {
            val uid = requireUserId()
            require(client.id.isNotBlank())
            val docRef = userDoc(uid).collection("clients").document(client.id)
            path = docRef.path
            val safeTrainingType = normalizeTrainingType(client.trainingType)
            val safeMonthlyFee = if (safeTrainingType == "OUTROS") 0.0 else client.monthlyFeeEur.coerceIn(0.0, 100000.0)
            val cleanBirth = client.birthDate.trim().takeIf { Regex("^\\d{4}-\\d{2}-\\d{2}$").matches(it) }.orEmpty()
            docRef.update(
                mapOf(
                    "name" to client.name.trim().take(100),
                    "phone" to normalizePortuguesePhone(client.phone),
                    "notes" to client.notes.trim().take(500),
                    "active" to client.active,
                    "newClient" to false,
                    "trainingType" to safeTrainingType,
                    "monthlyFeeEur" to safeMonthlyFee,
                    "fidelizacaoMonths" to (if (client.fidelizacaoMonths in listOf(1, 6, 12)) client.fidelizacaoMonths else 0),
                    "fidelizacaoStartMillis" to client.fidelizacaoStartMillis.coerceAtLeast(0L),
                    "weeklySessionLimit" to client.weeklySessionLimit.coerceIn(0, 21),
                    "birthDate" to cleanBirth,
                    "weeklyGoalSessions" to client.weeklyGoalSessions.coerceIn(0, 14),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun setClientActive(client: ClientRecord, active: Boolean): Result<Unit> {
        return updateClient(client.copy(active = active))
    }

    suspend fun deleteClientAccount(clientId: String): Result<Unit> {
        var path = "users/unknown/clients/$clientId"
        return try {
            val uid = requireUserId()
            require(clientId.isNotBlank())
            val userRef = userDoc(uid)
            val clientDocRef = userRef.collection("clients").document(clientId)
            path = clientDocRef.path

            val refsToDelete = mutableListOf<com.google.firebase.firestore.DocumentReference>()
            val clientScopedCollections = listOf(
                "bookings",
                "week_responses",
                "waitlist_entries",
                "payments",
                "fidelizacoes",
                "workout_load_logs",
                "workout_feedback",
                "announcement_reads",
                "physical_assessments",
                "pt_notifications",
                "portal_members"
            )
            for (colName in clientScopedCollections) {
                try {
                    val snap = userRef.collection(colName)
                        .whereEqualTo("clientId", clientId)
                        .get()
                        .await()
                    snap.documents.forEach { refsToDelete.add(it.reference) }
                } catch (_: Exception) {
                    // Ignore optional/empty subcollections
                }
            }

            try {
                val plansSnap = userRef.collection("workout_plans")
                    .whereEqualTo("clientId", clientId)
                    .get()
                    .await()
                plansSnap.documents.forEach { refsToDelete.add(it.reference) }
                // One query per group of plans: without an index each query reads every item.
                plansSnap.documents.map { it.id }.chunked(30).forEach { chunk ->
                    try {
                        val itemsSnap = userRef.collection("workout_plan_items")
                            .whereIn("planId", chunk)
                            .get()
                            .await()
                        itemsSnap.documents.forEach { refsToDelete.add(it.reference) }
                    } catch (_: Exception) {
                        // Ignore
                    }
                }
            } catch (_: Exception) {
                // Ignore
            }

            refsToDelete.add(clientDocRef)

            refsToDelete.chunked(400).forEach { chunk ->
                val batch = db.batch()
                chunk.forEach { ref -> batch.delete(ref) }
                batch.commit().await()
            }
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            Result.failure(e)
        }
    }

    suspend fun updateClientFixedSlots(clientId: String, fixedSlots: List<String>): Result<Unit> {
        var path = "users/unknown/clients/$clientId"
        return try {
            val uid = requireUserId()
            require(clientId.isNotBlank())
            val docRef = userDoc(uid).collection("clients").document(clientId)
            path = docRef.path
            docRef.update(
                mapOf(
                    "fixedSlots" to SeedCatalog.normalizeFixedSlots(fixedSlots),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun applyFixedSchedulesForWeek(
        targetWeek: TrainingWeekRecord,
        clients: List<ClientRecord>,
        existingSessions: List<TrainingSessionRecord>,
        existingBookings: List<BookingRecord>,
        weekResponses: List<WeekResponseRecord>,
        onlyClientId: String? = null
    ): Result<Pair<Int, Int>> = try {
        val uid = requireUserId()
        val unavailableClientIds = weekResponses
            .filter { it.weekKey == targetWeek.weekKey && it.status == "UNAVAILABLE" }
            .map { it.clientId }
            .toSet()

        val targetClients = clients.filter { client ->
            client.active &&
                (onlyClientId == null || client.id == onlyClientId) &&
                client.id !in unavailableClientIds &&
                SeedCatalog.normalizeFixedSlots(client.fixedSlots).isNotEmpty()
        }

        if (targetClients.isEmpty()) {
            Result.success(0 to 0)
        } else {
            val sessionInfoBySlotKey = mutableMapOf<String, Pair<String, Long>>()
            existingSessions
                .filter { it.weekKey == targetWeek.weekKey }
                .forEach { s ->
                    val key = "${s.dayOfWeek}|${s.timeLabel}|${s.isPtOnlyPersonalSession()}"
                    if (!sessionInfoBySlotKey.containsKey(key)) {
                        sessionInfoBySlotKey[key] = s.id to s.startMillis
                    }
                }

            val existingBookingKeys = existingBookings
                .filter { it.weekKey == targetWeek.weekKey }
                .map { "${it.clientId}|${it.sessionId}" }
                .toMutableSet()

            val pendingOps = mutableListOf<Pair<com.google.firebase.firestore.DocumentReference, Map<String, Any>>>()
            val now = System.currentTimeMillis()
            var createdSessions = 0
            var createdBookings = 0

            for (client in targetClients) {
                val isPersonalClient = client.trainingType == "PERSONALIZADO"
                val slots = SeedCatalog.normalizeFixedSlots(client.fixedSlots)
                for (rawSlot in slots) {
                    val parsed = SeedCatalog.parseFixedSlot(rawSlot) ?: continue
                    val slotLookupKey = "${parsed.key}|$isPersonalClient"
                    val existingEntry = sessionInfoBySlotKey[slotLookupKey]
                    val sessionId: String
                    if (existingEntry != null) {
                        if (existingEntry.second > 0L && existingEntry.second <= now) continue
                        sessionId = existingEntry.first
                    } else {
                        val s = SeedCatalog.createSession(
                            userId = uid,
                            weekKey = targetWeek.weekKey,
                            mondayMillis = targetWeek.startDateMillis,
                            dayOfWeek = parsed.dayOfWeek,
                            hour = parsed.hour,
                            minute = parsed.minute,
                            durationMinutes = 60,
                            capacity = if (isPersonalClient) 1 else 6,
                            note = if (isPersonalClient) "Horário Fixo · Personalizado" else "Horário Fixo"
                        )
                        if (s.startMillis > 0L && s.startMillis <= now) continue
                        val sessionRef = userDoc(uid).collection("sessions").document()
                        pendingOps.add(
                            sessionRef to mapOf(
                                "userId" to uid,
                                "weekKey" to s.weekKey,
                                "dayOfWeek" to s.dayOfWeek,
                                "dateLabel" to s.dateLabel,
                                "timeLabel" to s.timeLabel,
                                "durationMinutes" to s.durationMinutes,
                                "capacity" to s.capacity,
                                "note" to s.note,
                                "startMillis" to s.startMillis,
                                "ptPrivatePersonal" to isPersonalClient,
                                "bookedCount" to 0,
                                "createdAt" to FieldValue.serverTimestamp(),
                                "updatedAt" to FieldValue.serverTimestamp()
                            )
                        )
                        sessionId = sessionRef.id
                        sessionInfoBySlotKey[slotLookupKey] = sessionId to s.startMillis
                        createdSessions++
                    }

                    val bookingKey = "${client.id}|$sessionId"
                    if (bookingKey in existingBookingKeys) continue
                    existingBookingKeys.add(bookingKey)

                    val bookingRef = userDoc(uid).collection("bookings").document()
                    pendingOps.add(
                        bookingRef to mapOf(
                            "userId" to uid,
                            "sessionId" to sessionId,
                            "weekKey" to targetWeek.weekKey,
                            "clientId" to client.id,
                            "status" to BookingStatus.PENDING.name,
                            "attendanceStatus" to "PENDING",
                            "requestedAtMillis" to now,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                    createdBookings++
                }
            }

            pendingOps.chunked(400).forEach { chunk ->
                val batch = db.batch()
                chunk.forEach { (ref, payload) -> batch.set(ref, payload) }
                batch.commit().await()
            }

            Result.success(createdBookings to createdSessions)
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/bookings")
        Result.failure(e)
    }

    suspend fun importClientsCsv(rawText: String, existingClients: List<ClientRecord>): Result<ImportResult> = try {
        val uid = requireUserId()
        val existingPhones = existingClients.mapNotNull { it.phone.takeIf { p -> p.isNotBlank() } }.toMutableSet()
        val existingNoPhoneNames = existingClients
            .filter { it.phone.isBlank() }
            .map { it.name.trim().lowercase() }
            .toMutableSet()
        var added = 0
        var ignored = 0
        val errors = mutableListOf<String>()
        val lines = rawText.lines().map { it.trim() }.filter { it.isNotEmpty() }
        val batch = db.batch()

        for ((index, line) in lines.withIndex()) {
            val lower = line.lowercase()
            if (index == 0 && (lower == "nome" || (lower.contains("nome") && lower.contains("telem")))) continue
            val delimiter = if (line.contains(';')) ';' else ','
            val parts = line.split(delimiter).map { it.trim() }
            val name = parts.getOrNull(0).orEmpty().take(100)
            if (name.isBlank()) {
                errors.add("Linha ${index + 1}: nome em falta")
                continue
            }
            val rawPhone = parts.getOrNull(1).orEmpty().trim()
            val phone = if (rawPhone.isNotBlank()) normalizePortuguesePhone(rawPhone) else ""
            if (rawPhone.isNotBlank() && (phone.length != 9 || (!phone.startsWith("9") && !phone.startsWith("2")))) {
                errors.add("Linha ${index + 1}: telemóvel inválido ($rawPhone)")
                continue
            }
            if (phone.isNotBlank()) {
                if (phone in existingPhones) {
                    ignored++
                    continue
                }
                existingPhones.add(phone)
            } else {
                val key = name.lowercase()
                if (key in existingNoPhoneNames) {
                    ignored++
                    continue
                }
                existingNoPhoneNames.add(key)
            }
            val docRef = userDoc(uid).collection("clients").document()
            batch.set(
                docRef,
                mapOf(
                    "userId" to uid,
                    "name" to name,
                    "phone" to phone,
                    "notes" to "",
                    "active" to true,
                    "newClient" to false,
                    "trainingType" to "GRUPO",
                    "monthlyFeeEur" to 0.0,
                    "fidelizacaoMonths" to 0,
                    "fidelizacaoStartMillis" to 0L,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
            added++
        }
        if (added > 0) batch.commit().await()
        Result.success(ImportResult(added, ignored, errors))
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/${auth.currentUser?.uid}/clients")
        Result.failure(e)
    }

    // --- Weeks & Sessions ---
    suspend fun ensureWeekExists(mondayMillis: Long): Result<TrainingWeekRecord> {
        var path = "users/unknown/weeks"
        return try {
            val uid = requireUserId()
            val cal = Calendar.getInstance().apply { timeInMillis = mondayMillis }
            val key = SeedCatalog.formatWeekKey(cal)
            val label = SeedCatalog.formatWeekRangeLabel(cal)
            val docRef = userDoc(uid).collection("weeks").document(key)
            path = docRef.path
            val snap = docRef.get().await()
            if (!snap.exists()) {
                docRef.set(
                    mapOf(
                        "userId" to uid,
                        "weekKey" to key,
                        "label" to label,
                        "startDateMillis" to mondayMillis,
                        "published" to false,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            }
            val rawDayTypes = (snap.get("dayWorkoutTypes") as? Map<*, *>)
                ?.entries
                ?.mapNotNull { (k, v) ->
                    val ks = k?.toString()?.trim().orEmpty()
                    val vs = v?.toString()?.trim().orEmpty().take(60)
                    if (ks in setOf("1", "2", "3", "4", "5", "6", "7") && vs.isNotBlank()) ks to vs else null
                }
                ?.toMap()
                ?: emptyMap()
            Result.success(
                TrainingWeekRecord(
                    id = key,
                    userId = uid,
                    weekKey = key,
                    label = label,
                    startDateMillis = mondayMillis,
                    published = snap.getBoolean("published") ?: false,
                    showDayWorkoutTypes = snap.getBoolean("showDayWorkoutTypes") ?: false,
                    dayWorkoutTypes = rawDayTypes
                )
            )
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, path)
            Result.failure(e)
        }
    }

    suspend fun setWeekPublished(week: TrainingWeekRecord, published: Boolean): Result<Unit> {
        var path = "users/unknown/weeks/${week.weekKey}"
        return try {
            val uid = requireUserId()
            val docRef = userDoc(uid).collection("weeks").document(week.weekKey)
            path = docRef.path
            docRef.update(mapOf("published" to published, "updatedAt" to FieldValue.serverTimestamp())).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateWeekDayWorkoutTypes(
        weekKey: String,
        showDayWorkoutTypes: Boolean,
        dayWorkoutTypes: Map<String, String>
    ): Result<Unit> {
        var path = "users/unknown/weeks/$weekKey"
        return try {
            val uid = requireUserId()
            val sanitized = dayWorkoutTypes.entries
                .mapNotNull { (k, v) ->
                    val key = k.trim()
                    val clean = v.trim().take(60)
                    if (key in setOf("1", "2", "3", "4", "5", "6", "7") && clean.isNotBlank()) key to clean else null
                }
                .toMap()
            val docRef = userDoc(uid).collection("weeks").document(weekKey)
            path = docRef.path
            docRef.update(
                mapOf(
                    "showDayWorkoutTypes" to showDayWorkoutTypes,
                    "dayWorkoutTypes" to sanitized,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun updateWeekDayWorkoutTypesForDate(
        mondayMillis: Long,
        showDayWorkoutTypes: Boolean,
        dayWorkoutTypes: Map<String, String>
    ): Result<Unit> {
        return try {
            val week = ensureWeekExists(mondayMillis).getOrThrow()
            updateWeekDayWorkoutTypes(week.weekKey, showDayWorkoutTypes, dayWorkoutTypes)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    suspend fun createSessions(
        week: TrainingWeekRecord,
        selectedDays: Set<Int>,
        hour: Int,
        minute: Int,
        durationMinutes: Int,
        capacity: Int,
        note: String,
        ptPrivatePersonal: Boolean = false
    ): Result<Unit> = try {
        val uid = requireUserId()
        val effectivePrivate = shouldBePtPrivatePersonal(ptPrivatePersonal, capacity, note)
        val batch = db.batch()
        selectedDays.sorted().forEach { day ->
            val s = SeedCatalog.createSession(uid, week.weekKey, week.startDateMillis, day, hour, minute, durationMinutes, capacity, note.trim().take(200))
            val docRef = userDoc(uid).collection("sessions").document()
            batch.set(
                docRef,
                mapOf(
                    "userId" to uid,
                    "weekKey" to s.weekKey,
                    "dayOfWeek" to s.dayOfWeek,
                    "dateLabel" to s.dateLabel,
                    "timeLabel" to s.timeLabel,
                    "durationMinutes" to s.durationMinutes,
                    "capacity" to s.capacity,
                    "note" to s.note,
                    "startMillis" to s.startMillis,
                    "ptPrivatePersonal" to effectivePrivate,
                    "bookedCount" to 0,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/sessions")
        Result.failure(e)
    }

    suspend fun updateSession(session: TrainingSessionRecord): Result<Unit> {
        var path = "users/unknown/sessions/${session.id}"
        return try {
            val uid = requireUserId()
            val docRef = userDoc(uid).collection("sessions").document(session.id)
            path = docRef.path
            val safeCapacity = session.capacity.coerceIn(1, 100)
            val safeNote = session.note.trim().take(200)
            val effectivePrivate = shouldBePtPrivatePersonal(session.ptPrivatePersonal, safeCapacity, safeNote)
            docRef.update(
                mapOf(
                    "timeLabel" to session.timeLabel.take(20),
                    "durationMinutes" to session.durationMinutes.coerceIn(10, 300),
                    "capacity" to safeCapacity,
                    "note" to safeNote,
                    "startMillis" to session.startMillis,
                    "ptPrivatePersonal" to effectivePrivate,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.UPDATE, path)
            Result.failure(e)
        }
    }

    suspend fun deleteSession(
        sessionId: String,
        relatedBookings: List<BookingRecord>,
        @Suppress("UNUSED_PARAMETER") session: TrainingSessionRecord? = null
    ): Result<Unit> = try {
        val uid = requireUserId()
        val batch = db.batch()
        relatedBookings.filter { it.sessionId == sessionId }.forEach { b ->
            batch.delete(userDoc(uid).collection("bookings").document(b.id))
        }
        batch.delete(userDoc(uid).collection("sessions").document(sessionId))
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/sessions/$sessionId")
        Result.failure(e)
    }

    data class DuplicateWeekResult(
        val createdSessions: List<TrainingSessionRecord>,
        val createdBookings: List<BookingRecord>
    )

    suspend fun duplicatePreviousWeek(
        targetWeek: TrainingWeekRecord,
        prevSessions: List<TrainingSessionRecord>,
        existingTargetSessions: List<TrainingSessionRecord>,
        prevBookings: List<BookingRecord> = emptyList(),
        existingTargetBookings: List<BookingRecord> = emptyList()
    ): Result<DuplicateWeekResult> = try {
        val uid = requireUserId()
        val batch = db.batch()
        val createdSessions = mutableListOf<TrainingSessionRecord>()
        val createdBookings = mutableListOf<BookingRecord>()

        val targetSessionByKey = mutableMapOf<String, TrainingSessionRecord>()
        existingTargetSessions.forEach { s ->
            val key = "${s.dayOfWeek}|${s.timeLabel}|${s.isPtOnlyPersonalSession()}"
            targetSessionByKey.putIfAbsent(key, s)
        }
        val existingBookingKeys = existingTargetBookings
            .filter { it.status != BookingStatus.CANCELLED.name }
            .map { "${it.sessionId}|${it.clientId}" }
            .toMutableSet()

        var writeCount = 0
        val existingSessionIncrement = mutableMapOf<String, Int>()
        prevSessions.forEach { prev ->
            val parts = prev.timeLabel.split(":")
            val h = parts.getOrNull(0)?.toIntOrNull() ?: 18
            val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
            val isPrivate = prev.isPtOnlyPersonalSession()
            val slotKey = "${prev.dayOfWeek}|${prev.timeLabel}|$isPrivate"
            var targetSession = targetSessionByKey[slotKey]
            val isNewSession = targetSession == null

            val activePrevBookings = if (isPrivate) {
                prevBookings.filter { it.sessionId == prev.id && it.status != BookingStatus.CANCELLED.name }
            } else emptyList()

            if (targetSession == null) {
                val s = SeedCatalog.createSession(
                    uid,
                    targetWeek.weekKey,
                    targetWeek.startDateMillis,
                    prev.dayOfWeek,
                    h,
                    m,
                    prev.durationMinutes,
                    prev.capacity,
                    prev.note
                )
                val ref = userDoc(uid).collection("sessions").document()
                val newPrivateCount = activePrevBookings.count { prevB ->
                    "${ref.id}|${prevB.clientId}" !in existingBookingKeys
                }
                batch.set(
                    ref,
                    mapOf(
                        "userId" to uid,
                        "weekKey" to s.weekKey,
                        "dayOfWeek" to s.dayOfWeek,
                        "dateLabel" to s.dateLabel,
                        "timeLabel" to s.timeLabel,
                        "durationMinutes" to s.durationMinutes,
                        "capacity" to s.capacity,
                        "note" to s.note,
                        "startMillis" to s.startMillis,
                        "ptPrivatePersonal" to isPrivate,
                        "bookedCount" to newPrivateCount,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
                targetSession = s.copy(id = ref.id, ptPrivatePersonal = isPrivate, bookedCount = newPrivateCount)
                createdSessions.add(targetSession)
                targetSessionByKey[slotKey] = targetSession
                writeCount++
            }

            if (isPrivate) {
                var addedForExisting = 0
                activePrevBookings.forEach { prevB ->
                    val bkKey = "${targetSession.id}|${prevB.clientId}"
                    if (existingBookingKeys.add(bkKey)) {
                        val bRef = userDoc(uid).collection("bookings").document()
                        val nowMs = System.currentTimeMillis()
                        batch.set(
                            bRef,
                            mapOf(
                                "userId" to uid,
                                "sessionId" to targetSession.id,
                                "weekKey" to targetWeek.weekKey,
                                "clientId" to prevB.clientId,
                                "status" to BookingStatus.CONFIRMED.name,
                                "attendanceStatus" to "",
                                "requestedAtMillis" to nowMs,
                                "createdAt" to FieldValue.serverTimestamp(),
                                "updatedAt" to FieldValue.serverTimestamp()
                            )
                        )
                        createdBookings.add(
                            BookingRecord(
                                id = bRef.id,
                                userId = uid,
                                sessionId = targetSession.id,
                                weekKey = targetWeek.weekKey,
                                clientId = prevB.clientId,
                                status = BookingStatus.CONFIRMED.name,
                                attendanceStatus = "",
                                requestedAtMillis = nowMs
                            )
                        )
                        addedForExisting++
                        writeCount++
                    }
                }
                if (!isNewSession && addedForExisting > 0) {
                    existingSessionIncrement[targetSession.id] = (existingSessionIncrement[targetSession.id] ?: 0) + addedForExisting
                }
            }
        }
        existingSessionIncrement.forEach { (sid, delta) ->
            batch.update(
                userDoc(uid).collection("sessions").document(sid),
                mapOf(
                    "bookedCount" to FieldValue.increment(delta.toLong()),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        if (writeCount > 0) batch.commit().await()
        Result.success(DuplicateWeekResult(createdSessions, createdBookings))
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/sessions")
        Result.failure(e)
    }

    suspend fun createPrivatePersonalSessionAndBooking(
        clientId: String,
        dateMillis: Long,
        hour: Int,
        minute: Int,
        durationMinutes: Int,
        note: String
    ): Result<Unit> = try {
        val uid = requireUserId()
        val targetCal = Calendar.getInstance().apply {
            timeInMillis = dateMillis
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }
        val dow = targetCal.get(Calendar.DAY_OF_WEEK)
        val isoDay = if (dow == Calendar.SUNDAY) 7 else dow - 1
        val mondayCal = (targetCal.clone() as Calendar).apply {
            add(Calendar.DAY_OF_YEAR, -(isoDay - 1))
        }
        val week = ensureWeekExists(mondayCal.timeInMillis).getOrThrow()
        val safeHour = hour.coerceIn(0, 23)
        val safeMinute = minute.coerceIn(0, 59)
        val safeDuration = durationMinutes.coerceIn(15, 240)
        val cleanNote = note.trim().take(200).ifBlank { "Treino Personalizado (Privado PT)" }

        val s = SeedCatalog.createSession(
            userId = uid,
            weekKey = week.weekKey,
            mondayMillis = week.startDateMillis,
            dayOfWeek = isoDay,
            hour = safeHour,
            minute = safeMinute,
            durationMinutes = safeDuration,
            capacity = 1,
            note = cleanNote
        )

        val sessionRef = userDoc(uid).collection("sessions").document()
        val bookingRef = userDoc(uid).collection("bookings").document()
        val batch = db.batch()
        batch.set(
            sessionRef,
            mapOf(
                "userId" to uid,
                "weekKey" to s.weekKey,
                "dayOfWeek" to s.dayOfWeek,
                "dateLabel" to s.dateLabel,
                "timeLabel" to s.timeLabel,
                "durationMinutes" to s.durationMinutes,
                "capacity" to 1,
                "note" to s.note,
                "startMillis" to s.startMillis,
                "ptPrivatePersonal" to true,
                "bookedCount" to 1,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.set(
            bookingRef,
            mapOf(
                "userId" to uid,
                "sessionId" to sessionRef.id,
                "weekKey" to week.weekKey,
                "clientId" to clientId,
                "status" to BookingStatus.CONFIRMED.name,
                "attendanceStatus" to "",
                "requestedAtMillis" to System.currentTimeMillis(),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/sessions")
        Result.failure(e)
    }

    // --- Bookings & Confirmations ---
    suspend fun addManualBooking(sessionId: String, weekKey: String, clientId: String): Result<Unit> = try {
        val uid = requireUserId()
        val batch = db.batch()
        val respRef = userDoc(uid).collection("week_responses").document("${weekKey}_$clientId")
        batch.delete(respRef)
        val bkRef = userDoc(uid).collection("bookings").document()
        batch.set(
            bkRef,
            mapOf(
                "userId" to uid,
                "sessionId" to sessionId,
                "weekKey" to weekKey,
                "clientId" to clientId,
                "status" to BookingStatus.CONFIRMED.name,
                "requestedAtMillis" to System.currentTimeMillis(),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.update(
            userDoc(uid).collection("sessions").document(sessionId),
            mapOf(
                "bookedCount" to FieldValue.increment(1L),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/bookings")
        Result.failure(e)
    }

    suspend fun removeBooking(
        bookingId: String,
        booking: BookingRecord? = null,
        session: TrainingSessionRecord? = null
    ): Result<Unit> = try {
        val uid = requireUserId()
        val batch = db.batch()
        batch.delete(userDoc(uid).collection("bookings").document(bookingId))
        if (booking?.status == BookingStatus.CONFIRMED.name && booking.sessionId.isNotBlank()) {
            val cur = session?.bookedCount
            if (cur != null && cur > 0) {
                batch.update(
                    userDoc(uid).collection("sessions").document(booking.sessionId),
                    mapOf(
                        "bookedCount" to maxOf(0, cur - 1),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            }
        }
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/bookings/$bookingId")
        Result.failure(e)
    }

    suspend fun confirmClientBookings(
        bookings: List<BookingRecord>,
        @Suppress("UNUSED_PARAMETER") sessionsById: Map<String, TrainingSessionRecord> = emptyMap()
    ): Result<Unit> = try {
        val uid = requireUserId()
        val batch = db.batch()
        val confirmedDeltaBySession = mutableMapOf<String, Int>()
        bookings.forEach { b ->
            val ref = userDoc(uid).collection("bookings").document(b.id)
            if (b.status == BookingStatus.CANCELLED.name) {
                batch.delete(ref)
            } else {
                batch.update(ref, mapOf("status" to BookingStatus.CONFIRMED.name, "updatedAt" to FieldValue.serverTimestamp()))
                if (b.status != BookingStatus.CONFIRMED.name && b.sessionId.isNotBlank()) {
                    confirmedDeltaBySession[b.sessionId] = (confirmedDeltaBySession[b.sessionId] ?: 0) + 1
                }
            }
        }
        confirmedDeltaBySession.forEach { (sid, delta) ->
            batch.update(
                userDoc(uid).collection("sessions").document(sid),
                mapOf(
                    "bookedCount" to FieldValue.increment(delta.toLong()),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/bookings")
        Result.failure(e)
    }

    suspend fun restoreBookings(
        snapshots: List<BookingRecord>,
        sessionsById: Map<String, TrainingSessionRecord> = emptyMap()
    ): Result<Unit> = try {
        val uid = requireUserId()
        val batch = db.batch()
        val decrementBySession = mutableMapOf<String, Int>()
        snapshots.forEach { b ->
            val ref = userDoc(uid).collection("bookings").document(b.id.ifBlank { userDoc(uid).collection("bookings").document().id })
            if (b.status == BookingStatus.CANCELLED.name) {
                batch.set(
                    ref,
                    mapOf(
                        "userId" to uid,
                        "sessionId" to b.sessionId,
                        "weekKey" to b.weekKey,
                        "clientId" to b.clientId,
                        "status" to b.status,
                        "requestedAtMillis" to b.requestedAtMillis,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            } else {
                batch.update(ref, mapOf("status" to b.status, "updatedAt" to FieldValue.serverTimestamp()))
                if (b.status != BookingStatus.CONFIRMED.name && b.sessionId.isNotBlank()) {
                    decrementBySession[b.sessionId] = (decrementBySession[b.sessionId] ?: 0) + 1
                }
            }
        }
        decrementBySession.forEach { (sid, delta) ->
            val cur = sessionsById[sid]?.bookedCount
            if (cur != null && cur > 0) {
                batch.update(
                    userDoc(uid).collection("sessions").document(sid),
                    mapOf(
                        "bookedCount" to maxOf(0, cur - delta),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            }
        }
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/bookings")
        Result.failure(e)
    }

    suspend fun moveBookingToSession(
        booking: BookingRecord,
        newSessionId: String,
        oldSession: TrainingSessionRecord? = null
    ): Result<Unit> = try {
        val uid = requireUserId()
        val batch = db.batch()
        batch.update(
            userDoc(uid).collection("bookings").document(booking.id),
            mapOf(
                "sessionId" to newSessionId,
                "status" to BookingStatus.CONFIRMED.name,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        if (booking.sessionId != newSessionId) {
            if (booking.status == BookingStatus.CONFIRMED.name && booking.sessionId.isNotBlank()) {
                val cur = oldSession?.bookedCount
                if (cur != null && cur > 0) {
                    batch.update(
                        userDoc(uid).collection("sessions").document(booking.sessionId),
                        mapOf(
                            "bookedCount" to maxOf(0, cur - 1),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }
            }
            batch.update(
                userDoc(uid).collection("sessions").document(newSessionId),
                mapOf(
                    "bookedCount" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        } else if (booking.status != BookingStatus.CONFIRMED.name) {
            batch.update(
                userDoc(uid).collection("sessions").document(newSessionId),
                mapOf(
                    "bookedCount" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/bookings/${booking.id}")
        Result.failure(e)
    }

    suspend fun swapBookingToSession(
        booking: BookingRecord,
        newSession: TrainingSessionRecord,
        oldSession: TrainingSessionRecord? = null
    ): Result<Unit> = try {
        val uid = requireUserId()
        val batch = db.batch()
        if (booking.weekKey == newSession.weekKey) {
            batch.update(
                userDoc(uid).collection("bookings").document(booking.id),
                mapOf(
                    "sessionId" to newSession.id,
                    "status" to BookingStatus.CONFIRMED.name,
                    "attendanceStatus" to "",
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        } else {
            batch.delete(userDoc(uid).collection("bookings").document(booking.id))
            batch.delete(
                userDoc(uid).collection("week_responses")
                    .document("${newSession.weekKey}_${booking.clientId}")
            )
            val newRef = userDoc(uid).collection("bookings").document()
            batch.set(
                newRef,
                mapOf(
                    "userId" to uid,
                    "sessionId" to newSession.id,
                    "weekKey" to newSession.weekKey,
                    "clientId" to booking.clientId,
                    "status" to BookingStatus.CONFIRMED.name,
                    "requestedAtMillis" to System.currentTimeMillis(),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        if (booking.sessionId != newSession.id) {
            if (booking.status == BookingStatus.CONFIRMED.name && booking.sessionId.isNotBlank()) {
                val cur = oldSession?.bookedCount
                if (cur != null && cur > 0) {
                    batch.update(
                        userDoc(uid).collection("sessions").document(booking.sessionId),
                        mapOf(
                            "bookedCount" to maxOf(0, cur - 1),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }
            }
            batch.update(
                userDoc(uid).collection("sessions").document(newSession.id),
                mapOf(
                    "bookedCount" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        } else if (booking.status != BookingStatus.CONFIRMED.name) {
            batch.update(
                userDoc(uid).collection("sessions").document(newSession.id),
                mapOf(
                    "bookedCount" to FieldValue.increment(1L),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/bookings/${booking.id}")
        Result.failure(e)
    }

    suspend fun setBookingAttendance(bookingId: String, attendanceStatus: String): Result<Unit> = try {
        val uid = requireUserId()
        val safeStatus = when (attendanceStatus) {
            "PRESENT", "ABSENT", "PENDING" -> attendanceStatus
            else -> ""
        }
        userDoc(uid).collection("bookings").document(bookingId)
            .update(
                mapOf(
                    "attendanceStatus" to safeStatus,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/bookings/$bookingId")
        Result.failure(e)
    }

    suspend fun submitStudentBookings(
        weekKey: String,
        clientId: String,
        selectedSessionIds: Set<String>,
        existingBookings: List<BookingRecord>,
        visibleSessionDayById: Map<String, Int> = emptyMap(),
        sessionsById: Map<String, TrainingSessionRecord> = emptyMap()
    ): Result<Unit> {
        val uid = try {
            requireUserId()
        } catch (e: Exception) {
            return Result.failure(e)
        }
        val lockKey = "${uid}_${weekKey}_${clientId}"
        if (!inFlightStudentBookingKeys.add(lockKey)) {
            return Result.failure(IllegalStateException("Marcação já em curso. Aguarda um momento."))
        }

        return try {
            // Block students from ever booking PT-only personalized sessions
            for (sid in selectedSessionIds) {
                val targetSession = sessionsById[sid]
                if (targetSession != null && targetSession.isPtOnlyPersonalSession()) {
                    return Result.failure(IllegalStateException("Este horário é exclusivo de treino personalizado (gerido pelo PT)."))
                }
            }

            // Enforce at most 1 training per day across selected sessions
            if (visibleSessionDayById.isNotEmpty()) {
                val seenDays = mutableSetOf<Int>()
                for (sid in selectedSessionIds) {
                    val day = visibleSessionDayById[sid]
                    if (day != null && !seenDays.add(day)) {
                        return Result.failure(IllegalStateException("Só podes marcar 1 treino por dia."))
                    }
                }
            }

            // Query ONLY this student's bookings to prevent race-condition duplicates without reading colleagues
            val liveById = linkedMapOf<String, BookingRecord>()
            try {
                val liveSnap = userDoc(uid).collection("bookings")
                    .whereEqualTo("clientId", clientId)
                    .get()
                    .await()
                liveSnap.documents.forEach { doc ->
                    val bWeekKey = doc.getString("weekKey").orEmpty()
                    val bClientId = doc.getString("clientId").orEmpty()
                    val bSessionId = doc.getString("sessionId").orEmpty()
                    val bStatus = doc.getString("status") ?: BookingStatus.PENDING.name
                    if (bWeekKey != weekKey || bClientId != clientId || bStatus == BookingStatus.CANCELLED.name) return@forEach
                    if (visibleSessionDayById.isNotEmpty() && bSessionId !in visibleSessionDayById) {
                        return@forEach
                    }
                    liveById[doc.id] = BookingRecord(
                        id = doc.id,
                        userId = uid,
                        sessionId = bSessionId,
                        weekKey = bWeekKey,
                        clientId = bClientId,
                        status = bStatus,
                        attendanceStatus = doc.getString("attendanceStatus").orEmpty(),
                        requestedAtMillis = doc.getLong("requestedAtMillis") ?: 0L
                    )
                }
            } catch (_: Exception) {
                // Fallback to caller-provided existing bookings if query fails
            }

            existingBookings.forEach { b ->
                if (b.status == BookingStatus.CANCELLED.name) return@forEach
                if (visibleSessionDayById.isNotEmpty() && b.sessionId !in visibleSessionDayById) return@forEach
                if (b.id !in liveById) {
                    liveById[b.id] = b
                }
            }

            // Prefer keeping CONFIRMED bookings first if legacy duplicates exist for the same session
            val activeExisting = liveById.values.sortedWith(
                compareBy<BookingRecord> { if (it.status == BookingStatus.CONFIRMED.name) 0 else 1 }
                    .thenBy { it.requestedAtMillis }
            )

            val batch = db.batch()
            batch.delete(userDoc(uid).collection("week_responses").document("${weekKey}_$clientId"))
            val hadConfirmed = activeExisting.any {
                it.status == BookingStatus.CONFIRMED.name || it.status == BookingStatus.ALTERED.name
            }
            val now = System.currentTimeMillis()
            val confirmedDecrementBySession = mutableMapOf<String, Int>()

            if (selectedSessionIds.isEmpty()) {
                if (hadConfirmed) {
                    val cancelledSessions = mutableSetOf<String>()
                    activeExisting.forEach { b ->
                        if (b.status == BookingStatus.CONFIRMED.name && b.sessionId.isNotBlank()) {
                            confirmedDecrementBySession[b.sessionId] = (confirmedDecrementBySession[b.sessionId] ?: 0) + 1
                        }
                        if (!cancelledSessions.add(b.sessionId)) {
                            batch.delete(userDoc(uid).collection("bookings").document(b.id))
                        } else {
                            batch.update(
                                userDoc(uid).collection("bookings").document(b.id),
                                mapOf(
                                    "status" to BookingStatus.CANCELLED.name,
                                    "requestedAtMillis" to now,
                                    "updatedAt" to FieldValue.serverTimestamp()
                                )
                            )
                        }
                    }
                } else {
                    activeExisting.forEach { b ->
                        batch.delete(userDoc(uid).collection("bookings").document(b.id))
                    }
                }
            } else {
                val newStatus = if (hadConfirmed) BookingStatus.ALTERED.name else BookingStatus.PENDING.name
                val keptSessionIds = mutableSetOf<String>()

                activeExisting.forEach { b ->
                    if (b.sessionId !in selectedSessionIds || !keptSessionIds.add(b.sessionId)) {
                        // Delete unselected bookings AND any duplicate docs for the same sessionId
                        batch.delete(userDoc(uid).collection("bookings").document(b.id))
                        if (b.status == BookingStatus.CONFIRMED.name && b.sessionId.isNotBlank()) {
                            confirmedDecrementBySession[b.sessionId] = (confirmedDecrementBySession[b.sessionId] ?: 0) + 1
                        }
                    }
                }

                val addedSessionIds = selectedSessionIds.filter { it !in keptSessionIds }

                addedSessionIds.forEach { sessionId ->
                    val ref = userDoc(uid).collection("bookings").document()
                    batch.set(
                        ref,
                        mapOf(
                            "userId" to uid,
                            "sessionId" to sessionId,
                            "weekKey" to weekKey,
                            "clientId" to clientId,
                            "status" to newStatus,
                            "requestedAtMillis" to now,
                            "createdAt" to FieldValue.serverTimestamp(),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }
            }
            confirmedDecrementBySession.forEach { (sid, delta) ->
                val cur = sessionsById[sid]?.bookedCount
                if (cur != null && cur > 0) {
                    batch.update(
                        userDoc(uid).collection("sessions").document(sid),
                        mapOf(
                            "bookedCount" to maxOf(0, cur - delta),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }
            }
            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/bookings")
            Result.failure(e)
        } finally {
            inFlightStudentBookingKeys.remove(lockKey)
        }
    }

    suspend fun upsertWeekResponse(
        weekKey: String,
        clientId: String,
        status: String,
        existingBookings: List<BookingRecord> = emptyList(),
        sessionsById: Map<String, TrainingSessionRecord> = emptyMap()
    ): Result<Unit> = try {
        val uid = requireUserId()
        val batch = db.batch()
        if (status == "UNAVAILABLE") {
            val decrementBySession = mutableMapOf<String, Int>()
            existingBookings.forEach { b ->
                batch.delete(userDoc(uid).collection("bookings").document(b.id))
                if (b.status == BookingStatus.CONFIRMED.name && b.sessionId.isNotBlank()) {
                    decrementBySession[b.sessionId] = (decrementBySession[b.sessionId] ?: 0) + 1
                }
            }
            decrementBySession.forEach { (sid, delta) ->
                val cur = sessionsById[sid]?.bookedCount
                if (cur != null && cur > 0) {
                    batch.update(
                        userDoc(uid).collection("sessions").document(sid),
                        mapOf(
                            "bookedCount" to maxOf(0, cur - delta),
                            "updatedAt" to FieldValue.serverTimestamp()
                        )
                    )
                }
            }
        }
        val docId = "${weekKey}_$clientId"
        val ref = userDoc(uid).collection("week_responses").document(docId)
        val snap = ref.get().await()
        if (snap.exists()) {
            batch.update(ref, mapOf("status" to status, "updatedAt" to FieldValue.serverTimestamp()))
        } else {
            batch.set(
                ref,
                mapOf(
                    "userId" to uid,
                    "weekKey" to weekKey,
                    "clientId" to clientId,
                    "status" to status,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/week_responses")
        Result.failure(e)
    }

    // --- Payments ---
    private fun computeFidelizacaoStartMillisForMonth(monthYear: String, fallbackMillis: Long): Long {
        val nowCal = Calendar.getInstance().apply { timeInMillis = fallbackMillis }
        val currentKey = String.format(
            java.util.Locale.US,
            "%04d-%02d",
            nowCal.get(Calendar.YEAR),
            nowCal.get(Calendar.MONTH) + 1
        )
        if (monthYear.isBlank() || monthYear == currentKey) return fallbackMillis
        val parts = monthYear.split("-")
        val y = parts.getOrNull(0)?.toIntOrNull() ?: nowCal.get(Calendar.YEAR)
        val mIdx = ((parts.getOrNull(1)?.toIntOrNull() ?: (nowCal.get(Calendar.MONTH) + 1)) - 1).coerceIn(0, 11)
        return Calendar.getInstance().apply {
            set(Calendar.YEAR, y)
            set(Calendar.MONTH, mIdx)
            set(Calendar.DAY_OF_MONTH, 1)
            set(Calendar.HOUR_OF_DAY, 9)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
    }

    suspend fun recordPayment(
        clientId: String,
        monthYear: String,
        monthLabel: String,
        amountEur: Double,
        note: String,
        durationMonths: Int = 1,
        seguroEur: Double = 0.0,
        joiaEur: Double = 0.0,
        skipAutoFidelizacao: Boolean = false
    ): Result<Unit> = try {
        val uid = requireUserId()
        val validMethod = SeedCatalog.normalizePaymentMethod(note) ?: "MbWay"
        val monthsCount = if (durationMonths == 6 || durationMonths == 12) durationMonths else 1
        val totalClamped = amountEur.coerceIn(0.0, 100000.0)
        val seguroClamped = seguroEur.coerceIn(0.0, 100000.0)
        val joiaClamped = joiaEur.coerceIn(0.0, 100000.0)

        if (totalClamped <= 0.0 && seguroClamped <= 0.0 && joiaClamped <= 0.0) {
            return Result.success(Unit)
        }

        val now = System.currentTimeMillis()
        val batch = db.batch()

        if (totalClamped > 0.0) {
            val perMonthAmounts = SeedCatalog.splitAmountAcrossMonths(totalClamped, monthsCount)
            val targetMonths = if (monthsCount == 1) {
                listOf(monthYear to monthLabel)
            } else {
                SeedCatalog.buildConsecutiveMonths(monthYear, monthsCount)
            }
            targetMonths.forEachIndexed { idx, (mYear, mLabel) ->
                val installmentNote = if (monthsCount > 1) {
                    "$validMethod · Fidelização ${monthsCount}m (${idx + 1}/$monthsCount · total €${String.format(java.util.Locale.US, "%.2f", totalClamped)})".take(200)
                } else {
                    validMethod
                }
                val ref = userDoc(uid).collection("payments").document()
                batch.set(
                    ref,
                    mapOf(
                        "userId" to uid,
                        "clientId" to clientId,
                        "monthYear" to mYear,
                        "monthLabel" to mLabel,
                        "amountEur" to (perMonthAmounts.getOrNull(idx) ?: (kotlin.math.round((totalClamped / monthsCount) * 100.0) / 100.0)),
                        "paid" to true,
                        "paidAtMillis" to now,
                        "note" to installmentNote,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            }

            if (monthsCount > 1 && !skipAutoFidelizacao) {
                val fidStartMillis = computeFidelizacaoStartMillisForMonth(monthYear, now)
                val endCal = Calendar.getInstance().apply {
                    timeInMillis = fidStartMillis
                    add(Calendar.MONTH, monthsCount)
                }
                val perMonth = totalClamped / monthsCount
                val fidNotes = "Fidelização ${monthsCount}m · Pago €${String.format(java.util.Locale.US, "%.2f", totalClamped)} (€${String.format(java.util.Locale.US, "%.2f", perMonth)}/mês · $validMethod)".take(300)
                val fidRef = userDoc(uid).collection("fidelizacoes").document()
                batch.set(
                    fidRef,
                    mapOf(
                        "userId" to uid,
                        "clientId" to clientId,
                        "durationMonths" to monthsCount,
                        "startDateMillis" to fidStartMillis,
                        "endDateMillis" to endCal.timeInMillis,
                        "notes" to fidNotes,
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                )
            }
        }

        if (seguroClamped > 0.0) {
            val seguroRef = userDoc(uid).collection("payments").document()
            batch.set(
                seguroRef,
                mapOf(
                    "userId" to uid,
                    "clientId" to clientId,
                    "monthYear" to monthYear,
                    "monthLabel" to monthLabel,
                    "amountEur" to (kotlin.math.round(seguroClamped * 100.0) / 100.0),
                    "paid" to true,
                    "paidAtMillis" to now,
                    "note" to "$validMethod · Seguro".take(200),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }

        if (joiaClamped > 0.0) {
            val joiaRef = userDoc(uid).collection("payments").document()
            batch.set(
                joiaRef,
                mapOf(
                    "userId" to uid,
                    "clientId" to clientId,
                    "monthYear" to monthYear,
                    "monthLabel" to monthLabel,
                    "amountEur" to (kotlin.math.round(joiaClamped * 100.0) / 100.0),
                    "paid" to true,
                    "paidAtMillis" to now,
                    "note" to "$validMethod · Jóia de Inscrição".take(200),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }

        batch.commit().await()

        if (totalClamped > 0.0 && monthsCount > 1 && !skipAutoFidelizacao) {
            val fidStartMillis = computeFidelizacaoStartMillisForMonth(monthYear, now)
            try {
                userDoc(uid).collection("clients").document(clientId).update(
                    mapOf(
                        "fidelizacaoMonths" to monthsCount,
                        "fidelizacaoStartMillis" to fidStartMillis,
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                ).await()
            } catch (_: Exception) {
                // Ignore if client document is missing
            }
        }

        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/payments")
        Result.failure(e)
    }

    suspend fun splitPaymentIntoFidelizacao(
        payment: PaymentRecord,
        durationMonths: Int
    ): Result<Unit> = try {
        val uid = requireUserId()
        val monthsCount = if (durationMonths == 12) 12 else 6
        val validMethod = SeedCatalog.normalizePaymentMethod(payment.note) ?: "MbWay"
        val totalClamped = payment.amountEur.coerceIn(0.0, 100000.0)
        val perMonthAmounts = SeedCatalog.splitAmountAcrossMonths(totalClamped, monthsCount)
        val targetMonths = SeedCatalog.buildConsecutiveMonths(payment.monthYear, monthsCount)
        val paidAt = if (payment.paidAtMillis > 0L) payment.paidAtMillis else System.currentTimeMillis()
        val fidStartMillis = computeFidelizacaoStartMillisForMonth(payment.monthYear, paidAt)
        val endCal = Calendar.getInstance().apply {
            timeInMillis = fidStartMillis
            add(Calendar.MONTH, monthsCount)
        }
        val perMonth = totalClamped / monthsCount
        val fidNotes = "Fidelização ${monthsCount}m · Pago €${String.format(java.util.Locale.US, "%.2f", totalClamped)} (€${String.format(java.util.Locale.US, "%.2f", perMonth)}/mês · $validMethod)".take(300)

        val batch = db.batch()
        batch.delete(userDoc(uid).collection("payments").document(payment.id))
        targetMonths.forEachIndexed { idx, (mYear, mLabel) ->
            val installmentNote =
                "$validMethod · Fidelização ${monthsCount}m (${idx + 1}/$monthsCount · total €${String.format(java.util.Locale.US, "%.2f", totalClamped)})".take(200)
            val ref = userDoc(uid).collection("payments").document()
            batch.set(
                ref,
                mapOf(
                    "userId" to uid,
                    "clientId" to payment.clientId,
                    "monthYear" to mYear,
                    "monthLabel" to mLabel,
                    "amountEur" to (perMonthAmounts.getOrNull(idx) ?: (kotlin.math.round((totalClamped / monthsCount) * 100.0) / 100.0)),
                    "paid" to true,
                    "paidAtMillis" to paidAt,
                    "note" to installmentNote,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        batch.set(
            userDoc(uid).collection("fidelizacoes").document(),
            mapOf(
                "userId" to uid,
                "clientId" to payment.clientId,
                "durationMonths" to monthsCount,
                "startDateMillis" to fidStartMillis,
                "endDateMillis" to endCal.timeInMillis,
                "notes" to fidNotes,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.commit().await()

        try {
            userDoc(uid).collection("clients").document(payment.clientId).update(
                mapOf(
                    "fidelizacaoMonths" to monthsCount,
                    "fidelizacaoStartMillis" to fidStartMillis,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        } catch (_: Exception) {
            // Ignore if client document is missing
        }

        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/payments")
        Result.failure(e)
    }

    suspend fun deletePayment(paymentId: String): Result<Unit> = try {
        val uid = requireUserId()
        userDoc(uid).collection("payments").document(paymentId).delete().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/payments/$paymentId")
        Result.failure(e)
    }

    // --- Fidelizações ---
    suspend fun saveFidelizacao(
        clientId: String,
        durationMonths: Int,
        startDateMillis: Long,
        notes: String,
        existingId: String = "",
        customEndDateMillis: Long? = null
    ): Result<Unit> = try {
        val uid = requireUserId()
        val months = when (durationMonths) {
            1 -> 1
            12 -> 12
            else -> 6
        }
        val autoEndCal = Calendar.getInstance().apply {
            timeInMillis = startDateMillis
            add(Calendar.MONTH, months)
        }
        val endDateMillis = if (customEndDateMillis != null && customEndDateMillis > startDateMillis) {
            customEndDateMillis
        } else {
            autoEndCal.timeInMillis
        }
        if (existingId.isNotBlank()) {
            userDoc(uid).collection("fidelizacoes").document(existingId).update(
                mapOf(
                    "durationMonths" to months,
                    "startDateMillis" to startDateMillis,
                    "endDateMillis" to endDateMillis,
                    "notes" to notes.trim().take(300),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        } else {
            userDoc(uid).collection("fidelizacoes").document().set(
                mapOf(
                    "userId" to uid,
                    "clientId" to clientId,
                    "durationMonths" to months,
                    "startDateMillis" to startDateMillis,
                    "endDateMillis" to endDateMillis,
                    "notes" to notes.trim().take(300),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
        try {
            userDoc(uid).collection("clients").document(clientId).update(
                mapOf(
                    "fidelizacaoMonths" to months,
                    "fidelizacaoStartMillis" to startDateMillis,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        } catch (_: Exception) {
            // Ignore if client document is missing
        }
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/fidelizacoes")
        Result.failure(e)
    }

    /**
     * Atomically replaces an ended fidelização with a new 1, 6, or 12-month contract
     * and deletes the previous contract in the same Firestore WriteBatch.
     */
    suspend fun renewFidelizacao(
        oldFidelizacaoId: String,
        clientId: String,
        durationMonths: Int,
        startDateMillis: Long,
        notes: String,
        customEndDateMillis: Long? = null
    ): Result<Unit> = try {
        val uid = requireUserId()
        val months = when (durationMonths) {
            1 -> 1
            12 -> 12
            else -> 6
        }
        val autoEndCal = Calendar.getInstance().apply {
            timeInMillis = startDateMillis
            add(Calendar.MONTH, months)
        }
        val endDateMillis = if (customEndDateMillis != null && customEndDateMillis > startDateMillis) {
            customEndDateMillis
        } else {
            autoEndCal.timeInMillis
        }

        val batch = db.batch()
        if (oldFidelizacaoId.isNotBlank()) {
            batch.delete(userDoc(uid).collection("fidelizacoes").document(oldFidelizacaoId))
        }
        val newRef = userDoc(uid).collection("fidelizacoes").document()
        batch.set(
            newRef,
            mapOf(
                "userId" to uid,
                "clientId" to clientId,
                "durationMonths" to months,
                "startDateMillis" to startDateMillis,
                "endDateMillis" to endDateMillis,
                "notes" to notes.trim().take(300),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.commit().await()

        try {
            userDoc(uid).collection("clients").document(clientId).update(
                mapOf(
                    "fidelizacaoMonths" to months,
                    "fidelizacaoStartMillis" to startDateMillis,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        } catch (_: Exception) {
            // Ignore if client document is missing
        }
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/fidelizacoes")
        Result.failure(e)
    }

    suspend fun deleteFidelizacao(id: String): Result<Unit> = try {
        val uid = requireUserId()
        userDoc(uid).collection("fidelizacoes").document(id).delete().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/fidelizacoes/$id")
        Result.failure(e)
    }

    // --- Exercises & Workout Plans ---
    suspend fun addCustomExercise(name: String, muscleGroup: String, equipment: String, instructions: String): Result<ExerciseRecord> = try {
        val uid = requireUserId()
        val ref = userDoc(uid).collection("exercises").document()
        val record = ExerciseRecord(
            id = ref.id,
            userId = uid,
            name = name.trim().take(120),
            muscleGroup = muscleGroup.take(40),
            equipment = equipment.trim().take(60),
            instructions = instructions.trim().take(600),
            custom = true
        )
        ref.set(
            mapOf(
                "userId" to uid,
                "name" to record.name,
                "muscleGroup" to record.muscleGroup,
                "equipment" to record.equipment,
                "instructions" to record.instructions,
                "custom" to true,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(record)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/exercises")
        Result.failure(e)
    }

    suspend fun deleteExercise(id: String): Result<Unit> = try {
        val uid = requireUserId()
        userDoc(uid).collection("exercises").document(id).delete().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/exercises/$id")
        Result.failure(e)
    }

    private fun normalizeAvailableFromDate(raw: String): String {
        val clean = raw.trim()
        return if (clean.matches(Regex("^\\d{4}-\\d{2}-\\d{2}$"))) clean else ""
    }

    /** Set by the view model to show new plans without reading every plan again. */
    var onPlansAdded: ((List<WorkoutPlanRecord>, List<WorkoutPlanItemRecord>) -> Unit)? = null

    private suspend fun commitPlans(
        writes: List<Pair<com.google.firebase.firestore.DocumentReference, Map<String, Any>>>
    ) {
        writes.chunked(400).forEach { chunk ->
            val batch = db.batch()
            chunk.forEach { (ref, payload) -> batch.set(ref, payload) }
            batch.commit().await()
        }
        val (plans, items) = planRecordsFromWrites(writes.map { (ref, payload) -> ref.id to payload })
        onPlansAdded?.invoke(plans, items)
    }

    suspend fun createWorkoutPlan(
        clientId: String,
        title: String,
        splitLabel: String,
        availableFromDate: String = "",
        activeUntilDate: String = ""
    ): Result<Unit> = try {
        val uid = requireUserId()
        val cleanDate = if (clientId.isBlank()) "" else normalizeAvailableFromDate(availableFromDate)
        val cleanUntil = if (clientId.isBlank()) "" else normalizeAvailableFromDate(activeUntilDate)
        commitPlans(listOf(userDoc(uid).collection("workout_plans").document() to mapOf<String, Any>(
            "userId" to uid,
            "clientId" to clientId.trim().take(128),
            "title" to title.trim().take(120),
            "splitLabel" to splitLabel.trim().take(120),
            "availableFromDate" to cleanDate,
            "activeUntilDate" to cleanUntil,
            "sourcePlanId" to "",
            "createdAtMillis" to System.currentTimeMillis(),
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )))
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/workout_plans")
        Result.failure(e)
    }

    suspend fun createWorkoutPlansForClients(
        clientIds: List<String>,
        title: String,
        splitLabel: String,
        availableFromDate: String = "",
        activeUntilDate: String = ""
    ): Result<Int> = try {
        val uid = requireUserId()
        val uniqueIds = clientIds.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        val cleanTitle = title.trim().take(120)
        val cleanSplit = splitLabel.trim().take(120)
        val now = System.currentTimeMillis()
        if (uniqueIds.isEmpty()) {
            // Unassigned draft / reusable template plan (not attached to any student yet)
            commitPlans(listOf(userDoc(uid).collection("workout_plans").document() to mapOf<String, Any>(
                "userId" to uid,
                "clientId" to "",
                "title" to cleanTitle,
                "splitLabel" to cleanSplit,
                "availableFromDate" to "",
                "activeUntilDate" to "",
                "sourcePlanId" to "",
                "createdAtMillis" to now,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )))
            Result.success(0)
        } else {
            val cleanDate = normalizeAvailableFromDate(availableFromDate)
            val cleanUntil = normalizeAvailableFromDate(activeUntilDate)
            val sharedSourceId = if (uniqueIds.size > 1) newPlanGroupId(now) else ""
            commitPlans(uniqueIds.map { cid ->
                userDoc(uid).collection("workout_plans").document() to mapOf<String, Any>(
                    "userId" to uid,
                    "clientId" to cid,
                    "title" to cleanTitle,
                    "splitLabel" to cleanSplit,
                    "availableFromDate" to cleanDate,
                    "activeUntilDate" to cleanUntil,
                    "sourcePlanId" to sharedSourceId,
                    "createdAtMillis" to now,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            })
            Result.success(uniqueIds.size)
        }
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/workout_plans")
        Result.failure(e)
    }

    /**
     * The plans to copy and their exercises as they are now. The screen may be
     * showing an older read: another device, or a student logging a load, changes them.
     */
    private suspend fun currentPlanSource(
        uid: String,
        plans: List<WorkoutPlanRecord>
    ): Pair<List<WorkoutPlanRecord>, List<WorkoutPlanItemRecord>> {
        val current = plans.map { plan ->
            val snap = userDoc(uid).collection("workout_plans").document(plan.id).get().await()
            snap.toObject(WorkoutPlanRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
                ?: error("Este plano já não existe. Atualiza e tenta de novo.")
        }
        return current to currentPlanItems(uid, current.map { it.id })
    }

    private suspend fun currentPlanItems(uid: String, planIds: List<String>): List<WorkoutPlanItemRecord> =
        planIds.chunked(30).flatMap { chunk ->
            userDoc(uid).collection("workout_plan_items").whereIn("planId", chunk).get().await()
                .toObjects(WorkoutPlanItemRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
        }

    suspend fun assignWorkoutPlanToClients(
        plan: WorkoutPlanRecord,
        targetClientIds: List<String>,
        availableFromDate: String = "",
        activeUntilDate: String = ""
    ): Result<Int> = try {
        val uid = requireUserId()
        val uniqueIds = targetClientIds
            .map { it.trim() }
            .filter { it.isNotEmpty() && it != plan.clientId }
            .distinct()
        require(uniqueIds.isNotEmpty()) { "Seleciona pelo menos um aluno." }
        val (sources, sourceItems) = currentPlanSource(uid, listOf(plan))
        val sourcePlan = sources.single()
        val sortedItems = sourceItems.sortedBy { it.orderIndex }
        val cleanDate = normalizeAvailableFromDate(availableFromDate)
        val cleanUntil = normalizeAvailableFromDate(activeUntilDate)
        val lineageId = sourcePlan.sourcePlanId.trim().ifBlank { sourcePlan.id }.take(128)
        val now = System.currentTimeMillis()
        val writes = mutableListOf<Pair<com.google.firebase.firestore.DocumentReference, Map<String, Any>>>()
        uniqueIds.forEach { cid ->
            val newPlanRef = userDoc(uid).collection("workout_plans").document()
            writes += newPlanRef to mapOf(
                "userId" to uid,
                "clientId" to cid,
                "title" to sourcePlan.title.trim().take(120),
                "splitLabel" to sourcePlan.splitLabel.trim().take(120),
                "availableFromDate" to cleanDate,
                "activeUntilDate" to cleanUntil,
                "sourcePlanId" to lineageId,
                "createdAtMillis" to now,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            sortedItems.forEachIndexed { idx, item ->
                val itemRef = userDoc(uid).collection("workout_plan_items").document()
                writes += itemRef to mapOf(
                    "userId" to uid,
                    "planId" to newPlanRef.id,
                    "exerciseId" to item.exerciseId,
                    "exerciseName" to item.exerciseName.take(120),
                    "muscleGroup" to item.muscleGroup.take(40),
                    "sets" to item.sets.coerceIn(1, 30),
                    "reps" to item.reps.trim().ifBlank { "10-12" }.take(40),
                    "loadKg" to item.loadKg.trim().take(40),
                    "restSeconds" to item.restSeconds.coerceIn(0, 600),
                    "notes" to item.notes.trim().take(300),
                    "orderIndex" to idx.coerceIn(0, 200),
                    "supersetGroup" to item.supersetGroup.trim().take(40),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }
        }
        commitPlans(writes)
        Result.success(uniqueIds.size)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/workout_plans")
        Result.failure(e)
    }

    suspend fun duplicateWorkoutPlan(
        sourcePlan: WorkoutPlanRecord,
        targetClientId: String,
        title: String,
        splitLabel: String,
        availableFromDate: String = "",
        activeUntilDate: String = "",
        includeLoads: Boolean = true
    ): Result<String> = try {
        val uid = requireUserId()
        val cleanTitle = title.trim().take(120)
        require(cleanTitle.isNotEmpty()) { "Indica um nome para a cópia do plano." }
        val cleanClientId = targetClientId.trim()
        val cleanDate = if (cleanClientId.isNotEmpty()) normalizeAvailableFromDate(availableFromDate) else ""
        val cleanUntil = if (cleanClientId.isNotEmpty()) normalizeAvailableFromDate(activeUntilDate) else ""
        val sortedItems = currentPlanSource(uid, listOf(sourcePlan)).second.sortedBy { it.orderIndex }
        val now = System.currentTimeMillis()
        val writes = mutableListOf<Pair<com.google.firebase.firestore.DocumentReference, Map<String, Any>>>()
        val newPlanRef = userDoc(uid).collection("workout_plans").document()
        writes += newPlanRef to mapOf(
            "userId" to uid,
            "clientId" to cleanClientId,
            "title" to cleanTitle,
            "splitLabel" to splitLabel.trim().take(120),
            "availableFromDate" to cleanDate,
            "activeUntilDate" to cleanUntil,
            "sourcePlanId" to "",
            "createdAtMillis" to now,
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
        )
        sortedItems.forEachIndexed { idx, item ->
            val itemRef = userDoc(uid).collection("workout_plan_items").document()
            writes += itemRef to mapOf(
                "userId" to uid,
                "planId" to newPlanRef.id,
                "exerciseId" to item.exerciseId,
                "exerciseName" to item.exerciseName.take(120),
                "muscleGroup" to item.muscleGroup.take(40),
                "sets" to item.sets.coerceIn(1, 30),
                "reps" to item.reps.trim().ifBlank { "10-12" }.take(40),
                "loadKg" to if (includeLoads) item.loadKg.trim().take(40) else "",
                "restSeconds" to item.restSeconds.coerceIn(0, 600),
                "notes" to item.notes.trim().take(300),
                "orderIndex" to idx.coerceIn(0, 200),
                "supersetGroup" to item.supersetGroup.trim().take(40),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        }
        commitPlans(writes)
        Result.success(newPlanRef.id)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/workout_plans")
        Result.failure(e)
    }

    suspend fun assignWorkoutPlansToClient(
        sourcePlans: List<WorkoutPlanRecord>,
        targetClientId: String,
        availableFromDate: String = "",
        activeUntilDate: String = ""
    ): Result<Int> = try {
        val uid = requireUserId()
        val cleanTargetId = targetClientId.trim()
        require(cleanTargetId.isNotEmpty()) { "Aluno inválido." }

        val uniquePlans = sourcePlans
            .filter { it.id.isNotBlank() && it.clientId != cleanTargetId }
            .distinctBy { it.id }
        require(uniquePlans.isNotEmpty()) { "Seleciona pelo menos um plano de treino." }

        val (freshPlans, freshItems) = currentPlanSource(uid, uniquePlans)
        val itemsByPlan = freshItems.groupBy { it.planId }

        val cleanDate = normalizeAvailableFromDate(availableFromDate)
        val cleanUntil = normalizeAvailableFromDate(activeUntilDate)
        val now = System.currentTimeMillis()
        val writes = mutableListOf<Pair<com.google.firebase.firestore.DocumentReference, Map<String, Any>>>()

        freshPlans.forEachIndexed { planIdx, sourcePlan ->
            val newPlanRef = userDoc(uid).collection("workout_plans").document()
            val lineageId = sourcePlan.sourcePlanId.trim().ifBlank { sourcePlan.id }.take(128)
            writes += newPlanRef to mapOf(
                "userId" to uid,
                "clientId" to cleanTargetId,
                "title" to sourcePlan.title.trim().take(120),
                "splitLabel" to sourcePlan.splitLabel.trim().take(120),
                "availableFromDate" to cleanDate,
                "activeUntilDate" to cleanUntil,
                "sourcePlanId" to lineageId,
                "createdAtMillis" to (now + planIdx),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            val sortedItems = itemsByPlan[sourcePlan.id].orEmpty().sortedBy { it.orderIndex }
            sortedItems.forEachIndexed { idx, item ->
                val itemRef = userDoc(uid).collection("workout_plan_items").document()
                writes += itemRef to mapOf(
                    "userId" to uid,
                    "planId" to newPlanRef.id,
                    "exerciseId" to item.exerciseId,
                    "exerciseName" to item.exerciseName.take(120),
                    "muscleGroup" to item.muscleGroup.take(40),
                    "sets" to item.sets.coerceIn(1, 30),
                    "reps" to item.reps.trim().ifBlank { "10-12" }.take(40),
                    "loadKg" to item.loadKg.trim().take(40),
                    "restSeconds" to item.restSeconds.coerceIn(0, 600),
                    "notes" to item.notes.trim().take(300),
                    "orderIndex" to idx.coerceIn(0, 200),
                    "supersetGroup" to item.supersetGroup.trim().take(40),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            }
        }

        commitPlans(writes)
        Result.success(uniquePlans.size)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/workout_plans")
        Result.failure(e)
    }

    suspend fun assignWorkoutPlansToClients(
        sourcePlans: List<WorkoutPlanRecord>,
        targetClientIds: List<String>,
        availableFromDate: String = "",
        activeUntilDate: String = ""
    ): Result<Pair<Int, Int>> = try {
        val uid = requireUserId()
        val uniqueTargets = targetClientIds.map { it.trim() }.filter { it.isNotEmpty() }.distinct()
        require(uniqueTargets.isNotEmpty()) { "Seleciona pelo menos um aluno." }

        val uniquePlans = sourcePlans.filter { it.id.isNotBlank() }.distinctBy { it.id }
        require(uniquePlans.isNotEmpty()) { "Seleciona pelo menos um plano de treino." }

        val (freshPlans, freshItems) = currentPlanSource(uid, uniquePlans)
        val itemsByPlan = freshItems.groupBy { it.planId }

        val cleanDate = normalizeAvailableFromDate(availableFromDate)
        val cleanUntil = normalizeAvailableFromDate(activeUntilDate)
        val now = System.currentTimeMillis()
        val writes = mutableListOf<Pair<com.google.firebase.firestore.DocumentReference, Map<String, Any>>>()
        val affectedClients = mutableSetOf<String>()
        var planCopies = 0

        uniqueTargets.forEach { targetClientId ->
            freshPlans.forEach { sourcePlan ->
                if (sourcePlan.clientId.trim() == targetClientId) return@forEach
                val newPlanRef = userDoc(uid).collection("workout_plans").document()
                val lineageId = sourcePlan.sourcePlanId.trim().ifBlank { sourcePlan.id }.take(128)
                writes += newPlanRef to mapOf(
                    "userId" to uid,
                    "clientId" to targetClientId,
                    "title" to sourcePlan.title.trim().take(120),
                    "splitLabel" to sourcePlan.splitLabel.trim().take(120),
                    "availableFromDate" to cleanDate,
                    "activeUntilDate" to cleanUntil,
                    "sourcePlanId" to lineageId,
                    "createdAtMillis" to (now + planCopies),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
                val sortedItems = itemsByPlan[sourcePlan.id].orEmpty().sortedBy { it.orderIndex }
                sortedItems.forEachIndexed { idx, item ->
                    val itemRef = userDoc(uid).collection("workout_plan_items").document()
                    writes += itemRef to mapOf(
                        "userId" to uid,
                        "planId" to newPlanRef.id,
                        "exerciseId" to item.exerciseId,
                        "exerciseName" to item.exerciseName.take(120),
                        "muscleGroup" to item.muscleGroup.take(40),
                        "sets" to item.sets.coerceIn(1, 30),
                        "reps" to item.reps.trim().ifBlank { "10-12" }.take(40),
                        "loadKg" to item.loadKg.trim().take(40),
                        "restSeconds" to item.restSeconds.coerceIn(0, 600),
                        "notes" to item.notes.trim().take(300),
                        "orderIndex" to idx.coerceIn(0, 200),
                        "supersetGroup" to item.supersetGroup.trim().take(40),
                        "createdAt" to FieldValue.serverTimestamp(),
                        "updatedAt" to FieldValue.serverTimestamp()
                    )
                }
                affectedClients += targetClientId
                planCopies += 1
            }
        }

        if (planCopies == 0) {
            return Result.success(0 to 0)
        }

        commitPlans(writes)
        Result.success(planCopies to affectedClients.size)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/workout_plans")
        Result.failure(e)
    }

    suspend fun updateWorkoutPlanSchedule(
        planId: String,
        availableFromDate: String,
        activeUntilDate: String? = null
    ): Result<Unit> = try {
        val uid = requireUserId()
        val cleanDate = normalizeAvailableFromDate(availableFromDate)
        val payload = mutableMapOf<String, Any>(
            "availableFromDate" to cleanDate,
            "updatedAt" to FieldValue.serverTimestamp()
        )
        if (activeUntilDate != null) {
            payload["activeUntilDate"] = normalizeAvailableFromDate(activeUntilDate)
        }
        userDoc(uid).collection("workout_plans").document(planId).update(payload).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/workout_plans/$planId")
        Result.failure(e)
    }

    suspend fun deleteWorkoutPlan(planId: String): Result<Unit> = try {
        val uid = requireUserId()
        val refs = mutableListOf<com.google.firebase.firestore.DocumentReference>()
        // Read now, so that exercises added on another device are not left behind.
        currentPlanItems(uid, listOf(planId)).forEach { item ->
            refs += userDoc(uid).collection("workout_plan_items").document(item.id)
        }
        refs += userDoc(uid).collection("workout_plans").document(planId)
        refs.chunked(400).forEach { chunk ->
            val batch = db.batch()
            chunk.forEach { batch.delete(it) }
            batch.commit().await()
        }
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/workout_plans/$planId")
        Result.failure(e)
    }

    /**
     * Deletes a workout plan from the entire platform: removes the target plan
     * AND every linked/matching copy across all students (plus all their exercises)
     * so the deleted plan disappears for all students immediately.
     * Returns the number of distinct students affected.
     */
    suspend fun deleteWorkoutPlanFromPlatform(
        targetPlan: WorkoutPlanRecord,
        knownPlans: List<WorkoutPlanRecord>,
        knownItems: List<WorkoutPlanItemRecord>
    ): Result<Int> = try {
        val uid = requireUserId()
        val freshPlansSnap = userDoc(uid).collection("workout_plans").get().await()
        val allPlansMap = LinkedHashMap<String, WorkoutPlanRecord>()
        knownPlans.forEach { if (it.id.isNotBlank()) allPlansMap[it.id] = it }
        freshPlansSnap.toObjects(WorkoutPlanRecord::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE)
            .forEach { if (it.id.isNotBlank()) allPlansMap[it.id] = it }

        val plansToDelete = findRelatedWorkoutPlans(targetPlan, allPlansMap.values.toList())
            .ifEmpty { listOf(targetPlan) }
        val planIds = plansToDelete.map { it.id }.filter { it.isNotBlank() }.distinct()

        val planIdByItemId = LinkedHashMap<String, String>()
        knownItems.filter { it.planId in planIds && it.id.isNotBlank() }
            .forEach { planIdByItemId[it.id] = it.planId }

        planIds.chunked(30).forEach { chunk ->
            val snap = userDoc(uid).collection("workout_plan_items")
                .whereIn("planId", chunk)
                .get()
                .await()
            snap.documents.forEach { doc -> planIdByItemId[doc.id] = doc.getString("planId").orEmpty() }
        }

        buildPlanDeletionBatches(planIds, planIdByItemId.map { it.key to it.value }).forEach { group ->
            val batch = db.batch()
            group.itemIds.forEach { batch.delete(userDoc(uid).collection("workout_plan_items").document(it)) }
            group.planIds.forEach { batch.delete(userDoc(uid).collection("workout_plans").document(it)) }
            batch.commit().await()
        }

        val affectedClients = plansToDelete.map { it.clientId.trim() }.filter { it.isNotEmpty() }.toSet().size
        Result.success(affectedClients)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/workout_plans/${targetPlan.id}")
        Result.failure(e)
    }

    suspend fun addExerciseToPlan(
        planId: String,
        exercise: ExerciseRecord,
        sets: Int,
        reps: String,
        loadKg: String,
        restSeconds: Int,
        notes: String,
        orderIndex: Int,
        groupWithPreviousItem: WorkoutPlanItemRecord? = null
    ): Result<Pair<WorkoutPlanItemRecord, WorkoutPlanItemRecord?>> = try {
        val uid = requireUserId()
        val col = userDoc(uid).collection("workout_plan_items")
        val groupKey = if (groupWithPreviousItem != null) {
            groupWithPreviousItem.supersetGroup.trim().ifBlank { "sg_${System.currentTimeMillis()}" }.take(40)
        } else {
            ""
        }
        val batch = db.batch()
        if (groupWithPreviousItem != null) {
            batch.update(
                col.document(groupWithPreviousItem.id),
                mapOf(
                    "supersetGroup" to groupKey,
                    "restSeconds" to 0,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        val newRef = col.document()
        val payload = mapOf<String, Any>(
            "userId" to uid,
            "planId" to planId,
            "exerciseId" to exercise.id,
            "exerciseName" to exercise.name.take(120),
            "muscleGroup" to exercise.muscleGroup.take(40),
            "sets" to sets.coerceIn(1, 30),
            "reps" to reps.trim().ifBlank { "10-12" }.take(40),
            "loadKg" to loadKg.trim().take(40),
            "restSeconds" to restSeconds.coerceIn(0, 600),
            "notes" to notes.trim().take(300),
            "orderIndex" to orderIndex.coerceIn(0, 200),
            "supersetGroup" to groupKey,
            "createdAt" to FieldValue.serverTimestamp(),
            "updatedAt" to FieldValue.serverTimestamp()
            )
        batch.set(newRef, payload)
        batch.commit().await()
        val created = planRecordsFromWrites(listOf(newRef.id to payload)).second.single()
        Result.success(created to groupWithPreviousItem?.copy(supersetGroup = groupKey, restSeconds = 0))
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/workout_plan_items")
        Result.failure(e)
    }

    suspend fun linkExerciseWithPrevious(
        prevItem: WorkoutPlanItemRecord,
        currentItem: WorkoutPlanItemRecord
    ): Result<List<WorkoutPlanItemRecord>> = try {
        val uid = requireUserId()
        val col = userDoc(uid).collection("workout_plan_items")
        val linked = linkedItems(prevItem, currentItem, "sg_${System.currentTimeMillis()}")
        val batch = db.batch()
        linked.forEach { item ->
            batch.update(
                col.document(item.id),
                mapOf(
                    "supersetGroup" to item.supersetGroup,
                    "restSeconds" to item.restSeconds,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        batch.commit().await()
        Result.success(linked)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/workout_plan_items")
        Result.failure(e)
    }

    suspend fun ungroupSupersetBlock(blockItems: List<WorkoutPlanItemRecord>): Result<List<WorkoutPlanItemRecord>> = try {
        val uid = requireUserId()
        val col = userDoc(uid).collection("workout_plan_items")
        val batch = db.batch()
        val separated = ungroupedItems(blockItems)
        separated.forEach { item ->
            batch.update(
                col.document(item.id),
                mapOf(
                    "supersetGroup" to "",
                    "restSeconds" to item.restSeconds,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        batch.commit().await()
        Result.success(separated)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/workout_plan_items")
        Result.failure(e)
    }

    fun parseLoadKgNumber(loadKg: String): Double {
        val match = Regex("\\d+(?:[.,]\\d+)?").find(loadKg) ?: return 0.0
        val parsed = match.value.replace(',', '.').toDoubleOrNull() ?: return 0.0
        return parsed.coerceIn(0.0, 2000.0)
    }

    suspend fun updateWorkoutPlanItemLoad(
        itemId: String,
        loadKg: String,
        previousLoadKg: String? = null,
        clientId: String = "",
        planId: String = "",
        exerciseId: String = "",
        exerciseName: String = "",
        repsDone: String? = null
    ): Result<LoadWrite> = try {
        val uid = requireUserId()
        val cleanLoad = loadKg.trim().take(40)
        val cleanReps = repsDone?.trim()?.take(40)
        val now = System.currentTimeMillis()
        val payload = mutableMapOf<String, Any>(
            "loadKg" to cleanLoad,
            "lastLoggedAtMillis" to now,
            "updatedAt" to FieldValue.serverTimestamp()
        )
        val lastLoad = lastLoadAfter(previousLoadKg, cleanLoad)
        if (lastLoad != null) {
            payload["lastLoadKg"] = lastLoad
        }
        if (cleanReps != null) {
            payload["lastRepsDone"] = cleanReps
        }
        userDoc(uid).collection("workout_plan_items").document(itemId).update(payload).await()
        var log: WorkoutLoadLogRecord? = null
        if (clientId.isNotBlank() && exerciseName.isNotBlank() && (cleanLoad.isNotBlank() || !cleanReps.isNullOrBlank())) {
            val logPayload = mutableMapOf<String, Any>(
                "userId" to uid,
                "clientId" to clientId.take(128),
                "planId" to planId.take(128),
                "planItemId" to itemId.take(128),
                "exerciseId" to exerciseId.take(128),
                "exerciseName" to exerciseName.trim().take(120),
                "loadKg" to cleanLoad,
                "numericKg" to parseLoadKgNumber(cleanLoad),
                "loggedAtMillis" to now,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            if (!cleanReps.isNullOrBlank()) {
                logPayload["repsDone"] = cleanReps
            }
            val logRef = userDoc(uid).collection("workout_load_logs").document()
            logRef.set(logPayload).await()
            log = WorkoutLoadLogRecord(
                id = logRef.id,
                userId = uid,
                clientId = clientId.take(128),
                planId = planId.take(128),
                planItemId = itemId.take(128),
                exerciseId = exerciseId.take(128),
                exerciseName = exerciseName.trim().take(120),
                loadKg = cleanLoad,
                repsDone = cleanReps.orEmpty(),
                numericKg = parseLoadKgNumber(cleanLoad),
                loggedAtMillis = now
            )
        }
        Result.success(LoadWrite(cleanLoad, lastLoad, cleanReps, now, log))
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/workout_plan_items/$itemId")
        Result.failure(e)
    }

    suspend fun removeExerciseFromPlan(
        itemId: String,
        planItems: List<WorkoutPlanItemRecord> = emptyList()
    ): Result<Unit> = try {
        val uid = requireUserId()
        val col = userDoc(uid).collection("workout_plan_items")
        val target = planItems.find { it.id == itemId }
        val group = target?.supersetGroup?.trim().orEmpty()
        val remainingInGroup = if (group.isNotBlank() && target != null) {
            planItems.filter { it.planId == target.planId && it.supersetGroup.trim() == group && it.id != itemId }
        } else {
            emptyList()
        }
        val batch = db.batch()
        batch.delete(col.document(itemId))
        if (remainingInGroup.size == 1) {
            val lone = remainingInGroup.first()
            val restoredRest = if (lone.restSeconds == 0) (target?.restSeconds?.takeIf { it > 0 } ?: 60) else lone.restSeconds.coerceIn(0, 600)
            batch.update(
                col.document(lone.id),
                mapOf(
                    "supersetGroup" to "",
                    "restSeconds" to restoredRest,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            )
        }
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/workout_plan_items/$itemId")
        Result.failure(e)
    }

    // --- Waitlist (Lista de Espera) ---
    suspend fun joinWaitlist(sessionId: String, weekKey: String, clientId: String): Result<Unit> = try {
        val uid = requireUserId()
        val entryId = "${sessionId}_${clientId}".take(120)
        userDoc(uid).collection("waitlist_entries").document(entryId).set(
            mapOf(
                "userId" to uid,
                "sessionId" to sessionId.take(128),
                "weekKey" to weekKey.take(30),
                "clientId" to clientId.take(128),
                "createdAtMillis" to System.currentTimeMillis(),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/waitlist_entries")
        Result.failure(e)
    }

    suspend fun leaveWaitlist(entryId: String): Result<Unit> = try {
        val uid = requireUserId()
        userDoc(uid).collection("waitlist_entries").document(entryId).delete().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/waitlist_entries/$entryId")
        Result.failure(e)
    }

    suspend fun promoteWaitlistEntry(entry: WaitlistEntryRecord): Result<Unit> = try {
        val uid = requireUserId()
        val batch = db.batch()
        batch.delete(userDoc(uid).collection("waitlist_entries").document(entry.id))
        batch.delete(userDoc(uid).collection("week_responses").document("${entry.weekKey}_${entry.clientId}"))
        val newBookingRef = userDoc(uid).collection("bookings").document()
        batch.set(
            newBookingRef,
            mapOf(
                "userId" to uid,
                "sessionId" to entry.sessionId,
                "weekKey" to entry.weekKey,
                "clientId" to entry.clientId,
                "status" to BookingStatus.CONFIRMED.name,
                "requestedAtMillis" to System.currentTimeMillis(),
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.update(
            userDoc(uid).collection("sessions").document(entry.sessionId),
            mapOf(
                "bookedCount" to FieldValue.increment(1L),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        )
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/waitlist_entries/${entry.id}")
        Result.failure(e)
    }

    // --- Physical Assessments ---
    suspend fun addPhysicalAssessment(
        clientId: String,
        dateMillis: Long,
        weightKg: Double,
        ageYears: Int,
        heightCm: Double,
        sex: String,
        bodyFatPct: Double,
        muscleMassKg: Double,
        visceralFat: Double,
        notes: String
    ): Result<PhysicalAssessmentRecord> = try {
        val uid = requireUserId()
        val safeWeight = weightKg.coerceIn(20.0, 500.0)
        val safeAge = ageYears.coerceIn(5, 120)
        val safeHeight = heightCm.coerceIn(50.0, 260.0)
        val safeSex = if (sex == "F") "F" else "M"
        val safeFat = bodyFatPct.coerceIn(0.0, 80.0)
        val safeMuscle = muscleMassKg.coerceIn(0.0, 200.0)
        val safeVisceral = visceralFat.coerceIn(0.0, 60.0)
        val bmi = PhysicalCalculations.calculateBmi(safeWeight, safeHeight).coerceIn(1.0, 150.0)
        val bmr = PhysicalCalculations.calculateBmrMifflinStJeor(safeWeight, safeHeight, safeAge, safeSex).coerceIn(0.0, 10000.0)

        val ref = userDoc(uid).collection("physical_assessments").document()
        val record = PhysicalAssessmentRecord(
            id = ref.id,
            userId = uid,
            clientId = clientId,
            dateMillis = dateMillis.coerceAtLeast(0L),
            weightKg = safeWeight,
            ageYears = safeAge,
            heightCm = safeHeight,
            sex = safeSex,
            bodyFatPct = safeFat,
            muscleMassKg = safeMuscle,
            visceralFat = safeVisceral,
            bmi = bmi,
            bmrKcal = bmr,
            notes = notes.trim().take(500)
        )
        ref.set(
            mapOf(
                "userId" to uid,
                "clientId" to clientId,
                "dateMillis" to record.dateMillis,
                "weightKg" to safeWeight,
                "ageYears" to safeAge,
                "heightCm" to safeHeight,
                "sex" to safeSex,
                "bodyFatPct" to safeFat,
                "muscleMassKg" to safeMuscle,
                "visceralFat" to safeVisceral,
                "bmi" to bmi,
                "bmrKcal" to bmr,
                "notes" to record.notes,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(record)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/physical_assessments")
        Result.failure(e)
    }

    suspend fun deletePhysicalAssessment(assessmentId: String): Result<Unit> = try {
        val uid = requireUserId()
        userDoc(uid).collection("physical_assessments").document(assessmentId).delete().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/physical_assessments/$assessmentId")
        Result.failure(e)
    }

    // --- Templates & Settings ---
    suspend fun saveTemplate(template: MessageTemplateRecord): Result<Unit> = try {
        val uid = requireUserId()
        val cleanBody = template.body.trim().take(1500)
        require(cleanBody.isNotEmpty()) { "A mensagem não pode ficar vazia." }
        val ref = userDoc(uid).collection("templates").document(template.templateKey)
        val snap = ref.get().await()
        if (snap.exists()) {
            ref.update(
                mapOf(
                    "body" to cleanBody,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        } else {
            val def = SeedCatalog.defaultTemplates.find { it.templateKey == template.templateKey }
            ref.set(
                mapOf(
                    "userId" to uid,
                    "templateKey" to template.templateKey,
                    "title" to (def?.title ?: template.title).ifBlank { template.templateKey }.take(80),
                    "description" to (def?.description ?: template.description).take(200),
                    "body" to cleanBody,
                    "defaultBody" to (def?.defaultBody ?: template.defaultBody).ifBlank { cleanBody }.take(1500),
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/templates/${template.templateKey}")
        Result.failure(e)
    }

    suspend fun resetTemplate(template: MessageTemplateRecord): Result<Unit> =
        saveTemplate(template.copy(body = template.defaultBody))

    suspend fun saveSettings(settings: StudioSettingsRecord): Result<Unit> = try {
        val uid = requireUserId()
        val code = settings.studentPortalCode.takeIf { it.length >= 8 } ?: generatePortalCode()
        val cutoffMins = settings.effectiveCutoffMinutes()
        val reminderLeadMins = settings.effectiveReminderLeadMinutes()
        userDoc(uid).collection("settings").document("studio").update(
            mapOf(
                "clientsCanEdit" to settings.clientsCanEdit,
                "cutoffHours" to (cutoffMins / 60),
                "cutoffMinutes" to cutoffMins,
                "reminderLeadMinutes" to reminderLeadMins,
                "whatsappWebMode" to settings.whatsappWebMode,
                "siteBaseUrl" to settings.siteBaseUrl.trim().ifBlank { "https://newshape.vercel.app" }.take(300),
                "studentPortalCode" to code.take(64),
                "ptWhatsappPhone" to normalizePortuguesePhone(settings.ptWhatsappPhone),
                "seeded" to true,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/settings/studio")
        Result.failure(e)
    }

    suspend fun regenerateStudentPortalCode(): Result<String> = try {
        val uid = requireUserId()
        val newCode = generatePortalCode()
        val ref = userDoc(uid).collection("settings").document("studio")
        val snap = ref.get().await()
        if (snap.exists()) {
            ref.update(
                mapOf(
                    "studentPortalCode" to newCode,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        } else {
            ref.set(
                mapOf(
                    "userId" to uid,
                    "clientsCanEdit" to true,
                    "cutoffHours" to 0,
                    "cutoffMinutes" to 15,
                    "reminderLeadMinutes" to 60,
                    "whatsappWebMode" to false,
                    "siteBaseUrl" to "https://newshape.vercel.app",
                    "studentPortalCode" to newCode,
                    "ptWhatsappPhone" to "",
                    "seeded" to true,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
        Result.success(newCode)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/settings/studio")
        Result.failure(e)
    }

    fun buildStudentPortalLink(
        settings: StudioSettingsRecord,
        weekSlug: String? = null
    ): String {
        val baseUrl = settings.siteBaseUrl.trimEnd('/').ifBlank { "https://newshape.vercel.app" }
        val path = if (!weekSlug.isNullOrBlank()) "/s/${weekSlug.lowercase()}" else "/aluno"
        val ptUid = settings.userId.ifBlank { auth.currentUser?.uid.orEmpty() }
        val code = settings.studentPortalCode
        return if (ptUid.isNotBlank() && code.isNotBlank()) {
            "$baseUrl$path?pt=$ptUid&code=$code"
        } else if (ptUid.isNotBlank()) {
            "$baseUrl$path?pt=$ptUid"
        } else {
            "$baseUrl$path"
        }
    }

    fun formatMessage(
        templateBody: String,
        clientName: String = "",
        sessions: List<TrainingSessionRecord> = emptyList(),
        week: TrainingWeekRecord? = null,
        settings: StudioSettingsRecord = StudioSettingsRecord(),
        extraVars: Map<String, String> = emptyMap()
    ): String {
        val firstName = clientName.trim().split(" ").firstOrNull().orEmpty()
        val sessionsList = sessions.joinToString("\n") { "• ${it.dateLabel} – ${it.timeLabel.replace(":", "h")}" }
        val weekLink = if (week != null) {
            buildStudentPortalLink(settings, week.weekKey)
        } else {
            buildStudentPortalLink(settings)
        }
        var out = templateBody
            .replace("{nome}", firstName)
            .replace("{treinos}", sessionsList)
            .replace("{link}", weekLink)
            .replace("{semana}", week?.label.orEmpty())
        extraVars.forEach { (key, value) ->
            out = out.replace("{$key}", value)
        }
        return out
    }

    suspend fun setBirthDateReminderWindow(durationDays: Int = 30): Result<Long> = try {
        val uid = requireUserId()
        val clampedDays = durationDays.coerceIn(1, 90)
        val untilMillis = System.currentTimeMillis() + clampedDays * 86_400_000L
        userDoc(uid).collection("settings").document("studio").update(
            mapOf(
                "birthDateReminderUntilMillis" to untilMillis,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(untilMillis)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/settings/studio")
        Result.failure(e)
    }

    // --- Studio Announcements & Read Receipts ---
    suspend fun createStudioAnnouncement(
        title: String,
        message: String,
        durationDays: Int
    ): Result<String> = try {
        val uid = requireUserId()
        val cleanTitle = title.trim().take(120)
        val cleanMessage = message.trim().take(1200)
        require(cleanTitle.isNotEmpty() && cleanMessage.isNotEmpty()) {
            "Preenche o título e a mensagem do aviso."
        }
        val safeDays = durationDays.coerceIn(1, 90)
        val now = System.currentTimeMillis()
        val expiresAt = now + safeDays * 86_400_000L
        val docRef = userDoc(uid).collection("studio_announcements").document()
        docRef.set(
            mapOf(
                "userId" to uid,
                "title" to cleanTitle,
                "message" to cleanMessage,
                "durationDays" to safeDays,
                "createdAtMillis" to now,
                "expiresAtMillis" to expiresAt,
                "active" to true,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(docRef.id)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/studio_announcements")
        Result.failure(e)
    }

    suspend fun closeStudioAnnouncement(announcementId: String): Result<Unit> = try {
        val uid = requireUserId()
        userDoc(uid).collection("studio_announcements").document(announcementId).update(
            mapOf(
                "active" to false,
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.UPDATE, "users/$uidOrUnknown/studio_announcements/$announcementId")
        Result.failure(e)
    }

    suspend fun deleteStudioAnnouncement(announcementId: String): Result<Unit> = try {
        val uid = requireUserId()
        val readsSnap = userDoc(uid).collection("announcement_reads")
            .whereEqualTo("announcementId", announcementId)
            .get()
            .await()
        val batch = db.batch()
        readsSnap.documents.forEach { batch.delete(it.reference) }
        batch.delete(userDoc(uid).collection("studio_announcements").document(announcementId))
        batch.commit().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/studio_announcements/$announcementId")
        Result.failure(e)
    }

    suspend fun markAnnouncementRead(
        announcementId: String,
        clientId: String,
        clientName: String
    ): Result<Unit> = try {
        val uid = requireUserId()
        val readId = "${announcementId}_${clientId}".replace(Regex("[^a-zA-Z0-9_-]"), "_").take(128)
        val docRef = userDoc(uid).collection("announcement_reads").document(readId)
        val existing = docRef.get().await()
        val now = System.currentTimeMillis()
        if (existing.exists()) {
            docRef.update(
                mapOf(
                    "readAtMillis" to now,
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        } else {
            docRef.set(
                mapOf(
                    "userId" to uid,
                    "announcementId" to announcementId.take(128),
                    "clientId" to clientId.take(128),
                    "clientName" to clientName.trim().ifBlank { "Aluno" }.take(100),
                    "readAtMillis" to now,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        }
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.WRITE, "users/$uidOrUnknown/announcement_reads")
        Result.failure(e)
    }

    // --- Post-Workout Feedback ---
    suspend fun addWorkoutFeedback(
        clientId: String,
        clientName: String,
        planId: String,
        planTitle: String,
        rpe: Int,
        feeling: String,
        note: String
    ): Result<String> = try {
        val uid = requireUserId()
        val now = System.currentTimeMillis()
        val safeRpe = rpe.coerceIn(1, 10)
        val safeFeeling = when (feeling) {
            "LEVE", "PESADO" -> feeling
            else -> "IDEAL"
        }
        val cleanName = clientName.trim().ifBlank { "Aluno" }.take(100)
        val cleanTitle = planTitle.trim().ifBlank { "Treino" }.take(120)
        val cleanNote = note.trim().take(400)
        val docRef = userDoc(uid).collection("workout_feedback").document()
        docRef.set(
            mapOf(
                "userId" to uid,
                "clientId" to clientId.take(128),
                "clientName" to cleanName,
                "planId" to planId.take(128),
                "planTitle" to cleanTitle,
                "rpe" to safeRpe,
                "feeling" to safeFeeling,
                "note" to cleanNote,
                "timestampMillis" to now,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
        ).await()

        try {
            val feelingPt = when (safeFeeling) {
                "LEVE" -> "Leve"
                "PESADO" -> "Pesado"
                else -> "Ideal"
            }
            val summaryBase = "Feedback pós-treino ($feelingPt · RPE $safeRpe/10) em $cleanTitle"
            val summary = if (cleanNote.isNotBlank()) "$summaryBase: \"$cleanNote\"" else summaryBase
            userDoc(uid).collection("pt_notifications").document().set(
                mapOf(
                    "userId" to uid,
                    "clientId" to clientId.take(128),
                    "clientName" to cleanName,
                    "type" to "FEEDBACK",
                    "summary" to summary.take(400),
                    "weekKey" to "",
                    "read" to false,
                    "timestampMillis" to now,
                    "createdAt" to FieldValue.serverTimestamp(),
                    "updatedAt" to FieldValue.serverTimestamp()
                )
            ).await()
        } catch (_: Exception) {
            // Non-blocking notification failure
        }

        Result.success(docRef.id)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.CREATE, "users/$uidOrUnknown/workout_feedback")
        Result.failure(e)
    }

    suspend fun deleteWorkoutFeedback(feedbackId: String): Result<Unit> = try {
        val uid = requireUserId()
        userDoc(uid).collection("workout_feedback").document(feedbackId).delete().await()
        Result.success(Unit)
    } catch (e: CancellationException) {
        throw e
    } catch (e: Exception) {
        handleFirestoreError(e, OperationType.DELETE, "users/$uidOrUnknown/workout_feedback/$feedbackId")
        Result.failure(e)
    }

    private fun generatePortalCode(): String {
        val chars = "abcdefghjkmnpqrstuvwxyz23456789"
        return "ns_" + (1..14).map { chars.random() }.joinToString("")
    }

    private val uidOrUnknown: String
        get() = auth.currentUser?.uid ?: "unauthenticated"
}
