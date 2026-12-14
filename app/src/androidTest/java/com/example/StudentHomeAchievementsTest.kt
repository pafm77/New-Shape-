package com.example

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.data.model.BookingRecord
import com.example.data.model.ClientRecord
import com.example.data.model.TrainingSessionRecord
import com.example.ui.StudioUiState
import com.example.ui.screens.rememberAchievementExpansion
import com.example.ui.screens.studentHomeAchievements
import com.example.ui.theme.NewShapeTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class StudentHomeAchievementsTest {
    @get:Rule val compose = createComposeRule()

    @Test fun medalsUseOnlyTheSelectedProfileAndLoadOnRequest() {
        val student = mutableStateOf(ClientRecord(id = "a"))
        val trainer = mutableStateOf("trainer-a")
        val past = TrainingSessionRecord(id = "past", startMillis = 1000)
        val booking = BookingRecord(sessionId = past.id, clientId = "a", status = "CONFIRMED")
        var requests = 0
        compose.setContent {
            val current = student.value
            val state = StudioUiState(currentUserId = trainer.value, bookings = listOf(booking))
            val expansion = rememberAchievementExpansion(state.currentUserId, current.id)
            NewShapeTheme {
                LazyColumn {
                    studentHomeAchievements(state, current, listOf(past), expansion) { requests++ }
                }
            }
        }
        val toggle = compose.onNodeWithTag("student_home_achievements")
        val title = compose.onNodeWithText("Conquistas & Medalhas")
        title.assertDoesNotExist()
        toggle.performClick()
        title.assertExists()
        compose.onNodeWithText("1/8").assertExists()
        listOf("Primeiro Passo", "Em Ritmo", "Dedicação Total", "Lenda New Shape",
            "Ritmo Certo", "Mês Perfeito", "Quebra-Recordes", "Foco & Evolução")
            .forEach { compose.onNodeWithText(it).assertExists() }
        toggle.performClick()
        title.assertDoesNotExist()
        toggle.performClick()
        compose.runOnIdle { assertEquals(0, requests) }
        compose.onNodeWithText("Carregar dados de treino e avaliação").performClick()
        compose.runOnIdle {
            assertEquals(1, requests)
            student.value = ClientRecord(id = "b")
        }
        title.assertDoesNotExist()
        toggle.performClick()
        compose.onNodeWithText("0/8").assertExists()
        compose.runOnIdle { trainer.value = "trainer-b" }
        title.assertDoesNotExist()
        compose.runOnIdle { assertEquals(1, requests) }
    }
}
