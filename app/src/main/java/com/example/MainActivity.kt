package com.example

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.CloudOff
import androidx.compose.material.icons.filled.HourglassTop
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import androidx.lifecycle.viewmodel.initializer
import androidx.lifecycle.viewmodel.viewModelFactory
import com.example.data.FirestoreStudioRepository
import com.example.data.model.SUPER_ADMIN_EMAIL
import com.example.ui.AppRole
import com.example.ui.NewShapeViewModel
import com.example.ui.StudioAccess
import com.example.ui.StudioStreamState
import com.example.ui.StudioUiState
import com.example.ui.StudioSession
import com.example.ui.components.BrandCard
import com.example.ui.components.DarkSecondaryButton
import com.example.ui.components.GoldPrimaryButton
import com.example.ui.components.NewShapeLogo
import com.example.ui.components.StatusPill
import com.example.ui.screens.*
import com.example.ui.theme.*
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import com.google.firebase.firestore.FirebaseFirestore

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            NewShapeTheme {
                AppNavigation()
            }
        }
    }
}

@Composable
private fun AppNavigation() {
    val repository = remember { FirestoreStudioRepository(FirebaseFirestore.getInstance(), Firebase.auth) }
    val session: StudioSession = viewModel(factory = remember {
        viewModelFactory { initializer { StudioSession(Firebase.auth, repository) } }
    })
    val access by session.access.collectAsStateWithLifecycle()
    val user = access.user
    if (user == null) {
        SandboxSignInScreen()
    } else {
        key(user.uid) {
            val signOut: () -> Unit = { Firebase.auth.signOut() }
            when {
                access.failed -> StudioError("Não foi possível verificar o acesso ao estúdio.", signOut)
                !access.ready -> StudioLoading()
                !access.approved -> AwaitingApproval(user.email.orEmpty(), access.account?.status ?: "PENDING", signOut)
                else -> ApprovedStudio(session, repository, access, signOut)
            }
        }
    }
}

@Composable
private fun ApprovedStudio(
    session: StudioSession,
    repository: FirestoreStudioRepository,
    access: StudioAccess,
    signOut: () -> Unit
) {
    val user = requireNotNull(access.user)
    val factory = remember(session, user.uid, access.account) {
        viewModelFactory {
            initializer { NewShapeViewModel(repository, user.uid, user.email.orEmpty(), access.account) }
        }
    }
    val studio: NewShapeViewModel = viewModel(viewModelStoreOwner = session, key = user.uid, factory = factory)
    val state by studio.streamState.collectAsStateWithLifecycle()
    when (val current = state) {
        is StudioStreamState.Loading -> StudioLoading()
        is StudioStreamState.Error -> StudioError(current.message, signOut)
        is StudioStreamState.Ready -> StudioRoles(studio, current.data, user.email.orEmpty(), signOut)
    }
}

@Composable
private fun AwaitingApproval(email: String, status: String, performSignOut: () -> Unit) {
    var showSelector by remember { mutableStateOf(false) }
    if (showSelector) {
        AuthRoleScreen(
            clients = emptyList(),
            userEmail = email,
            onSignOut = performSignOut,
            onEnterPt = { showSelector = false },
            onEnterStudent = { _, _ -> showSelector = false },
            onSetStudentPin = { _, _, done -> done(false) },
            onRegisterNewStudent = { _, _, _, _ -> showSelector = false }
        )
    } else {
        PtApprovalGateScreen(
            email = email,
            status = status,
            onBackToRoleSelector = { showSelector = true },
            onSignOut = performSignOut
        )
    }
}

@Composable
private fun StudioLoading() {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg)
            .windowInsetsPadding(WindowInsets.safeDrawing),
        contentAlignment = Alignment.Center
    ) {
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            NewShapeLogo()
            Spacer(Modifier.height(24.dp))
            CircularProgressIndicator(color = NewShapeGold)
            Spacer(Modifier.height(12.dp))
            Text(
                text = "A sincronizar New Shape...",
                style = MaterialTheme.typography.bodyMedium,
                color = TextSecondaryDark
            )
        }
    }
}

@Composable
private fun StudioError(message: String, performSignOut: () -> Unit) {
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.widthIn(max = 420.dp)
        ) {
            Icon(
                Icons.Default.CloudOff,
                contentDescription = null,
                tint = DangerRed,
                modifier = Modifier.size(48.dp)
            )
            Spacer(Modifier.height(12.dp))
            Text(
                text = "Erro ao ligar ao Firestore",
                style = MaterialTheme.typography.titleLarge,
                color = TextPrimaryDark
            )
            Spacer(Modifier.height(8.dp))
            Text(
                text = message,
                style = MaterialTheme.typography.bodySmall,
                color = TextSecondaryDark,
                textAlign = TextAlign.Center
            )
            Spacer(Modifier.height(20.dp))
            GoldPrimaryButton(
                text = "Terminar sessão",
                onClick = performSignOut,
                modifier = Modifier.fillMaxWidth()
            )
        }
    }
}

@Composable
private fun StudioRoles(
    studioViewModel: NewShapeViewModel,
    data: StudioUiState,
    email: String,
    performSignOut: () -> Unit
) {
    when (data.role) {
        AppRole.ROLE_SELECTOR -> AuthRoleScreen(
            clients = data.clients,
            userEmail = email,
            onSignOut = performSignOut,
            onEnterPt = { studioViewModel.enterPtMode() },
            onEnterStudent = { id, hash -> studioViewModel.enterStudentMode(id, hash) },
            onSetStudentPin = { clientId, pinHash, onDone ->
                studioViewModel.updateClientPinHash(
                    clientId = clientId,
                    loginPinHash = pinHash,
                    expectedHash = "",
                    successMessage = "PIN de 4 dígitos guardado com sucesso!",
                    onDone = onDone
                )
            },
            onRegisterNewStudent = { name, phone, rgpdNote, pinHash ->
                studioViewModel.registerAndEnterStudentMode(name, phone, rgpdNote, pinHash)
            }
        )

        AppRole.PT -> PtMainScaffold(
            state = data,
            viewModel = studioViewModel,
            onSignOut = performSignOut
        )

        AppRole.STUDENT -> StudentMainScaffold(
            state = data,
            viewModel = studioViewModel,
            onSignOut = performSignOut
        )
    }
}

@Composable
private fun PtApprovalGateScreen(
    email: String,
    status: String,
    onBackToRoleSelector: () -> Unit,
    onSignOut: () -> Unit
) {
    val isRejected = status == "REJECTED"
    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(ObsidianBg)
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(24.dp),
        contentAlignment = Alignment.Center
    ) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.widthIn(max = 440.dp)
        ) {
            NewShapeLogo()
            Spacer(Modifier.height(24.dp))
            BrandCard(highlightBorder = !isRejected) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Icon(
                        imageVector = if (isRejected) Icons.Default.Lock else Icons.Default.HourglassTop,
                        contentDescription = if (isRejected) "Acesso recusado" else "A aguardar aprovação",
                        tint = if (isRejected) DangerRed else NewShapeGoldBright,
                        modifier = Modifier.size(44.dp)
                    )
                    Spacer(Modifier.height(12.dp))
                    StatusPill(
                        text = if (isRejected) "Registo recusado" else "Pendente de confirmação",
                        textColor = if (isRejected) DangerRed else PendingAmber,
                        containerColor = if (isRejected) DangerRedContainer else PendingAmberContainer
                    )
                    Spacer(Modifier.height(12.dp))
                    Text(
                        text = if (isRejected) "Acesso PT não autorizado" else "A aguardar aprovação do Administrador",
                        style = MaterialTheme.typography.titleLarge,
                        fontWeight = FontWeight.Bold,
                        color = TextPrimaryDark,
                        textAlign = TextAlign.Center
                    )
                    Spacer(Modifier.height(8.dp))
                    Text(
                        text = if (isRejected) {
                            "O teu pedido de acesso ao Painel PT ($email) foi recusado pelo administrador ($SUPER_ADMIN_EMAIL)."
                        } else {
                            "O teu registo PT ($email) foi enviado ao administrador ($SUPER_ADMIN_EMAIL). Assim que for confirmado, o acesso ao Painel PT desbloqueia automaticamente."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = TextSecondaryDark,
                        textAlign = TextAlign.Center
                    )
                    Spacer(Modifier.height(20.dp))
                    DarkSecondaryButton(
                        text = "Voltar à seleção de perfil",
                        onClick = onBackToRoleSelector,
                        modifier = Modifier.fillMaxWidth().testTag("pt_gate_back_btn")
                    )
                    Spacer(Modifier.height(8.dp))
                    GoldPrimaryButton(
                        text = "Terminar sessão",
                        onClick = onSignOut,
                        modifier = Modifier.fillMaxWidth(),
                        testTag = "pt_gate_sign_out_btn"
                    )
                }
            }
        }
    }
}
