package com.example

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.ext.junit.runners.AndroidJUnit4
import com.example.data.model.BookingRecord
import com.example.data.model.ClientRecord
import com.example.data.model.TrainingSessionRecord
import com.example.data.model.PhysicalAssessmentRecord
import com.example.data.model.WorkoutFeedbackRecord
import com.example.data.model.WorkoutLoadLogRecord
import com.example.ui.screens.StudentAchievementsCard
import java.util.Calendar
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

    @Test fun allMedalThresholdsUseOnlyTheSelectedStudent() {
        val student = ClientRecord(id = "mine", weeklyGoalSessions = 2)
        val sessions = List(50) { index ->
            val start = Calendar.getInstance().apply {
                clear()
                set(2024, Calendar.JANUARY, 1 + index % 4 * 7, 10, index / 4)
            }
            TrainingSessionRecord(id = "s$index", startMillis = start.timeInMillis)
        }
        val bookings = sessions.map {
            BookingRecord(sessionId = it.id, clientId = student.id, status = "CONFIRMED")
        }
        val count = mutableStateOf(0)
        val progress = mutableStateOf(false)
        val assessments = mutableStateOf(0)
        val feedback = mutableStateOf(0)
        compose.setContent {
            val client = if (progress.value) student.id else "other"
            val logs = listOf(
                WorkoutLoadLogRecord(clientId = client, exerciseName = " Remo", numericKg = 12.0, loggedAtMillis = 2),
                WorkoutLoadLogRecord(clientId = client, exerciseName = "remo ", numericKg = 10.0, loggedAtMillis = 1)
            )
            NewShapeTheme {
                StudentAchievementsCard(
                    client = student, bookings = bookings.take(count.value), sessions = sessions,
                    workoutLoadLogs = logs,
                    assessments = List(assessments.value) { PhysicalAssessmentRecord(clientId = student.id) } +
                        List(2) { PhysicalAssessmentRecord(clientId = "other") },
                    feedbackItems = List(feedback.value) { WorkoutFeedbackRecord(clientId = student.id) } +
                        List(3) { WorkoutFeedbackRecord(clientId = "other") }
                )
            }
        }
        fun checkMedals(expected: Int) {
            compose.onNodeWithText("$expected/8").assertExists()
            compose.onAllNodesWithText("Desbloqueada ✓").assertCountEquals(expected)
        }
        for ((n, expected) in listOf(0 to 0, 1 to 1, 5 to 1, 6 to 2, 7 to 2, 8 to 3, 9 to 3,
            10 to 4, 24 to 4, 25 to 5, 49 to 5, 50 to 6)) {
            compose.runOnIdle { count.value = n }
            checkMedals(expected)
        }
        compose.runOnIdle {
            progress.value = true
            assessments.value = 1
            feedback.value = 2
        }
        checkMedals(7)
        compose.runOnIdle { assessments.value = 2 }
        checkMedals(8)
        compose.runOnIdle {
            assessments.value = 0
            feedback.value = 3
        }
        checkMedals(8)
    }
}
