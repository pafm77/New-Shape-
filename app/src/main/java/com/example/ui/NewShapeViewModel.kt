package com.example.ui

import android.util.Log
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.example.data.FirestoreStudioRepository
import com.example.data.ImportResult
import com.example.data.SeedCatalog
import com.example.data.model.*
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.*
import kotlinx.coroutines.launch
import kotlinx.coroutines.isActive
import java.util.Calendar

enum class AppRole {
    ROLE_SELECTOR, PT, STUDENT
}

data class BookingWithSession(
    val booking: BookingRecord,
    val session: TrainingSessionRecord
)

data class PendingConfirmationCard(
    val client: ClientRecord,
    val week: TrainingWeekRecord,
    val items: List<BookingWithSession>,
    val requestedAtMillis: Long,
    val isCancelledAll: Boolean,
    val isAltered: Boolean
)

data class UndoConfirmationSnapshot(
    val clientName: String,
    val bookings: List<BookingRecord>
)

sealed interface StudioStreamState {
    data object Loading : StudioStreamState
    data class Ready(val data: StudioUiState) : StudioStreamState
    data class Error(val message: String) : StudioStreamState
}

data class StudioUiState(
    val currentUserId: String = "",
    val currentUserEmail: String = "",
    val isSuperAdmin: Boolean = false,
    val ownPtAccount: PtAccountRecord? = null,
    val allPtAccounts: List<PtAccountRecord> = emptyList(),
    val ptNotifications: List<PtNotificationRecord> = emptyList(),
    val pendingWhatsAppPrompt: StudentWhatsAppAlertPrompt? = null,
    val role: AppRole = AppRole.ROLE_SELECTOR,
    val activeStudentId: String? = null,
    val selectedWeekKey: String = "",
    val clients: List<ClientRecord> = emptyList(),
    val weeks: List<TrainingWeekRecord> = emptyList(),
    val sessions: List<TrainingSessionRecord> = emptyList(),
    val bookings: List<BookingRecord> = emptyList(),
    val weekResponses: List<WeekResponseRecord> = emptyList(),
    val payments: List<PaymentRecord> = emptyList(),
    val fidelizacoes: List<FidelizacaoRecord> = emptyList(),
    val exercises: List<ExerciseRecord> = emptyList(),
    val workoutPlans: List<WorkoutPlanRecord> = emptyList(),
    val workoutPlanItems: List<WorkoutPlanItemRecord> = emptyList(),
    val physicalAssessments: List<PhysicalAssessmentRecord> = emptyList(),
    val messageTemplates: List<MessageTemplateRecord> = emptyList(),
    val workoutLoadLogs: List<WorkoutLoadLogRecord> = emptyList(),
    val waitlistEntries: List<WaitlistEntryRecord> = emptyList(),
    val studioAnnouncements: List<StudioAnnouncementRecord> = emptyList(),
    val announcementReads: List<AnnouncementReadRecord> = emptyList(),
    val workoutFeedback: List<WorkoutFeedbackRecord> = emptyList(),
    val settings: StudioSettingsRecord = StudioSettingsRecord(),
    val waitingWhatsAppReturn: Boolean = false,
    val undoSnapshot: UndoConfirmationSnapshot? = null,
    val statusBannerMessage: String? = null,
    val includeFullHistory: Boolean = false,
    val paymentsLoaded: Boolean = false,
    val profileDataReadiness: ProfileDataReadiness = ProfileDataReadiness()
) {
    val isPtApproved: Boolean
        get() = hasStudioAccess(currentUserId, isSuperAdmin, ownPtAccount)

    val unreadPtNotificationsCount: Int
        get() = ptNotifications.count { !it.read }

    val pendingPtApprovalsCount: Int
        get() = allPtAccounts.count { it.status == "PENDING" }

    val activeWeek: TrainingWeekRecord?
        get() = weeks.find { it.weekKey == selectedWeekKey }
            ?: SeedCatalog.pickDefaultWeekForDate(weeks)

    val activeStudent: ClientRecord?
        get() = clients.find { it.id == activeStudentId && it.active }

    val pendingQueue: List<PendingConfirmationCard>
        get() {
            val nowMs = System.currentTimeMillis()
            val pendingStatuses = setOf(
                BookingStatus.PENDING.name,
                BookingStatus.ALTERED.name,
                BookingStatus.CANCELLED.name
            )
            val sessionMap = sessions.associateBy { it.id }
            val clientMap = clients.associateBy { it.id }
            val weekMap = weeks.associateBy { it.weekKey }

            return bookings
                .filter { it.status in pendingStatuses }
                .groupBy { it.clientId to it.weekKey }
                .mapNotNull { (key, list) ->
                    val client = clientMap[key.first] ?: return@mapNotNull null
                    val week = weekMap[key.second] ?: return@mapNotNull null
                    val items = list.mapNotNull { b ->
                        val s = sessionMap[b.sessionId] ?: return@mapNotNull null
                        if (s.startMillis > 0L && s.startMillis <= nowMs) return@mapNotNull null
                        BookingWithSession(b, s)
                    }.sortedBy { it.session.startMillis }
                    if (items.isEmpty()) return@mapNotNull null
                    val activeBookings = items.map { it.booking }
                    val isCancelledAll = activeBookings.all { it.status == BookingStatus.CANCELLED.name }
                    val isAltered = !isCancelledAll && activeBookings.any { it.status == BookingStatus.ALTERED.name }
                    PendingConfirmationCard(
                        client = client,
                        week = week,
                        items = items,
                        requestedAtMillis = activeBookings.minOf { it.requestedAtMillis },
                        isCancelledAll = isCancelledAll,
                        isAltered = isAltered
                    )
                }
                .sortedBy { it.requestedAtMillis }
        }

    val currentMonthYear: String
        get() {
            val cal = Calendar.getInstance()
            return String.format("%04d-%02d", cal.get(Calendar.YEAR), cal.get(Calendar.MONTH) + 1)
        }

    val currentMonthLabel: String
        get() {
            val cal = Calendar.getInstance()
            val months = arrayOf("Jan", "Fev", "Mar", "Abr", "Mai", "Jun", "Jul", "Ago", "Set", "Out", "Nov", "Dez")
            return "${months[cal.get(Calendar.MONTH)]} ${cal.get(Calendar.YEAR)}"
        }

    private val payingPayments: List<PaymentRecord>
        get() {
            val otherIds = clients.filter { it.isOtherNonPayingClient() }.map { it.id }.toSet()
            return if (otherIds.isEmpty()) payments else payments.filter { it.clientId !in otherIds }
        }

    val currentMonthRevenueEur: Double
        get() = payingPayments.filter { it.paid && it.monthYear == currentMonthYear }.sumOf { it.amountEur }

    val currentMonthPaymentsCount: Int
        get() = payingPayments.count { it.paid && it.monthYear == currentMonthYear }

    val totalRevenueEur: Double
        get() = payingPayments.filter { it.paid }.sumOf { it.amountEur }

    val paidPaymentsCount: Int
        get() = payingPayments.count { it.paid }

    val monthlyAverageRevenueEur: Double
        get() {
            val paid = payingPayments.filter { it.paid }
            if (paid.isEmpty()) return 0.0
            val distinctMonths = paid.map { it.monthYear }.distinct().size.coerceAtLeast(1)
            return totalRevenueEur / distinctMonths
        }

    val avgMonthlyPerStudentEur: Double
        get() {
            val paid = payingPayments.filter { it.paid }
            if (paid.isEmpty()) return 0.0
            val studentMonthPairs = paid.map { "${it.clientId}__${it.monthYear}" }.distinct().size.coerceAtLeast(1)
            return totalRevenueEur / studentMonthPairs
        }

    val currentMonthUniqueStudentsCount: Int
        get() = payingPayments.filter { it.paid && it.monthYear == currentMonthYear }
            .map { it.clientId }
            .distinct()
            .size

    val currentMonthAvgPerStudentEur: Double
        get() = if (currentMonthUniqueStudentsCount > 0) {
            currentMonthRevenueEur / currentMonthUniqueStudentsCount
        } else 0.0
}

class NewShapeViewModel(
    private val repository: FirestoreStudioRepository,
    private val currentUserId: String,
    private val currentUserEmail: String,
    private val account: PtAccountRecord?
) : ViewModel() {

    private val isSuperAdmin: Boolean = isSuperAdminEmail(currentUserEmail)

    private val _role = MutableStateFlow(AppRole.ROLE_SELECTOR)
    private val studentSelection = MutableStateFlow<StudentSelection?>(null)
    private val _selectedWeekKey = MutableStateFlow(SeedCatalog.formatWeekKey(SeedCatalog.mondayOf()))
    private val _waitingWhatsApp = MutableStateFlow(false)
    private val _undoSnapshot = MutableStateFlow<UndoConfirmationSnapshot?>(null)
    private val _statusBanner = MutableStateFlow<String?>(null)
    private val _pendingWhatsAppPrompt = MutableStateFlow<StudentWhatsAppAlertPrompt?>(null)
    private val _bookingActionBusy = MutableStateFlow(false)
    private val _includeFullHistory = MutableStateFlow(false)
    val bookingActionBusy: StateFlow<Boolean> = _bookingActionBusy.asStateFlow()

    // One-time fetched secondary collections (no permanent realtime listeners)
    private val _payments = MutableStateFlow<List<PaymentRecord>>(emptyList())
    private val _paymentsLoaded = MutableStateFlow(!isSuperAdmin)
    private val _trainingReady = MutableStateFlow(false)
    private val _assessmentsReady = MutableStateFlow(false)
    private val _exercises = MutableStateFlow(
        SeedCatalog.defaultExercises
            .map { it.copy(userId = currentUserId, custom = false) }
            .sortedWith(compareBy<ExerciseRecord> { it.muscleGroup }.thenBy { it.name })
    )
    private val _workoutPlans = MutableStateFlow<List<WorkoutPlanRecord>>(emptyList())
    private val _workoutPlanItems = MutableStateFlow<List<WorkoutPlanItemRecord>>(emptyList())
    private val _workoutLoadLogs = MutableStateFlow<List<WorkoutLoadLogRecord>>(emptyList())
    private val _workoutFeedback = MutableStateFlow<List<WorkoutFeedbackRecord>>(emptyList())
    private val _physicalAssessments = MutableStateFlow<List<PhysicalAssessmentRecord>>(emptyList())
    private val _messageTemplates = MutableStateFlow(
        SeedCatalog.defaultTemplates.map { it.copy(userId = currentUserId) }
    )
    private val _studioAnnouncements = MutableStateFlow<List<StudioAnnouncementRecord>>(emptyList())
    private val _announcementReads = MutableStateFlow<List<AnnouncementReadRecord>>(emptyList())

    private val paymentsGate = SecondaryRefreshGate()
    private val trainingGate = SecondaryRefreshGate()
    private val logsGate = SecondaryRefreshGate()
    private val feedbackGate = SecondaryRefreshGate()
    private val logsReady = MutableStateFlow(false)
    private val feedbackReady = MutableStateFlow(false)
    private val assessmentsGate = SecondaryRefreshGate()
    private val templatesGate = SecondaryRefreshGate()
    private val announcementsGate = SecondaryRefreshGate()
    private val paymentsFetched get() = !isSuperAdmin || paymentsGate.hasStartedOrLoaded
    private val assessmentsFetched get() = assessmentsGate.hasStartedOrLoaded
    private val announcementsFetched get() = announcementsGate.hasStartedOrLoaded
    private var bookedSyncJob: Job? = null
    private var lastBookedCandidates: Map<String, Pair<Int?, Int>> = emptyMap()

    private var undoTimerJob: Job? = null

    init {
        viewModelScope.launch {
            val res = repository.ensureSeeded(currentUserId, isSuperAdmin = isSuperAdmin)
            res.onFailure { e ->
                _statusBanner.value = e.localizedMessage ?: "Erro ao inicializar dados no Firestore."
            }
            val cal = SeedCatalog.mondayOf()
            val currentWeekKey = SeedCatalog.formatWeekKey(cal)
            repository.ensureWeekExists(cal.timeInMillis)
                .onSuccess { w -> _selectedWeekKey.value = w.weekKey }
                .onFailure { _selectedWeekKey.value = currentWeekKey }
            ensureTemplatesLoaded()
        }
    }

    fun toggleFullHistory() {
        _includeFullHistory.value = !_includeFullHistory.value
    }

    private fun launchSecondaryRefresh(
        gate: SecondaryRefreshGate,
        force: Boolean,
        label: String,
        load: suspend () -> Boolean
    ) {
        if (!gate.start(force)) return
        viewModelScope.launch {
            var success = false
            try {
                success = load()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                Log.w(TAG, label, e)
            } finally {
                val refresh = gate.finish(success)
                if (refresh && isActive) {
                    launchSecondaryRefresh(gate, true, label, load)
                }
            }
        }
    }

    fun ensurePaymentsLoaded(force: Boolean = false) {
        if (!isSuperAdmin) {
            _paymentsLoaded.value = true
            return
        }
        launchSecondaryRefresh(paymentsGate, force, "fetchPaymentsOnce failed") {
            repository.fetchPaymentsOnce(currentUserId)
                .onSuccess {
                    _payments.value = it
                    _paymentsLoaded.value = true
                }
                .onFailure { Log.w(TAG, "fetchPaymentsOnce failed", it) }
                .isSuccess
        }
    }

    fun ensureTrainingLoaded(force: Boolean = false) {
        ensureTrainingPlansLoaded(force)
        ensureAchievementHistoryLoaded(force)
    }

    fun ensureAchievementHistoryLoaded(force: Boolean = false) {
        ensureLogsLoaded(force)
        ensureFeedbackLoaded(force)
    }

    private fun ensureLogsLoaded(force: Boolean) {
        launchSecondaryRefresh(logsGate, force, "fetchWorkoutLoadLogsOnce failed") {
            logsReady.value = false
            repository.fetchWorkoutLoadLogsOnce(currentUserId)
                .onSuccess { _workoutLoadLogs.value = it }
                .onFailure { Log.w(TAG, "Load history fetch failed", it) }
                .isSuccess.also { logsReady.value = it }
        }
    }

    private fun ensureFeedbackLoaded(force: Boolean) {
        launchSecondaryRefresh(feedbackGate, force, "fetchWorkoutFeedbackOnce failed") {
            feedbackReady.value = false
            repository.fetchWorkoutFeedbackOnce(currentUserId)
                .onSuccess { _workoutFeedback.value = it }
                .onFailure { Log.w(TAG, "Feedback fetch failed", it) }
                .isSuccess.also { feedbackReady.value = it }
        }
    }

    private fun ensureTrainingPlansLoaded(force: Boolean) {
        launchSecondaryRefresh(trainingGate, force, "ensureTrainingLoaded failed") {
            _trainingReady.value = false
            coroutineScope {
                val exDef = async { repository.fetchExercisesOnce(currentUserId) }
                val plansDef = async { repository.fetchWorkoutPlansOnce(currentUserId) }
                val itemsDef = async { repository.fetchWorkoutPlanItemsOnce(currentUserId) }

                var complete = true
                fun markFailure(e: Throwable) {
                    if (e is CancellationException) throw e
                    complete = false
                    Log.w(TAG, "Training component fetch failed", e)
                }
                exDef.await().onSuccess { _exercises.value = it }.onFailure(::markFailure)
                plansDef.await().onSuccess { _workoutPlans.value = it }.onFailure(::markFailure)
                itemsDef.await().onSuccess { _workoutPlanItems.value = it }.onFailure(::markFailure)
                _trainingReady.value = complete
                complete
            }
        }
    }

    fun ensureAssessmentsLoaded(force: Boolean = false) {
        launchSecondaryRefresh(assessmentsGate, force, "fetchPhysicalAssessmentsOnce failed") {
            _assessmentsReady.value = false
            repository.fetchPhysicalAssessmentsOnce(currentUserId)
                .onSuccess { _physicalAssessments.value = it }
                .onFailure { Log.w(TAG, "fetchPhysicalAssessmentsOnce failed", it) }
                .isSuccess.also { _assessmentsReady.value = it }
        }
    }

    fun ensureTemplatesLoaded(force: Boolean = false) {
        launchSecondaryRefresh(templatesGate, force, "fetchTemplatesOnce failed") {
            repository.fetchTemplatesOnce(currentUserId)
                .onSuccess { list ->
                    _messageTemplates.value = SeedCatalog.mergeMessageTemplates(list)
                }
                .onFailure { Log.w(TAG, "fetchTemplatesOnce failed", it) }
                .isSuccess
        }
    }

    fun ensureAnnouncementsLoaded(force: Boolean = false) {
        launchSecondaryRefresh(announcementsGate, force, "ensureAnnouncementsLoaded failed") {
            coroutineScope {
                val annDef = async { repository.fetchStudioAnnouncementsOnce(currentUserId) }
                val readsDef = async { repository.fetchAnnouncementReadsOnce(currentUserId) }
                val announcements = annDef.await().onSuccess { _studioAnnouncements.value = it }
                val reads = readsDef.await().onSuccess { _announcementReads.value = it }
                listOfNotNull(announcements.exceptionOrNull(), reads.exceptionOrNull()).forEach {
                    if (it is CancellationException) throw it
                    Log.w(TAG, "Announcement component fetch failed", it)
                }
                announcements.isSuccess && reads.isSuccess
            }
        }
    }

    @OptIn(ExperimentalCoroutinesApi::class)
    private val scheduleDataFlow = _includeFullHistory.flatMapLatest { fullHistory ->
        combine(
            repository.observeWeeks(currentUserId, includeFullHistory = fullHistory),
            repository.observeSessions(currentUserId, includeFullHistory = fullHistory),
            repository.observeBookings(currentUserId, includeFullHistory = fullHistory),
            repository.observeWeekResponses(currentUserId, includeFullHistory = fullHistory)
        ) { weeks, sessions, bookings, responses ->
            ScheduleSlice(weeks, sessions, bookings, responses)
        }
    }

    private val baseDataFlow = combine(
        repository.observeClients(currentUserId).onEach { clients ->
            studentSelection.update { selection -> selection?.takeIf { it.resolve(clients) != null } }
        },
        scheduleDataFlow
    ) { clients, sched ->
        BaseSlice(clients, sched.weeks, sched.sessions, sched.bookings, sched.weekResponses)
    }

    private val mgmtDataFlow = combine(
        _payments,
        repository.observeFidelizacoes(currentUserId),
        _exercises,
        _workoutPlans,
        _workoutPlanItems
    ) { payments, fidelizacoes, exercises, plans, items ->
        MgmtSlice(payments, fidelizacoes, exercises, plans, items)
    }

    private val engagementDataFlow = combine(
        _studioAnnouncements,
        _announcementReads,
        _workoutFeedback
    ) { announcements, reads, feedback ->
        EngagementSlice(announcements, reads, feedback)
    }

    private val extraDataFlow = combine(
        _physicalAssessments,
        combine(
            _messageTemplates,
            repository.observeSettings(currentUserId)
        ) { templates, settings -> templates to settings },
        _workoutLoadLogs,
        repository.observeWaitlistEntries(currentUserId),
        engagementDataFlow
    ) { assessments, (templates, settings), loadLogs, waitlist, engagement ->
        ExtraSlice(
            physicalAssessments = assessments,
            messageTemplates = templates,
            settings = settings ?: StudioSettingsRecord(),
            workoutLoadLogs = loadLogs,
            waitlistEntries = waitlist,
            studioAnnouncements = engagement.studioAnnouncements,
            announcementReads = engagement.announcementReads,
            workoutFeedback = engagement.workoutFeedback
        )
    }

    private val ptAdminFlow = combine(
        flowOf(account),
        if (isSuperAdmin) repository.observeAllPtAccounts() else flowOf(emptyList()),
        repository.observePtNotifications(currentUserId),
        _pendingWhatsAppPrompt
    ) { ownPt, allPts, notifications, waPrompt ->
        PtAdminSlice(ownPt, allPts, notifications, waPrompt)
    }

    private val controlFlow = combine(
        _role,
        studentSelection,
        _selectedWeekKey,
        _waitingWhatsApp,
        combine(_undoSnapshot, _includeFullHistory, _paymentsLoaded) { undo, fullHist, payLoaded ->
            Triple(undo, fullHist, payLoaded)
        }
    ) { role, selection, weekKey, waitingWa, (undo, fullHist, payLoaded) ->
        ControlSlice(role, selection, weekKey, waitingWa, undo, fullHist, payLoaded)
    }

    val streamState: StateFlow<StudioStreamState> = combine(
        baseDataFlow,
        mgmtDataFlow,
        extraDataFlow,
        combine(controlFlow, ptAdminFlow) { ctrl, admin -> ctrl to admin },
        combine(_statusBanner, _trainingReady, _assessmentsReady, logsReady, feedbackReady) {
            banner, training, assessments, logs, feedback ->
            banner to ProfileDataReadiness(training, assessments, history = logs && feedback)
        }
    ) { base, mgmt, extra, (ctrl, admin), (banner, readiness) ->
        val uiState = StudioUiState(
            currentUserId = currentUserId,
            currentUserEmail = currentUserEmail,
            isSuperAdmin = isSuperAdmin,
            ownPtAccount = admin.ownPtAccount,
            allPtAccounts = admin.allPtAccounts,
            ptNotifications = admin.ptNotifications,
            pendingWhatsAppPrompt = admin.pendingWhatsAppPrompt,
            role = ctrl.role,
            activeStudentId = ctrl.selection?.resolve(base.clients)?.id,
            selectedWeekKey = ctrl.selectedWeekKey.ifBlank {
                SeedCatalog.pickDefaultWeekForDate(base.weeks)?.weekKey
                    ?: SeedCatalog.formatWeekKey(SeedCatalog.mondayOf())
            },
            clients = base.clients,
            weeks = base.weeks,
            sessions = base.sessions,
            bookings = base.bookings,
            weekResponses = base.weekResponses,
            payments = mgmt.payments,
            fidelizacoes = mgmt.fidelizacoes,
            exercises = mgmt.exercises,
            workoutPlans = mgmt.workoutPlans,
            workoutPlanItems = mgmt.workoutPlanItems,
            physicalAssessments = extra.physicalAssessments,
            messageTemplates = extra.messageTemplates,
            workoutLoadLogs = extra.workoutLoadLogs,
            waitlistEntries = extra.waitlistEntries,
            studioAnnouncements = extra.studioAnnouncements,
            announcementReads = extra.announcementReads,
            workoutFeedback = extra.workoutFeedback,
            settings = extra.settings,
            waitingWhatsAppReturn = ctrl.waitingWhatsAppReturn,
            undoSnapshot = ctrl.undoSnapshot,
            statusBannerMessage = banner,
            includeFullHistory = ctrl.includeFullHistory,
            paymentsLoaded = ctrl.paymentsLoaded,
            profileDataReadiness = readiness
        )
        StudioStreamState.Ready(uiState) as StudioStreamState
    }
        .catch { error ->
            val firestoreError = generateSequence(error) { it.cause }
                .filterIsInstance<FirebaseFirestoreException>()
                .firstOrNull()
            if (firestoreError == null && error is CancellationException) throw error
            val rootError = firestoreError ?: error
            Log.w(TAG, "Error observing Firestore studio streams", rootError)
            val isQuota = firestoreError?.code == FirebaseFirestoreException.Code.RESOURCE_EXHAUSTED ||
                (rootError.message?.contains("quota", ignoreCase = true) == true)
            val displayMsg = if (isQuota) {
                "Limite diário gratuito de leituras atingido. Os teus dados estão todos seguros e guardados — o acesso renova automaticamente às 08:00 (Portugal)."
            } else {
                rootError.localizedMessage ?: "Erro ao sincronizar dados com o Firestore."
            }
            emit(StudioStreamState.Error(displayMsg))
        }
        // A window of bookings can only flag drift. Verify counts on the server.
        .onEach { st ->
            val data = (st as? StudioStreamState.Ready)?.data
            val candidates = mutableMapOf<String, Pair<Int?, Int>>()
            if (data != null && data.isPtApproved && data.sessions.isNotEmpty()) {
                val visible = data.bookings.asSequence()
                    .filter { it.status == BookingStatus.CONFIRMED.name }
                    .groupingBy { it.sessionId }.eachCount()
                for (session in data.sessions) {
                    val count = visible[session.id] ?: 0
                    if (session.bookedCount != count) candidates[session.id] = session.bookedCount to count
                }
            }
            if (candidates == lastBookedCandidates) return@onEach
            bookedSyncJob?.cancel()
            lastBookedCandidates = candidates
            if (candidates.isEmpty()) return@onEach
            bookedSyncJob = viewModelScope.launch {
                delay(500L)
                repository.syncSessionBookedCounts(currentUserId, candidates.mapValues { it.value.first })
                    .onFailure { if (lastBookedCandidates == candidates) lastBookedCandidates = emptyMap() }
            }
        }
        .stateIn(
            scope = viewModelScope,
            started = SharingStarted.WhileSubscribed(120_000L),
            initialValue = StudioStreamState.Loading
        )

    private val currentData: StudioUiState?
        get() = (streamState.value as? StudioStreamState.Ready)?.data

    // --- Role Switching ---
    fun enterPtMode() {
        _role.value = AppRole.PT
    }

    // Only the explicit preview action of an approved trainer may choose
    // an initial profile. A student session never substitutes a classmate.
    fun enterStudentMode() {
        val data = currentData ?: return
        if (_role.value != AppRole.PT || !data.isPtApproved) return
        val preview = data.activeStudent ?: data.clients.firstOrNull { it.active }
        studentSelection.value = preview?.let { StudentSelection(it.id, it.loginPinHash) }
        _role.value = AppRole.STUDENT
    }

    fun enterStudentMode(studentId: String, verifiedHash: String) {
        if (_role.value != AppRole.ROLE_SELECTOR) return
        studentSelection.value = StudentSelection(studentId, verifiedHash)
        _role.value = AppRole.STUDENT
    }

    fun registerAndEnterStudentMode(
        name: String,
        phone: String,
        rgpdConsentNote: String = "",
        loginPinHash: String = ""
    ) {
        val existing = currentData?.clients?.find { it.phone == repository.normalizePortuguesePhone(phone) }
        if (existing != null) {
            _statusBanner.value = "O número já está registado. Entra com o teu perfil."
            return
        }
        val combinedNotes = listOf("Registado pelo aluno", rgpdConsentNote.trim())
            .filter { it.isNotBlank() }
            .joinToString(" · ")
        viewModelScope.launch {
            repository.addClient(
                name = name,
                phone = phone,
                notes = combinedNotes,
                newClient = true,
                loginPinHash = loginPinHash
            )
                .onSuccess { newId ->
                    enterStudentMode(newId, loginPinHash)
                }
                .onFailure { _statusBanner.value = it.localizedMessage ?: "Erro ao registar aluno." }
        }
    }

    fun updateClientPinHash(
        clientId: String,
        loginPinHash: String,
        expectedHash: String,
        successMessage: String,
        onDone: (Boolean) -> Unit = {}
    ) {
        viewModelScope.launch {
            repository.updateClientPinHash(currentUserId, clientId, loginPinHash, expectedHash)
                .onSuccess {
                    if (successMessage.isNotBlank()) {
                        _statusBanner.value = successMessage
                    }
                    onDone(true)
                }
                .onFailure {
                    _statusBanner.value = it.localizedMessage ?: "Erro ao atualizar PIN."
                    onDone(false)
                }
        }
    }

    fun deleteClientAccount(client: ClientRecord, onDone: (Boolean) -> Unit = {}) {
        if (!isSuperAdmin) return
        viewModelScope.launch {
            repository.deleteClientAccount(client.id)
                .onSuccess {
                    studentSelection.update { it?.takeUnless { selected -> selected.id == client.id } }
                    if (paymentsFetched) ensurePaymentsLoaded(force = true)
                    if (trainingGate.hasStartedOrLoaded) ensureTrainingPlansLoaded(true)
                    if (logsGate.hasStartedOrLoaded) ensureLogsLoaded(true)
                    if (feedbackGate.hasStartedOrLoaded) ensureFeedbackLoaded(true)
                    if (assessmentsFetched) ensureAssessmentsLoaded(force = true)
                    if (announcementsFetched) ensureAnnouncementsLoaded(force = true)
                    _statusBanner.value = "Conta de ${client.name} eliminada permanentemente."
                    onDone(true)
                }
                .onFailure {
                    _statusBanner.value = it.localizedMessage ?: "Erro ao eliminar conta do aluno."
                    onDone(false)
                }
        }
    }

    fun selectStudentProfile(studentId: String) {
        val data = currentData ?: return
        if (_role.value != AppRole.PT || !data.isPtApproved) return
        val student = data.clients.find { it.id == studentId && it.active } ?: return
        studentSelection.value = StudentSelection(student.id, student.loginPinHash)
    }

    fun backToRoleSelector() {
        studentSelection.value = null
        _role.value = AppRole.ROLE_SELECTOR
    }

    fun clearBanner() {
        _statusBanner.value = null
    }

    fun confirmReturnedFromWhatsApp() {
        _waitingWhatsApp.value = false
    }

    fun dismissWhatsAppPrompt() {
        _pendingWhatsAppPrompt.value = null
    }

    // --- Admin PT Approvals & PT Notifications ---
    fun reviewPtAccount(ptUid: String, status: String) {
        if (!isSuperAdmin) return
        viewModelScope.launch {
            repository.reviewPtAccount(ptUid, status)
                .onSuccess {
                    _statusBanner.value = if (status == "APPROVED") "Registo do PT aprovado!" else "Registo do PT recusado."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun markPtNotificationRead(notificationId: String) {
        viewModelScope.launch {
            repository.markPtNotificationRead(notificationId)
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun markAllPtNotificationsRead() {
        val unreadIds = currentData?.ptNotifications?.filter { !it.read }?.map { it.id }.orEmpty()
        if (unreadIds.isEmpty()) return
        viewModelScope.launch {
            repository.markAllPtNotificationsRead(unreadIds)
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deletePtNotification(notificationId: String) {
        viewModelScope.launch {
            repository.deletePtNotification(notificationId)
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Week Navigation ---
    fun jumpToCurrentWeek() {
        val data = currentData
        viewModelScope.launch {
            val cal = SeedCatalog.mondayOf()
            val existing = data?.weeks?.firstOrNull { SeedCatalog.isWeekContainingDate(it, cal.timeInMillis) }
            if (existing != null) {
                _selectedWeekKey.value = existing.weekKey
            } else {
                val targetKey = SeedCatalog.formatWeekKey(cal)
                repository.ensureWeekExists(cal.timeInMillis)
                    .onFailure { _statusBanner.value = it.localizedMessage }
                _selectedWeekKey.value = targetKey
            }
        }
    }

    fun shiftWeek(deltaWeeks: Int) {
        if (deltaWeeks == 0) {
            jumpToCurrentWeek()
            return
        }
        val data = currentData ?: return
        val currentWeek = data.activeWeek ?: return
        viewModelScope.launch {
            val cal = SeedCatalog.mondayOf(currentWeek.startDateMillis).apply {
                add(Calendar.DAY_OF_YEAR, deltaWeeks * 7)
            }
            val existing = data.weeks.firstOrNull { SeedCatalog.isWeekContainingDate(it, cal.timeInMillis) }
            if (existing != null) {
                _selectedWeekKey.value = existing.weekKey
            } else {
                val targetKey = SeedCatalog.formatWeekKey(cal)
                repository.ensureWeekExists(cal.timeInMillis)
                    .onFailure { _statusBanner.value = it.localizedMessage }
                _selectedWeekKey.value = targetKey
            }
        }
    }

    fun toggleWeekPublished(week: TrainingWeekRecord) {
        val data = currentData
        val nextPublished = !week.published
        viewModelScope.launch {
            repository.setWeekPublished(week, nextPublished)
                .onSuccess {
                    if (nextPublished && data != null) {
                        val fixedCount = repository.applyFixedSchedulesForWeek(
                            targetWeek = week,
                            clients = data.clients,
                            existingSessions = data.sessions,
                            existingBookings = data.bookings,
                            weekResponses = data.weekResponses
                        ).getOrNull()?.first ?: 0
                        _statusBanner.value = if (fixedCount > 0) {
                            "Semana publicada! $fixedCount horário(s) fixo(s) enviados para Por confirmar."
                        } else {
                            "Semana publicada para os alunos!"
                        }
                    } else {
                        _statusBanner.value = if (nextPublished) "Semana publicada para os alunos!" else "Semana despublicada."
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun updateClientFixedSlots(
        client: ClientRecord,
        fixedSlots: List<String>,
        applyToActiveWeek: Boolean = true
    ) {
        val data = currentData
        val activeWeek = data?.weeks?.find { it.weekKey == _selectedWeekKey.value }
            ?: data?.weeks?.firstOrNull()
        val normalized = SeedCatalog.normalizeFixedSlots(fixedSlots)
        viewModelScope.launch {
            repository.updateClientFixedSlots(client.id, normalized)
                .onSuccess {
                    var createdBookings = 0
                    if (applyToActiveWeek && activeWeek != null && normalized.isNotEmpty() && client.active && data != null) {
                        createdBookings = repository.applyFixedSchedulesForWeek(
                            targetWeek = activeWeek,
                            clients = listOf(client.copy(fixedSlots = normalized)),
                            existingSessions = data.sessions,
                            existingBookings = data.bookings,
                            weekResponses = data.weekResponses,
                            onlyClientId = client.id
                        ).getOrNull()?.first ?: 0
                    }
                    _statusBanner.value = if (createdBookings > 0) {
                        "Dias fixos de ${client.name} guardados! $createdBookings marcação(ões) enviada(s) para Por confirmar."
                    } else {
                        "Dias fixos de ${client.name} guardados!"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun applyFixedSchedulesToWeek(targetWeek: TrainingWeekRecord) {
        val data = currentData ?: return
        viewModelScope.launch {
            repository.applyFixedSchedulesForWeek(
                targetWeek = targetWeek,
                clients = data.clients,
                existingSessions = data.sessions,
                existingBookings = data.bookings,
                weekResponses = data.weekResponses
            ).onSuccess { (createdBookings, _) ->
                _statusBanner.value = if (createdBookings > 0) {
                    "$createdBookings marcação(ões) de horário fixo criada(s) em Por confirmar!"
                } else {
                    "Todos os horários fixos já estão aplicados nesta semana."
                }
            }.onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun createSessions(
        week: TrainingWeekRecord,
        selectedDays: Set<Int>,
        hour: Int,
        minute: Int,
        durationMinutes: Int,
        capacity: Int,
        note: String,
        ptPrivatePersonal: Boolean = false
    ) {
        if (selectedDays.isEmpty()) return
        val effectivePrivate = shouldBePtPrivatePersonal(ptPrivatePersonal, capacity, note)
        viewModelScope.launch {
            repository.createSessions(week, selectedDays, hour, minute, durationMinutes, capacity, note, effectivePrivate)
                .onSuccess {
                    _statusBanner.value = if (effectivePrivate) {
                        "Horário(s) personalizado(s) (Só PT) criado(s) com sucesso."
                    } else {
                        "Treino(s) criado(s) com sucesso."
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun updateSession(session: TrainingSessionRecord) {
        viewModelScope.launch {
            repository.updateSession(session)
                .onSuccess { _statusBanner.value = "Treino atualizado." }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deleteSession(sessionId: String) {
        val data = currentData
        val bookings = data?.bookings.orEmpty()
        val session = data?.sessions?.find { it.id == sessionId }
        viewModelScope.launch {
            repository.deleteSession(sessionId, bookings, session)
                .onSuccess {
                    _statusBanner.value = "Treino apagado."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun createPrivatePersonalTraining(
        clientId: String,
        clientName: String,
        dateMillis: Long,
        hour: Int,
        minute: Int,
        durationMinutes: Int,
        note: String
    ) {
        viewModelScope.launch {
            repository.createPrivatePersonalSessionAndBooking(
                clientId = clientId,
                dateMillis = dateMillis,
                hour = hour,
                minute = minute,
                durationMinutes = durationMinutes,
                note = note
            )
                .onSuccess {
                    _statusBanner.value = "Treino personalizado (oculto) marcado para $clientName ✓"
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun duplicatePreviousWeek(targetWeek: TrainingWeekRecord) {
        val data = currentData ?: return
        viewModelScope.launch {
            val cal = Calendar.getInstance().apply {
                timeInMillis = targetWeek.startDateMillis
                add(Calendar.DAY_OF_YEAR, -7)
            }
            val prevKey = SeedCatalog.formatWeekKey(cal)
            val prevWeek = data.weeks.find { it.weekKey == prevKey }
            val prevSessions = data.sessions.filter { it.weekKey == prevKey }
            if (prevSessions.isEmpty()) {
                _statusBanner.value = "A semana anterior não tem treinos para duplicar."
                return@launch
            }
            val existingTarget = data.sessions.filter { it.weekKey == targetWeek.weekKey }
            val prevBookings = data.bookings.filter { it.weekKey == prevKey }
            val existingTargetBookings = data.bookings.filter { it.weekKey == targetWeek.weekKey }
            repository.duplicatePreviousWeek(
                targetWeek = targetWeek,
                prevSessions = prevSessions,
                existingTargetSessions = existingTarget,
                prevBookings = prevBookings,
                existingTargetBookings = existingTargetBookings
            )
                .onSuccess { res ->
                    val count = res.createdSessions.size
                    val privateBookingsCount = res.createdBookings.size
                    val mergedSessions = data.sessions + res.createdSessions
                    val mergedBookings = data.bookings + res.createdBookings
                    val fixedCount = repository.applyFixedSchedulesForWeek(
                        targetWeek = targetWeek,
                        clients = data.clients,
                        existingSessions = mergedSessions,
                        existingBookings = mergedBookings,
                        weekResponses = data.weekResponses
                    ).getOrNull()?.first ?: 0
                    var copiedDayTypes = false
                    if (prevWeek != null &&
                        prevWeek.showDayWorkoutTypes &&
                        prevWeek.dayWorkoutTypes.isNotEmpty() &&
                        !targetWeek.showDayWorkoutTypes &&
                        targetWeek.dayWorkoutTypes.isEmpty()
                    ) {
                        copiedDayTypes = repository.updateWeekDayWorkoutTypes(
                            weekKey = targetWeek.weekKey,
                            showDayWorkoutTypes = true,
                            dayWorkoutTypes = prevWeek.dayWorkoutTypes
                        ).isSuccess
                    }
                    val parts = mutableListOf<String>()
                    if (count > 0) parts.add("$count treino(s) copiado(s)")
                    if (privateBookingsCount > 0) parts.add("$privateBookingsCount marcação(ões) privada(s) PT")
                    if (fixedCount > 0) parts.add("$fixedCount horário(s) fixo(s) em Por confirmar")
                    if (copiedDayTypes) parts.add("tipos de treino por dia copiados")
                    _statusBanner.value = if (parts.isEmpty()) {
                        "Esta semana já tem todos os treinos e horários fixos da semana anterior."
                    } else {
                        "Semana duplicada: ${parts.joinToString(" · ")} ✓"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun updateWeekDayWorkoutTypes(
        week: TrainingWeekRecord,
        showDayWorkoutTypes: Boolean,
        dayWorkoutTypes: Map<String, String>
    ) {
        viewModelScope.launch {
            repository.updateWeekDayWorkoutTypes(
                weekKey = week.weekKey,
                showDayWorkoutTypes = showDayWorkoutTypes,
                dayWorkoutTypes = dayWorkoutTypes
            )
                .onSuccess {
                    val activeCount = dayWorkoutTypes.values.count { it.isNotBlank() }
                    _statusBanner.value = if (showDayWorkoutTypes && activeCount > 0) {
                        "Tipos de treino guardados ($activeCount dia(s)) ✓"
                    } else {
                        "Tipos de treino por dia desativados para esta semana ✓"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun updateWeekDayWorkoutTypesForDate(
        mondayMillis: Long,
        showDayWorkoutTypes: Boolean,
        dayWorkoutTypes: Map<String, String>
    ) {
        viewModelScope.launch {
            repository.updateWeekDayWorkoutTypesForDate(
                mondayMillis = mondayMillis,
                showDayWorkoutTypes = showDayWorkoutTypes,
                dayWorkoutTypes = dayWorkoutTypes
            )
                .onSuccess {
                    val activeCount = dayWorkoutTypes.values.count { it.isNotBlank() }
                    _statusBanner.value = if (showDayWorkoutTypes && activeCount > 0) {
                        "Tipos de treino guardados ($activeCount dia(s)) ✓"
                    } else {
                        "Tipos de treino por dia desativados para esta semana ✓"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Bookings & Confirmations ---
    fun confirmCardAndNotify(card: PendingConfirmationCard) {
        val sessionMap = currentData?.sessions?.associateBy { it.id }.orEmpty()
        viewModelScope.launch {
            val snapshots = card.items.map { it.booking }
            repository.confirmClientBookings(snapshots, sessionMap)
                .onSuccess {
                    _waitingWhatsApp.value = true
                    _undoSnapshot.value = UndoConfirmationSnapshot(card.client.name, snapshots)
                    undoTimerJob?.cancel()
                    undoTimerJob = viewModelScope.launch {
                        delay(10_000L)
                        _undoSnapshot.value = null
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun confirmCardSilently(card: PendingConfirmationCard) {
        val sessionMap = currentData?.sessions?.associateBy { it.id }.orEmpty()
        viewModelScope.launch {
            val snapshots = card.items.map { it.booking }
            repository.confirmClientBookings(snapshots, sessionMap)
                .onSuccess {
                    _statusBanner.value = "Confirmado para ${card.client.name} ✓ (sem envio de mensagem)"
                    _undoSnapshot.value = UndoConfirmationSnapshot(card.client.name, snapshots)
                    undoTimerJob?.cancel()
                    undoTimerJob = viewModelScope.launch {
                        delay(10_000L)
                        _undoSnapshot.value = null
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun undoLastConfirmation() {
        val snapshot = _undoSnapshot.value ?: return
        val sessionMap = currentData?.sessions?.associateBy { it.id }.orEmpty()
        undoTimerJob?.cancel()
        _undoSnapshot.value = null
        viewModelScope.launch {
            repository.restoreBookings(snapshot.bookings, sessionMap)
                .onSuccess { _statusBanner.value = "${snapshot.clientName} voltou para a fila." }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun rejectBooking(booking: BookingRecord) {
        val session = currentData?.sessions?.find { it.id == booking.sessionId }
        viewModelScope.launch {
            repository.removeBooking(booking.id, booking = booking, session = session)
                .onSuccess { _waitingWhatsApp.value = true }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun acceptBookingSilently(booking: BookingRecord, clientName: String = "") {
        val sessionMap = currentData?.sessions?.associateBy { it.id }.orEmpty()
        viewModelScope.launch {
            repository.confirmClientBookings(listOf(booking), sessionMap)
                .onSuccess {
                    _statusBanner.value = if (clientName.isNotBlank()) {
                        "$clientName aceite ✓ (envia a mensagem no final quando quiseres)"
                    } else {
                        "Marcação aceite ✓"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun acceptBookingsSilently(bookingsToAccept: List<BookingRecord>) {
        if (bookingsToAccept.isEmpty()) return
        val sessionMap = currentData?.sessions?.associateBy { it.id }.orEmpty()
        viewModelScope.launch {
            repository.confirmClientBookings(bookingsToAccept, sessionMap)
                .onSuccess {
                    _statusBanner.value = "${bookingsToAccept.size} marcação(ões) aceite(s) ✓"
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun rejectBookingSilently(booking: BookingRecord, clientName: String = "") {
        val session = currentData?.sessions?.find { it.id == booking.sessionId }
        viewModelScope.launch {
            repository.removeBooking(booking.id, booking = booking, session = session)
                .onSuccess {
                    _statusBanner.value = if (clientName.isNotBlank()) {
                        "Pedido de $clientName recusado."
                    } else {
                        "Pedido recusado."
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun moveBooking(booking: BookingRecord, newSessionId: String) {
        val oldSession = currentData?.sessions?.find { it.id == booking.sessionId }
        viewModelScope.launch {
            repository.moveBookingToSession(booking, newSessionId, oldSession)
                .onSuccess { _waitingWhatsApp.value = true }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun swapStudentBooking(
        booking: BookingRecord,
        newSession: TrainingSessionRecord,
        clientName: String = ""
    ) {
        val oldSession = currentData?.sessions?.find { it.id == booking.sessionId }
        viewModelScope.launch {
            repository.swapBookingToSession(booking, newSession, oldSession)
                .onSuccess {
                    _statusBanner.value = if (clientName.isNotBlank()) {
                        "Horário de $clientName trocado para ${newSession.dateLabel} às ${newSession.timeLabel}."
                    } else {
                        "Horário trocado para ${newSession.dateLabel} às ${newSession.timeLabel}."
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun addManualClientToSession(sessionId: String, weekKey: String, clientId: String) {
        viewModelScope.launch {
            repository.addManualBooking(sessionId, weekKey, clientId)
                .onSuccess { _statusBanner.value = "Treino marcado como Confirmado ✓" }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun removeBooking(bookingId: String) {
        val data = currentData
        val booking = data?.bookings?.find { it.id == bookingId }
        val session = booking?.let { b -> data.sessions.find { it.id == b.sessionId } }
        viewModelScope.launch {
            repository.removeBooking(
                bookingId = bookingId,
                booking = booking,
                session = session
            )
                .onSuccess {
                    _statusBanner.value = "Treino removido."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun setBookingAttendance(bookingId: String, attendanceStatus: String) {
        viewModelScope.launch {
            repository.setBookingAttendance(bookingId, attendanceStatus)
                .onSuccess {
                    _statusBanner.value = when (attendanceStatus) {
                        "PRESENT" -> "Presença confirmada."
                        "ABSENT" -> "Falta registada."
                        else -> "Registo de presença limpo."
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun markClientReminded(weekKey: String, clientId: String) {
        viewModelScope.launch {
            repository.upsertWeekResponse(weekKey, clientId, "REMINDED")
                .onSuccess { _waitingWhatsApp.value = true }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    private fun StudioUiState?.wasUnavailable(weekKey: String, clientId: String): Boolean =
        this?.weekResponses?.any {
            it.weekKey == weekKey && it.clientId == clientId && it.status == "UNAVAILABLE"
        } == true

    fun submitStudentBookings(
        weekKey: String,
        clientId: String,
        selectedSessionIds: Set<String>
    ) {
        if (_bookingActionBusy.value) return
        val data = currentData
        val visibleSessions = data?.sessions?.filter { !it.isPtOnlyPersonalSession() }.orEmpty()
        val visibleSessionIds = visibleSessions.map { it.id }.toSet()
        val visibleSessionDayById = visibleSessions.associate { it.id to it.dayOfWeek }
        if (selectedSessionIds.any { it !in visibleSessionIds }) {
            _statusBanner.value = "Este horário é exclusivo de treino personalizado e não pode ser escolhido."
            return
        }

        // Enforce client weeklySessionLimit strictly
        val studentRecord = data?.clients?.find { it.id == clientId }
        val weeklyLimit = (studentRecord?.weeklySessionLimit ?: 0).coerceAtLeast(0)
        if (weeklyLimit > 0 && selectedSessionIds.size > weeklyLimit) {
            _statusBanner.value = "O teu pacote permite no máximo $weeklyLimit treino(s) por semana."
            return
        }

        // Enforce max 1 training per day
        val seenDays = mutableSetOf<Int>()
        for (sid in selectedSessionIds) {
            val day = visibleSessionDayById[sid]
            if (day != null && !seenDays.add(day)) {
                _statusBanner.value = "Só podes marcar 1 treino por dia. Remove o horário duplicado antes de guardar."
                return
            }
        }

        val existing = data?.bookings?.filter {
            it.weekKey == weekKey &&
                it.clientId == clientId &&
                it.status != BookingStatus.CANCELLED.name &&
                it.sessionId in visibleSessionIds
        }.orEmpty()
        val existingIds = existing.map { it.sessionId }.toSet()
        val isCancel = existing.isNotEmpty() && selectedSessionIds.isEmpty()
        val isModify = existing.isNotEmpty() && selectedSessionIds.isNotEmpty() &&
            existingIds != selectedSessionIds
        val clientName = studentRecord?.name ?: "Aluno"
        val weekLabel = data?.weeks?.find { it.weekKey == weekKey }?.label ?: weekKey
        val sessionMap = data?.sessions?.associateBy { it.id }.orEmpty()

        fun formatList(ids: Collection<String>): String =
            ids.mapNotNull { sessionMap[it] }
                .sortedBy { it.startMillis }
                .joinToString(", ") {
                    "${it.dateLabel} ${it.timeLabel.replace(":", "h")}"
                }

        viewModelScope.launch {
            _bookingActionBusy.value = true
            try {
                repository.submitStudentBookings(
                    weekKey = weekKey,
                    clientId = clientId,
                    selectedSessionIds = selectedSessionIds,
                    existingBookings = existing,
                    visibleSessionDayById = visibleSessionDayById,
                    sessionsById = sessionMap,
                    wasUnavailable = data.wasUnavailable(weekKey, clientId)
                )
                    .onSuccess {
                        if (isCancel) {
                            val removedText = formatList(existingIds)
                            val summary = "Cancelou os treinos da semana $weekLabel ($removedText)."
                            repository.createPtNotification(clientId, clientName, "CANCELLED", summary, weekKey)
                            val waMsg = "Olá! Sou $clientName. Cancelei o(s) meu(s) treino(s) na New Shape (semana $weekLabel): $removedText. Podes confirmar?"
                            _pendingWhatsAppPrompt.value = StudentWhatsAppAlertPrompt(
                                type = "CANCELLED",
                                title = "Treino cancelado — avisa o teu PT",
                                detail = "O teu PT já recebeu uma notificação na aplicação. Envia agora mensagem pelo WhatsApp para confirmar o cancelamento.",
                                whatsappMessage = waMsg
                            )
                            _statusBanner.value = "Cancelamento registado. Avisa o PT pelo WhatsApp."
                        } else if (isModify) {
                            val removedIds = existingIds - selectedSessionIds
                            val addedIds = selectedSessionIds - existingIds
                            val isPartialCancelOnly = removedIds.isNotEmpty() && addedIds.isEmpty()
                            if (isPartialCancelOnly) {
                                val removedText = formatList(removedIds)
                                val summary = "$clientName desmarcou o treino de $removedText (semana $weekLabel). Os restantes treinos mantêm-se confirmados."
                                repository.createPtNotification(clientId, clientName, "CANCELLED", summary, weekKey)
                                val waMsg = "Olá! Sou $clientName (New Shape). Tive de desmarcar o meu treino de $removedText (semana $weekLabel). Os restantes treinos mantêm-se marcados na app!"
                                _pendingWhatsAppPrompt.value = StudentWhatsAppAlertPrompt(
                                    type = "CANCELLED",
                                    title = "Treino desmarcado — avisa o teu PT",
                                    detail = "O teu lugar foi libertado e os restantes treinos confirmados mantêm-se ativos. Envia também mensagem pelo WhatsApp para avisar o PT.",
                                    whatsappMessage = waMsg
                                )
                                _statusBanner.value = "Treino desmarcado! Os restantes treinos mantêm-se confirmados."
                            } else {
                                val newText = formatList(selectedSessionIds)
                                val parts = mutableListOf<String>()
                                if (removedIds.isNotEmpty()) parts.add("saiu de ${formatList(removedIds)}")
                                if (addedIds.isNotEmpty()) parts.add("marcou ${formatList(addedIds)}")
                                val summary = "Alterou o horário da semana $weekLabel (${parts.joinToString(" · ")})."
                                repository.createPtNotification(clientId, clientName, "ALTERED", summary, weekKey)
                                val waMsg = "Olá! Sou $clientName. Alterei o meu horário de treino na New Shape (semana $weekLabel). Novo horário: $newText. Podes confirmar?"
                                _pendingWhatsAppPrompt.value = StudentWhatsAppAlertPrompt(
                                    type = "ALTERED",
                                    title = "Horário alterado — avisa o teu PT",
                                    detail = "O teu PT já foi notificado na aplicação. Envia agora mensagem pelo WhatsApp para confirmar o horário.",
                                    whatsappMessage = waMsg
                                )
                                _statusBanner.value = "Alteração guardada. Avisa o PT pelo WhatsApp."
                            }
                        } else {
                            _statusBanner.value = "Pedido recebido! Vais receber a confirmação no WhatsApp."
                        }
                    }
                    .onFailure { _statusBanner.value = it.localizedMessage }
            } finally {
                _bookingActionBusy.value = false
            }
        }
    }

    fun cancelSingleStudentBooking(weekKey: String, clientId: String, sessionIdToCancel: String) {
        if (_bookingActionBusy.value) return
        val data = currentData
        val sessionMap = data?.sessions?.associateBy { it.id }.orEmpty()
        val visibleSessions = data?.sessions?.filter { !it.isPtOnlyPersonalSession() }.orEmpty()
        val visibleSessionIds = visibleSessions.map { it.id }.toSet()
        val visibleSessionDayById = visibleSessions.associate { it.id to it.dayOfWeek }
        val existing = data?.bookings?.filter {
            it.weekKey == weekKey &&
                it.clientId == clientId &&
                it.status != BookingStatus.CANCELLED.name &&
                it.sessionId in visibleSessionIds
        }.orEmpty()
        val nextIds = existing.map { it.sessionId }.filter { it != sessionIdToCancel }.toSet()
        val clientName = data?.clients?.find { it.id == clientId }?.name ?: "Aluno"
        val weekLabel = data?.weeks?.find { it.weekKey == weekKey }?.label ?: weekKey
        val cancelledSession = sessionMap[sessionIdToCancel]
        val cancelledDesc = cancelledSession?.let { "${it.dateLabel} às ${it.timeLabel.replace(":", "h")}" } ?: "treino"

        viewModelScope.launch {
            _bookingActionBusy.value = true
            try {
                repository.submitStudentBookings(
                    weekKey = weekKey,
                    clientId = clientId,
                    selectedSessionIds = nextIds,
                    existingBookings = existing,
                    visibleSessionDayById = visibleSessionDayById,
                    sessionsById = sessionMap,
                    wasUnavailable = data.wasUnavailable(weekKey, clientId)
                )
                    .onSuccess {
                        val summary = "$clientName desmarcou o treino de $cancelledDesc (semana $weekLabel)."
                        repository.createPtNotification(clientId, clientName, "CANCELLED", summary, weekKey)
                        val waMsg = "Olá! Sou $clientName (New Shape). Tive de desmarcar o meu treino de $cancelledDesc (semana $weekLabel). Já atualizei na app!"
                        _pendingWhatsAppPrompt.value = StudentWhatsAppAlertPrompt(
                            type = "CANCELLED",
                            title = "Treino desmarcado — avisa o teu PT",
                            detail = "O teu lugar foi libertado e o teu PT já recebeu uma notificação na app. Envia também a mensagem pelo WhatsApp para confirmar.",
                            whatsappMessage = waMsg
                        )
                        _statusBanner.value = "Treino de $cancelledDesc desmarcado!"
                    }
                    .onFailure { _statusBanner.value = it.localizedMessage }
            } finally {
                _bookingActionBusy.value = false
            }
        }
    }

    fun swapSingleStudentBooking(
        weekKey: String,
        clientId: String,
        fromSessionId: String,
        toSessionId: String
    ) {
        if (_bookingActionBusy.value) return
        val data = currentData
        val sessionMap = data?.sessions?.associateBy { it.id }.orEmpty()
        val visibleSessions = data?.sessions?.filter { !it.isPtOnlyPersonalSession() }.orEmpty()
        val visibleSessionIds = visibleSessions.map { it.id }.toSet()
        val visibleSessionDayById = visibleSessions.associate { it.id to it.dayOfWeek }
        if (toSessionId !in visibleSessionIds) {
            _statusBanner.value = "Este horário é exclusivo de treino personalizado e não pode ser escolhido."
            return
        }
        val existing = data?.bookings?.filter {
            it.weekKey == weekKey &&
                it.clientId == clientId &&
                it.status != BookingStatus.CANCELLED.name &&
                it.sessionId in visibleSessionIds
        }.orEmpty()
        val oldSession = sessionMap[fromSessionId]
        val newSession = sessionMap[toSessionId]
        if (newSession != null) {
            val otherBookedDays = existing
                .filter { it.sessionId != fromSessionId }
                .mapNotNull { visibleSessionDayById[it.sessionId] }
                .toSet()
            if (newSession.dayOfWeek in otherBookedDays) {
                _statusBanner.value = "Já tens um treino marcado nesse dia (máx. 1 treino por dia)."
                return
            }
        }
        val nextIds = (existing.map { it.sessionId }.filter { it != fromSessionId } + toSessionId).toSet()
        val clientName = data?.clients?.find { it.id == clientId }?.name ?: "Aluno"
        val weekLabel = data?.weeks?.find { it.weekKey == weekKey }?.label ?: weekKey
        val oldDesc = oldSession?.let { "${it.dateLabel} às ${it.timeLabel.replace(":", "h")}" } ?: "horário anterior"
        val newDesc = newSession?.let { "${it.dateLabel} às ${it.timeLabel.replace(":", "h")}" } ?: "novo horário"

        viewModelScope.launch {
            _bookingActionBusy.value = true
            try {
                repository.submitStudentBookings(
                    weekKey = weekKey,
                    clientId = clientId,
                    selectedSessionIds = nextIds,
                    existingBookings = existing,
                    visibleSessionDayById = visibleSessionDayById,
                    sessionsById = sessionMap,
                    wasUnavailable = data.wasUnavailable(weekKey, clientId)
                )
                    .onSuccess {
                        val summary = "$clientName trocou o treino na semana $weekLabel: saiu de $oldDesc para $newDesc."
                        repository.createPtNotification(clientId, clientName, "ALTERED", summary, weekKey)
                        val waMsg = "Olá! Sou $clientName (New Shape). Troquei o meu treino da semana $weekLabel:\n• Anterior: $oldDesc\n• Novo horário: $newDesc\nJá atualizei na app!"
                        _pendingWhatsAppPrompt.value = StudentWhatsAppAlertPrompt(
                            type = "ALTERED",
                            title = "Horário trocado — avisa o teu PT",
                            detail = "O pedido de troca foi enviado e o teu PT já foi notificado na app. Envia também a mensagem pelo WhatsApp para confirmar.",
                            whatsappMessage = waMsg
                        )
                        _statusBanner.value = "Treino trocado para $newDesc!"
                    }
                    .onFailure { _statusBanner.value = it.localizedMessage }
            } finally {
                _bookingActionBusy.value = false
            }
        }
    }

    fun markStudentUnavailable(weekKey: String, clientId: String) {
        val data = currentData
        val visible = data?.sessions?.filterNot { it.isPtOnlyPersonalSession() }?.map { it.id }?.toSet().orEmpty()
        val existing = data?.bookings?.filter {
            it.weekKey == weekKey && it.clientId == clientId && it.status != BookingStatus.CANCELLED.name && it.sessionId in visible
        }.orEmpty()
        val clientName = data?.clients?.find { it.id == clientId }?.name ?: "Aluno"
        val weekLabel = data?.weeks?.find { it.weekKey == weekKey }?.label ?: weekKey
        val sessionMap = data?.sessions?.associateBy { it.id }.orEmpty()
        val removedText = existing.mapNotNull { sessionMap[it.sessionId] }
            .sortedBy { it.startMillis }
            .joinToString(", ") { "${it.dateLabel} ${it.timeLabel.replace(":", "h")}" }

        viewModelScope.launch {
            repository.upsertWeekResponse(weekKey, clientId, "UNAVAILABLE", existing, sessionMap)
                .onSuccess {
                    if (existing.isNotEmpty()) {
                        val summary = "Cancelou os treinos da semana $weekLabel ($removedText) e marcou 'Esta semana não posso'."
                        repository.createPtNotification(clientId, clientName, "UNAVAILABLE", summary, weekKey)
                        val waMsg = "Olá! Sou $clientName. Esta semana ($weekLabel) não vou poder treinar e cancelei o(s) horário(s): $removedText."
                        _pendingWhatsAppPrompt.value = StudentWhatsAppAlertPrompt(
                            type = "UNAVAILABLE",
                            title = "Treino cancelado — avisa o teu PT",
                            detail = "O teu PT já foi notificado na aplicação. Envia mensagem pelo WhatsApp para avisar que esta semana não podes treinar.",
                            whatsappMessage = waMsg
                        )
                    }
                    _statusBanner.value = "Registado: esta semana não podes treinar."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Clients ---
    fun addClient(
        name: String,
        phone: String,
        notes: String,
        trainingType: String = "GRUPO",
        weeklySessionLimit: Int = 0,
        birthDate: String = "",
        weeklyGoalSessions: Int = 0
    ) {
        if (name.isBlank()) return
        viewModelScope.launch {
            repository.addClient(
                name = name,
                phone = phone,
                notes = notes,
                trainingType = trainingType,
                weeklySessionLimit = weeklySessionLimit,
                birthDate = birthDate,
                weeklyGoalSessions = weeklyGoalSessions
            )
                .onSuccess { _statusBanner.value = "Cliente adicionado." }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun updateClient(client: ClientRecord) {
        viewModelScope.launch {
            repository.updateClient(client)
                .onSuccess { _statusBanner.value = "Dados do aluno guardados." }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun updateClientBirthDate(
        clientId: String,
        birthDate: String,
        onResult: ((Result<Unit>) -> Unit)? = null
    ) {
        viewModelScope.launch {
            val result = repository.updateClientBirthDate(clientId, birthDate)
            result
                .onSuccess { _statusBanner.value = "Data de nascimento guardada! Obrigado 🎂" }
                .onFailure { _statusBanner.value = it.localizedMessage }
            onResult?.invoke(result)
        }
    }

    fun setClientActive(client: ClientRecord, active: Boolean) {
        viewModelScope.launch {
            repository.setClientActive(client, active)
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun importClientsCsv(rawText: String, onResult: (ImportResult) -> Unit) {
        val existing = currentData?.clients.orEmpty()
        viewModelScope.launch {
            repository.importClientsCsv(rawText, existing)
                .onSuccess { onResult(it) }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Payments & Finances ---
    fun recordPayment(
        clientId: String,
        monthYear: String,
        monthLabel: String,
        amountEur: Double,
        note: String,
        durationMonths: Int = 1,
        seguroEur: Double = 0.0,
        joiaEur: Double = 0.0,
        skipAutoFidelizacao: Boolean = false
    ) {
        val months = if (durationMonths == 6 || durationMonths == 12) durationMonths else 1
        viewModelScope.launch {
            repository.recordPayment(
                clientId = clientId,
                monthYear = monthYear,
                monthLabel = monthLabel,
                amountEur = amountEur,
                note = note,
                durationMonths = months,
                seguroEur = seguroEur,
                joiaEur = joiaEur,
                skipAutoFidelizacao = skipAutoFidelizacao
            )
                .onSuccess {
                    ensurePaymentsLoaded(force = true)
                    val extrasParts = buildList {
                        if (seguroEur > 0.0) add("Seguro €${String.format("%.2f", seguroEur)}")
                        if (joiaEur > 0.0) add("Jóia €${String.format("%.2f", joiaEur)}")
                    }
                    val extrasSuffix = if (extrasParts.isNotEmpty()) " + ${extrasParts.joinToString(" + ")}" else ""
                    _statusBanner.value = when {
                        amountEur > 0.0 && months > 1 -> {
                            val perMonth = amountEur / months
                            "Fidelização ${months}m registada (€${String.format("%.2f", perMonth)}/mês)$extrasSuffix!"
                        }
                        amountEur > 0.0 -> "Mensalidade €${String.format("%.2f", amountEur)}$extrasSuffix registada!"
                        else -> "Pagamento (${extrasParts.joinToString(" + ")}) registado!"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deletePayment(paymentId: String) {
        viewModelScope.launch {
            repository.deletePayment(paymentId)
                .onSuccess { ensurePaymentsLoaded(force = true) }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun splitPaymentIntoFidelizacao(payment: PaymentRecord, durationMonths: Int) {
        val months = if (durationMonths == 12) 12 else 6
        viewModelScope.launch {
            repository.splitPaymentIntoFidelizacao(payment, months)
                .onSuccess {
                    ensurePaymentsLoaded(force = true)
                    val perMonth = payment.amountEur / months
                    _statusBanner.value = "Pagamento dividido por $months meses (€${String.format("%.2f", perMonth)}/mês) e adicionado em Fidelizações!"
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Fidelizações ---
    fun saveFidelizacao(
        clientId: String,
        durationMonths: Int,
        startDateMillis: Long,
        notes: String,
        existingId: String = "",
        customEndDateMillis: Long? = null
    ) {
        viewModelScope.launch {
            repository.saveFidelizacao(clientId, durationMonths, startDateMillis, notes, existingId, customEndDateMillis)
                .onSuccess {
                    val label = if (durationMonths == 1) "1 mês" else "$durationMonths meses"
                    _statusBanner.value = "Fidelização de $label guardada."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun renewFidelizacao(
        oldFidelizacaoId: String,
        clientId: String,
        durationMonths: Int,
        startDateMillis: Long,
        notes: String,
        customEndDateMillis: Long? = null
    ) {
        viewModelScope.launch {
            repository.renewFidelizacao(
                oldFidelizacaoId = oldFidelizacaoId,
                clientId = clientId,
                durationMonths = durationMonths,
                startDateMillis = startDateMillis,
                notes = notes,
                customEndDateMillis = customEndDateMillis
            )
                .onSuccess {
                    val label = if (durationMonths == 1) "1 mês" else "$durationMonths meses"
                    _statusBanner.value = "Fidelização renovada ($label) e anterior removida ✓"
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deleteFidelizacao(id: String) {
        viewModelScope.launch {
            repository.deleteFidelizacao(id)
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Exercises & Plans ---
    private inline fun patchLoadedTraining(apply: () -> Unit) {
        when {
            trainingGate.isRunning -> ensureTrainingPlansLoaded(force = true)
            trainingGate.isLoaded -> apply()
        }
    }

    private inline fun patchLoadedLogs(apply: () -> Unit) {
        when {
            logsGate.isRunning -> ensureLogsLoaded(force = true)
            logsGate.isLoaded -> apply()
        }
    }

    private inline fun patchLoadedFeedback(apply: () -> Unit) {
        when {
            feedbackGate.isRunning -> ensureFeedbackLoaded(force = true)
            feedbackGate.isLoaded -> apply()
        }
    }

    private inline fun patchLoadedAssessments(apply: () -> Unit) {
        when {
            assessmentsGate.isRunning -> ensureAssessmentsLoaded(force = true)
            assessmentsGate.isLoaded -> apply()
        }
    }

    fun addCustomExercise(name: String, muscleGroup: String, equipment: String, instructions: String) {
        if (name.isBlank()) return
        viewModelScope.launch {
            repository.addCustomExercise(name, muscleGroup, equipment, instructions)
                .onSuccess { created ->
                    patchLoadedTraining {
                        _exercises.value = SecondaryBundlePatch.upsertExercise(_exercises.value, created)
                    }
                    _statusBanner.value = "Exercício \"$name\" adicionado à biblioteca."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deleteExercise(id: String) {
        viewModelScope.launch {
            repository.deleteExercise(id)
                .onSuccess {
                    patchLoadedTraining {
                        _exercises.value = SecondaryBundlePatch.deleteExercise(_exercises.value, id)
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun createWorkoutPlan(clientId: String, title: String, splitLabel: String) {
        if (title.isBlank()) return
        viewModelScope.launch {
            repository.createWorkoutPlan(clientId, title, splitLabel)
                .onSuccess {
                    ensureTrainingPlansLoaded(force = true)
                    _statusBanner.value = "Plano de treino criado."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun createWorkoutPlansForClients(
        clientIds: List<String>,
        title: String,
        splitLabel: String,
        availableFromDate: String = "",
        activeUntilDate: String = ""
    ) {
        if (title.isBlank()) return
        viewModelScope.launch {
            repository.createWorkoutPlansForClients(clientIds, title, splitLabel, availableFromDate, activeUntilDate)
                .onSuccess { count ->
                    ensureTrainingPlansLoaded(force = true)
                    val parts = buildList {
                        if (availableFromDate.isNotBlank() && availableFromDate > currentLocalIsoDate()) {
                            add("início ${formatIsoDatePt(availableFromDate)}")
                        }
                        if (activeUntilDate.isNotBlank()) {
                            add("ativo até ${formatIsoDatePt(activeUntilDate)}")
                        }
                    }
                    val schedSuffix = if (parts.isNotEmpty()) " (${parts.joinToString(" · ")})" else ""
                    _statusBanner.value = when {
                        count == 0 -> "Plano guardado em Sem Aluno / Modelos! Adiciona os exercícios e atribui quando quiseres."
                        count > 1 -> "Plano criado para $count alunos$schedSuffix!"
                        else -> "Plano de treino criado$schedSuffix!"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun assignWorkoutPlanToClients(
        sourcePlan: WorkoutPlanRecord,
        targetClientIds: List<String>,
        availableFromDate: String = "",
        activeUntilDate: String = ""
    ) {
        if (targetClientIds.isEmpty()) return
        val items = currentData?.workoutPlanItems?.filter { it.planId == sourcePlan.id }.orEmpty()
        viewModelScope.launch {
            repository.assignWorkoutPlanToClients(sourcePlan, items, targetClientIds, availableFromDate, activeUntilDate)
                .onSuccess { count ->
                    ensureTrainingPlansLoaded(force = true)
                    val parts = buildList {
                        if (availableFromDate.isNotBlank() && availableFromDate > currentLocalIsoDate()) {
                            add("início ${formatIsoDatePt(availableFromDate)}")
                        }
                        if (activeUntilDate.isNotBlank()) {
                            add("ativo até ${formatIsoDatePt(activeUntilDate)}")
                        }
                    }
                    val schedSuffix = if (parts.isNotEmpty()) " · ${parts.joinToString(" · ")}" else ""
                    _statusBanner.value = "Plano \"${sourcePlan.title}\" atribuído a $count aluno(s)$schedSuffix!"
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun duplicateWorkoutPlan(
        sourcePlan: WorkoutPlanRecord,
        targetClientId: String,
        title: String,
        splitLabel: String,
        availableFromDate: String = "",
        activeUntilDate: String = "",
        includeLoads: Boolean = true
    ) {
        val cleanTitle = title.trim()
        if (cleanTitle.isEmpty()) return
        val items = currentData?.workoutPlanItems?.filter { it.planId == sourcePlan.id }.orEmpty()
        viewModelScope.launch {
            repository.duplicateWorkoutPlan(
                sourcePlan = sourcePlan,
                sourceItems = items,
                targetClientId = targetClientId,
                title = cleanTitle,
                splitLabel = splitLabel,
                availableFromDate = availableFromDate,
                activeUntilDate = activeUntilDate,
                includeLoads = includeLoads
            )
                .onSuccess {
                    ensureTrainingPlansLoaded(force = true)
                    if (targetClientId.isBlank()) {
                        _statusBanner.value = "Cópia \"$cleanTitle\" guardada em \"Sem Aluno / Modelos\"!"
                    } else {
                        val destName = currentData?.clients?.find { it.id == targetClientId }?.name ?: "aluno"
                        _statusBanner.value = "Plano duplicado para $destName: \"$cleanTitle\"!"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun assignWorkoutPlansToClient(
        sourcePlans: List<WorkoutPlanRecord>,
        targetClientId: String,
        availableFromDate: String = "",
        activeUntilDate: String = ""
    ) {
        if (sourcePlans.isEmpty() || targetClientId.isBlank()) return
        val allItems = currentData?.workoutPlanItems.orEmpty()
        viewModelScope.launch {
            repository.assignWorkoutPlansToClient(sourcePlans, allItems, targetClientId, availableFromDate, activeUntilDate)
                .onSuccess { count ->
                    ensureTrainingPlansLoaded(force = true)
                    val parts = buildList {
                        if (availableFromDate.isNotBlank() && availableFromDate > currentLocalIsoDate()) {
                            add("início ${formatIsoDatePt(availableFromDate)}")
                        }
                        if (activeUntilDate.isNotBlank()) {
                            add("ativo até ${formatIsoDatePt(activeUntilDate)}")
                        }
                    }
                    val schedSuffix = if (parts.isNotEmpty()) " · ${parts.joinToString(" · ")}" else ""
                    _statusBanner.value = if (count == 1) {
                        "1 plano de treino atribuído$schedSuffix!"
                    } else {
                        "$count planos de treino atribuídos$schedSuffix!"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun updateWorkoutPlanSchedule(
        planId: String,
        availableFromDate: String,
        activeUntilDate: String? = null
    ) {
        viewModelScope.launch {
            repository.updateWorkoutPlanSchedule(planId, availableFromDate, activeUntilDate)
                .onSuccess { (cleanFrom, cleanUntil) ->
                    patchLoadedTraining {
                        _workoutPlans.value = SecondaryBundlePatch.updatePlanSchedule(
                            _workoutPlans.value,
                            planId,
                            cleanFrom,
                            cleanUntil
                        )
                    }
                    val today = currentLocalIsoDate()
                    val parts = buildList {
                        if (cleanFrom.isNotBlank() && cleanFrom > today) {
                            add("início em ${formatIsoDatePt(cleanFrom)}")
                        }
                        if (!cleanUntil.isNullOrBlank()) {
                            add("ativo até ${formatIsoDatePt(cleanUntil)}")
                        }
                    }
                    _statusBanner.value = if (parts.isNotEmpty()) {
                        "Prazo atualizado: ${parts.joinToString(" · ")}."
                    } else {
                        "Plano disponível imediatamente e sem limite de tempo!"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deleteWorkoutPlan(planId: String) {
        val items = currentData?.workoutPlanItems.orEmpty()
        viewModelScope.launch {
            repository.deleteWorkoutPlan(planId, items)
                .onSuccess {
                    patchLoadedTraining {
                        val deletedPlanIds = setOf(planId)
                        _workoutPlans.value = SecondaryBundlePatch.deletePlans(_workoutPlans.value, deletedPlanIds)
                        _workoutPlanItems.value = SecondaryBundlePatch.deletePlanItems(_workoutPlanItems.value, deletedPlanIds)
                    }
                    _statusBanner.value = "Plano removido deste aluno."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deleteWorkoutPlanFromPlatform(plan: WorkoutPlanRecord) {
        val knownPlans = currentData?.workoutPlans.orEmpty()
        val knownItems = currentData?.workoutPlanItems.orEmpty()
        viewModelScope.launch {
            repository.deleteWorkoutPlanFromPlatform(plan, knownPlans, knownItems)
                .onSuccess { result ->
                    patchLoadedTraining {
                        _workoutPlans.value = SecondaryBundlePatch.deletePlans(_workoutPlans.value, result.deletedPlanIds)
                        _workoutPlanItems.value = SecondaryBundlePatch.deletePlanItems(
                            _workoutPlanItems.value,
                            result.deletedPlanIds,
                            result.deletedItemIds
                        )
                    }
                    val affectedCount = result.affectedClients
                    _statusBanner.value = if (affectedCount > 0) {
                        "Plano \"${plan.title}\" apagado da plataforma e removido de $affectedCount aluno${if (affectedCount > 1) "s" else ""}."
                    } else {
                        "Plano \"${plan.title}\" apagado da plataforma."
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun addExerciseToPlan(
        planId: String,
        exercise: ExerciseRecord,
        sets: Int,
        reps: String,
        loadKg: String,
        restSeconds: Int,
        notes: String,
        groupWithPrevious: Boolean = false
    ) {
        val planItems = currentData?.workoutPlanItems
            ?.filter { it.planId == planId }
            ?.sortedBy { it.orderIndex }
            .orEmpty()
        val nextOrder = (planItems.maxOfOrNull { it.orderIndex } ?: -1) + 1
        val prevItem = if (groupWithPrevious) planItems.lastOrNull() else null
        viewModelScope.launch {
            repository.addExerciseToPlan(
                planId = planId,
                exercise = exercise,
                sets = sets,
                reps = reps,
                loadKg = loadKg,
                restSeconds = restSeconds,
                notes = notes,
                orderIndex = nextOrder,
                groupWithPreviousItem = prevItem
            )
                .onSuccess { result ->
                    patchLoadedTraining {
                        _workoutPlanItems.value = SecondaryBundlePatch.upsertPlanItem(
                            _workoutPlanItems.value,
                            result.createdItem,
                            result.updatedPrevious
                        )
                    }
                    if (prevItem != null) {
                        _statusBanner.value = "Exercício agrupado sem descanso com \"${prevItem.exerciseName}\"!"
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun linkExerciseWithPrevious(prevItem: WorkoutPlanItemRecord, currentItem: WorkoutPlanItemRecord) {
        viewModelScope.launch {
            repository.linkExerciseWithPrevious(prevItem, currentItem)
                .onSuccess { updatedItems ->
                    patchLoadedTraining {
                        _workoutPlanItems.value = SecondaryBundlePatch.replacePlanItems(
                            _workoutPlanItems.value,
                            updatedItems
                        )
                    }
                    _statusBanner.value = "Exercícios agrupados (sem descanso entre eles)!"
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun ungroupSupersetBlock(blockItems: List<WorkoutPlanItemRecord>) {
        if (blockItems.isEmpty()) return
        viewModelScope.launch {
            repository.ungroupSupersetBlock(blockItems)
                .onSuccess { updatedItems ->
                    patchLoadedTraining {
                        _workoutPlanItems.value = SecondaryBundlePatch.replacePlanItems(
                            _workoutPlanItems.value,
                            updatedItems
                        )
                    }
                    _statusBanner.value = "Grupo de exercícios separado."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun updateWorkoutPlanItemLoad(
        itemId: String,
        loadKg: String,
        previousLoadKg: String? = null,
        repsDone: String? = null
    ) {
        val data = currentData
        val item = data?.workoutPlanItems?.find { it.id == itemId }
        val plan = item?.let { i -> data.workoutPlans.find { it.id == i.planId } }
        viewModelScope.launch {
            repository.updateWorkoutPlanItemLoad(
                itemId = itemId,
                loadKg = loadKg,
                previousLoadKg = previousLoadKg,
                clientId = plan?.clientId.orEmpty(),
                planId = plan?.id.orEmpty(),
                exerciseId = item?.exerciseId.orEmpty(),
                exerciseName = item?.exerciseName.orEmpty(),
                repsDone = repsDone
            )
                .onSuccess { result ->
                    patchLoadedTraining {
                        _workoutPlanItems.value = SecondaryBundlePatch.patchPlanItemLoad(
                            _workoutPlanItems.value,
                            itemId = result.itemId,
                            loadKg = result.loadKg,
                            lastLoadKg = result.lastLoadKg,
                            lastRepsDone = result.lastRepsDone,
                            lastLoggedAtMillis = result.lastLoggedAtMillis
                        )
                    }
                    result.createdLog?.let { createdLog ->
                        patchLoadedLogs {
                            _workoutLoadLogs.value = SecondaryBundlePatch.appendLoadLog(
                                _workoutLoadLogs.value,
                                createdLog
                            )
                        }
                    }
                    val summaryParts = buildList {
                        if (loadKg.isNotBlank()) add(loadKg.trim())
                        if (!repsDone.isNullOrBlank()) add("${repsDone.trim()} reps")
                    }
                    _statusBanner.value = if (summaryParts.isNotEmpty()) {
                        "Registo guardado (${summaryParts.joinToString(" · ")})."
                    } else {
                        "Registo atualizado."
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun removeExerciseFromPlan(itemId: String) {
        val allItems = currentData?.workoutPlanItems.orEmpty()
        viewModelScope.launch {
            repository.removeExerciseFromPlan(itemId, allItems)
                .onSuccess { restoredLone ->
                    patchLoadedTraining {
                        _workoutPlanItems.value = SecondaryBundlePatch.removePlanItem(
                            _workoutPlanItems.value,
                            itemId,
                            restoredLone
                        )
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Waitlist (Lista de Espera) ---
    fun joinWaitlist(sessionId: String, weekKey: String, clientId: String) {
        val data = currentData
        val visibleSessions = data?.sessions?.filter { !it.isPtOnlyPersonalSession() }.orEmpty()
        val sessionMap = visibleSessions.associateBy { it.id }
        val targetSession = sessionMap[sessionId]
        if (targetSession == null) {
            _statusBanner.value = "Este horário não está disponível para marcação."
            return
        }
        val targetDay = targetSession.dayOfWeek
        if (targetDay != null) {
            val alreadyBookedSameDay = data?.bookings?.any { b ->
                b.weekKey == weekKey &&
                    b.clientId == clientId &&
                    b.status != BookingStatus.CANCELLED.name &&
                    b.sessionId != sessionId &&
                    sessionMap[b.sessionId]?.dayOfWeek == targetDay
            } == true
            if (alreadyBookedSameDay) {
                _statusBanner.value = "Já tens um treino marcado neste dia (máx. 1 treino por dia)."
                return
            }
        }
        viewModelScope.launch {
            repository.joinWaitlist(sessionId, weekKey, clientId)
                .onSuccess { _statusBanner.value = "Entraste na lista de espera! O PT será avisado se abrir vaga." }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun leaveWaitlist(entryId: String) {
        viewModelScope.launch {
            repository.leaveWaitlist(entryId)
                .onSuccess { _statusBanner.value = "Removido da lista de espera." }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun promoteWaitlistEntry(entry: WaitlistEntryRecord, onPromoted: () -> Unit = {}) {
        viewModelScope.launch {
            repository.promoteWaitlistEntry(entry)
                .onSuccess {
                    _statusBanner.value = "Aluno promovido da lista de espera para Confirmado!"
                    onPromoted()
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Physical Assessments ---
    fun addPhysicalAssessment(
        clientId: String,
        dateMillis: Long,
        weightKg: Double,
        ageYears: Int,
        heightCm: Double,
        sex: String,
        bodyFatPct: Double,
        muscleMassKg: Double,
        visceralFat: Double,
        notes: String,
        notifyPt: Boolean = false
    ) {
        if (clientId.isBlank() || weightKg <= 0.0 || heightCm <= 0.0) return
        val clientName = currentData?.clients?.find { it.id == clientId }?.name.orEmpty().ifBlank { "Aluno" }
        viewModelScope.launch {
            repository.addPhysicalAssessment(
                clientId = clientId,
                dateMillis = dateMillis,
                weightKg = weightKg,
                ageYears = ageYears,
                heightCm = heightCm,
                sex = sex,
                bodyFatPct = bodyFatPct,
                muscleMassKg = muscleMassKg,
                visceralFat = visceralFat,
                notes = notes
            )
                .onSuccess { created ->
                    patchLoadedAssessments {
                        _physicalAssessments.value = SecondaryBundlePatch.upsertAssessment(
                            _physicalAssessments.value,
                            created
                        )
                    }
                    if (notifyPt) {
                        val parts = mutableListOf(String.format(java.util.Locale.US, "%.1f kg", weightKg))
                        if (bodyFatPct > 0.0) parts += String.format(java.util.Locale.US, "%.1f%% MG", bodyFatPct)
                        if (muscleMassKg > 0.0) parts += String.format(java.util.Locale.US, "%.1f kg músculo", muscleMassKg)
                        val bmiVal = if (heightCm > 0.0) weightKg / ((heightCm / 100.0) * (heightCm / 100.0)) else 0.0
                        if (bmiVal > 0.0) parts += String.format(java.util.Locale.US, "IMC %.1f", bmiVal)
                        repository.createPtNotification(
                            clientId = clientId,
                            clientName = clientName,
                            type = "ASSESSMENT",
                            summary = "Registou uma nova avaliação física: ${parts.joinToString(" · ")}",
                            weekKey = ""
                        )
                        _statusBanner.value = "Avaliação física guardada e PT notificado!"
                    } else {
                        _statusBanner.value = "Avaliação física registada (IMC e TMB calculados)."
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deletePhysicalAssessment(assessmentId: String) {
        viewModelScope.launch {
            repository.deletePhysicalAssessment(assessmentId)
                .onSuccess {
                    patchLoadedAssessments {
                        _physicalAssessments.value = SecondaryBundlePatch.deleteAssessment(
                            _physicalAssessments.value,
                            assessmentId
                        )
                    }
                    _statusBanner.value = "Avaliação removida."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Templates & Settings ---
    fun saveTemplate(template: MessageTemplateRecord) {
        viewModelScope.launch {
            repository.saveTemplate(template)
                .onSuccess {
                    ensureTemplatesLoaded(force = true)
                    _statusBanner.value = "Mensagem \"${template.title}\" guardada."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun resetTemplate(template: MessageTemplateRecord) {
        viewModelScope.launch {
            repository.resetTemplate(template)
                .onSuccess {
                    ensureTemplatesLoaded(force = true)
                    _statusBanner.value = "Mensagem reposta ao original."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun saveSettings(settings: StudioSettingsRecord) {
        viewModelScope.launch {
            repository.saveSettings(settings)
                .onSuccess { _statusBanner.value = "Definições guardadas." }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun regenerateStudentPortalCode() {
        viewModelScope.launch {
            repository.regenerateStudentPortalCode()
                .onSuccess { _statusBanner.value = "Novo código do Link do Aluno gerado!" }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    private var birthDateWindowInitRequested = false

    fun ensureBirthDateReminderWindowIfUnset() {
        val current = currentData?.settings ?: return
        if (current.birthDateReminderUntilMillis > 0L || birthDateWindowInitRequested) return
        birthDateWindowInitRequested = true
        viewModelScope.launch {
            repository.setBirthDateReminderWindow(30)
        }
    }

    fun renewBirthDateReminder30Days() {
        viewModelScope.launch {
            repository.setBirthDateReminderWindow(30)
                .onSuccess { _statusBanner.value = "Lembrete de data de nascimento renovado por 30 dias!" }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Studio Announcements ---
    fun createStudioAnnouncement(title: String, message: String, durationDays: Int) {
        viewModelScope.launch {
            repository.createStudioAnnouncement(title, message, durationDays)
                .onSuccess {
                    ensureAnnouncementsLoaded(force = true)
                    _statusBanner.value = "Aviso publicado por $durationDays dia(s)!"
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun closeStudioAnnouncement(announcementId: String) {
        viewModelScope.launch {
            repository.closeStudioAnnouncement(announcementId)
                .onSuccess {
                    ensureAnnouncementsLoaded(force = true)
                    _statusBanner.value = "Aviso encerrado."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deleteStudioAnnouncement(announcementId: String) {
        viewModelScope.launch {
            repository.deleteStudioAnnouncement(announcementId)
                .onSuccess {
                    ensureAnnouncementsLoaded(force = true)
                    _statusBanner.value = "Aviso removido."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun markAnnouncementRead(announcementId: String, client: ClientRecord) {
        viewModelScope.launch {
            repository.markAnnouncementRead(announcementId, client.id, client.name)
                .onSuccess {
                    ensureAnnouncementsLoaded(force = true)
                    _statusBanner.value = "Aviso marcado como lido!"
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Post-Workout Feedback ---
    fun submitWorkoutFeedback(
        client: ClientRecord,
        planId: String,
        planTitle: String,
        rpe: Int,
        feeling: String,
        note: String
    ) {
        viewModelScope.launch {
            repository.addWorkoutFeedback(
                clientId = client.id,
                clientName = client.name,
                planId = planId,
                planTitle = planTitle,
                rpe = rpe,
                feeling = feeling,
                note = note
            )
                .onSuccess { created ->
                    patchLoadedFeedback {
                        _workoutFeedback.value = SecondaryBundlePatch.upsertFeedback(
                            _workoutFeedback.value,
                            created
                        )
                    }
                    _statusBanner.value = "Feedback enviado ao PT! Bom descanso."
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    fun deleteWorkoutFeedback(feedbackId: String) {
        viewModelScope.launch {
            repository.deleteWorkoutFeedback(feedbackId)
                .onSuccess {
                    patchLoadedFeedback {
                        _workoutFeedback.value = SecondaryBundlePatch.deleteFeedback(
                            _workoutFeedback.value,
                            feedbackId
                        )
                    }
                }
                .onFailure { _statusBanner.value = it.localizedMessage }
        }
    }

    // --- Formatters ---
    fun buildMessage(
        templateKey: String,
        clientName: String = "",
        sessions: List<TrainingSessionRecord> = emptyList(),
        week: TrainingWeekRecord? = currentData?.activeWeek,
        extraVars: Map<String, String> = emptyMap()
    ): String {
        val data = currentData ?: return ""
        val template = data.messageTemplates.find { it.templateKey == templateKey }
            ?: SeedCatalog.defaultTemplates.find { it.templateKey == templateKey }
        return repository.formatMessage(template?.body.orEmpty(), clientName, sessions, week, data.settings, extraVars)
    }

    fun buildWeekCsv(week: TrainingWeekRecord): String {
        val data = currentData ?: return ""
        val weekSessions = data.sessions.filter { it.weekKey == week.weekKey }
        val clientMap = data.clients.associateBy { it.id }
        val sb = StringBuilder("Dia,Hora,Duração,Vagas,Aluno,Telemóvel,Estado\n")
        for (session in weekSessions) {
            val sessionBookings = data.bookings.filter { it.sessionId == session.id && it.status != BookingStatus.CANCELLED.name }
            val confirmedCount = sessionBookings.count { it.status == BookingStatus.CONFIRMED.name }
            if (sessionBookings.isEmpty()) {
                sb.append("\"${session.dateLabel}\",${session.timeLabel},${session.durationMinutes}m,0/${session.capacity},\"(Sem inscritos)\",,\n")
            } else {
                for (b in sessionBookings) {
                    val c = clientMap[b.clientId]
                    val statusLabel = if (b.status == BookingStatus.CONFIRMED.name) "Confirmado" else "Pendente"
                    sb.append("\"${session.dateLabel}\",${session.timeLabel},${session.durationMinutes}m,${confirmedCount}/${session.capacity},\"${c?.name.orEmpty()}\",${c?.phone.orEmpty()},$statusLabel\n")
                }
            }
        }
        return sb.toString()
    }

    private companion object {
        const val TAG = "NewShapeVM"
    }
}

private data class ScheduleSlice(
    val weeks: List<TrainingWeekRecord>,
    val sessions: List<TrainingSessionRecord>,
    val bookings: List<BookingRecord>,
    val weekResponses: List<WeekResponseRecord>
)

private data class BaseSlice(
    val clients: List<ClientRecord>,
    val weeks: List<TrainingWeekRecord>,
    val sessions: List<TrainingSessionRecord>,
    val bookings: List<BookingRecord>,
    val weekResponses: List<WeekResponseRecord>
)

private data class MgmtSlice(
    val payments: List<PaymentRecord>,
    val fidelizacoes: List<FidelizacaoRecord>,
    val exercises: List<ExerciseRecord>,
    val workoutPlans: List<WorkoutPlanRecord>,
    val workoutPlanItems: List<WorkoutPlanItemRecord>
)

private data class EngagementSlice(
    val studioAnnouncements: List<StudioAnnouncementRecord>,
    val announcementReads: List<AnnouncementReadRecord>,
    val workoutFeedback: List<WorkoutFeedbackRecord>
)

private data class ExtraSlice(
    val physicalAssessments: List<PhysicalAssessmentRecord>,
    val messageTemplates: List<MessageTemplateRecord>,
    val settings: StudioSettingsRecord,
    val workoutLoadLogs: List<WorkoutLoadLogRecord>,
    val waitlistEntries: List<WaitlistEntryRecord>,
    val studioAnnouncements: List<StudioAnnouncementRecord>,
    val announcementReads: List<AnnouncementReadRecord>,
    val workoutFeedback: List<WorkoutFeedbackRecord>
)

private data class ControlSlice(
    val role: AppRole,
    val selection: StudentSelection?,
    val selectedWeekKey: String,
    val waitingWhatsAppReturn: Boolean,
    val undoSnapshot: UndoConfirmationSnapshot?,
    val includeFullHistory: Boolean,
    val paymentsLoaded: Boolean
)

private data class PtAdminSlice(
    val ownPtAccount: PtAccountRecord?,
    val allPtAccounts: List<PtAccountRecord>,
    val ptNotifications: List<PtNotificationRecord>,
    val pendingWhatsAppPrompt: StudentWhatsAppAlertPrompt?
)
