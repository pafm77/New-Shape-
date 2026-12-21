package com.example

import android.util.Log
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.hasText
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import com.google.firebase.FirebaseApp
import com.google.firebase.auth.FirebaseAuth
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

/** Runs in separate processes on either side of an in-place sandbox APK update. */
@RunWith(AndroidJUnit4::class)
class SandboxUpdateTest {
    @get:Rule val compose = createAndroidComposeRule<MainActivity>()

    @Test fun pendingTrainerKeepsSessionAndAccessLevel() {
        val phase = InstrumentationRegistry.getArguments().getString("nsPhase")
        assumeTrue(phase == "before" || phase == "after")
        check(compose.activity.packageName == "com.aistudio.newshape.kxmpzq.sandbox")
        check(FirebaseApp.getInstance().options.projectId == "demo-new-shape")
        val auth = FirebaseAuth.getInstance()
        Log.i("SandboxUpdate", "activity-ready")
        if (phase == "before") {
            assertTrue(auth.currentUser == null)
            compose.onNodeWithText("Entrar como PT fictício A").assertIsDisplayed().performClick()
        }
        // No sign-in action after the update. The original account must still be pending.
        val pending = "A aguardar aprovação do Administrador"
        compose.waitUntil(timeoutMillis = 45_000) {
            compose.onAllNodes(hasText(pending)).fetchSemanticsNodes().size == 1
        }
        compose.onNodeWithText(pending).assertIsDisplayed()
        assertTrue(auth.currentUser?.email == "test-pt-a@example.invalid")
        Log.i("SandboxUpdate", "pending-account-verified")
        // Leave the session active through activity teardown. This emulator is disposable.
    }
}
