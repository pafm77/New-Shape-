package com.example

import com.example.data.model.ClientRecord
import com.example.data.model.PtAccountRecord
import com.example.ui.StudioUiState
import com.example.ui.StudentSelection
import org.junit.Assert.*
import org.junit.Test

class StudioAccessTest {
    private val approved = PtAccountRecord(id = "trainer", uid = "trainer", status = "APPROVED")
    private val state = StudioUiState(currentUserId = "trainer", ownPtAccount = approved)

    @Test fun approvalRequiresBothIdentityFields() {
        assertTrue(state.isPtApproved)
        assertFalse(state.copy(ownPtAccount = approved.copy(id = "other")).isPtApproved)
        assertFalse(state.copy(ownPtAccount = approved.copy(uid = "other")).isPtApproved)
        assertFalse(state.copy(currentUserId = "").isPtApproved)
    }

    @Test fun revocationOrMissingAccountClosesAccess() {
        assertFalse(state.copy(ownPtAccount = null).isPtApproved)
        assertFalse(state.copy(ownPtAccount = approved.copy(status = "PENDING")).isPtApproved)
        assertFalse(state.copy(ownPtAccount = approved.copy(status = "REJECTED")).isPtApproved)
    }

    @Test fun removedStudentNeverFallsBackToAClassmate() {
        val other = ClientRecord(id = "other", active = true)
        val mine = ClientRecord(id = "mine", active = true)
        val selected = state.copy(activeStudentId = mine.id, clients = listOf(other, mine))
        assertEquals(mine, selected.activeStudent)
        assertNull(selected.copy(clients = listOf(other)).activeStudent)
        assertNull(selected.copy(activeStudentId = null).activeStudent)
    }

    @Test fun studentConfirmationIsBoundToTheActiveProfileAndVerifiedPinVersion() {
        val mine = ClientRecord(id = "mine", active = true, loginPinHash = "version-a")
        val selected = StudentSelection(mine.id, mine.loginPinHash)
        assertEquals(mine, selected.resolve(listOf(mine)))
        assertNull(selected.resolve(listOf(mine.copy(id = "other"))))
        assertNull(selected.resolve(listOf(mine.copy(active = false))))
        assertNull(selected.resolve(listOf(mine.copy(loginPinHash = "version-b"))))
        assertNull(selected.resolve(emptyList()))
        assertNull(state.copy(activeStudentId = mine.id, clients = listOf(mine.copy(active = false))).activeStudent)
    }

    @Test fun optionalPinConfirmationStopsWhenAPinIsCreated() {
        val legacy = ClientRecord(id = "legacy", active = true)
        val selected = StudentSelection(legacy.id, "")
        assertEquals(legacy, selected.resolve(listOf(legacy)))
        assertNull(selected.resolve(listOf(legacy.copy(loginPinHash = "new"))))
        assertNull(StudentSelection("", "").resolve(listOf(legacy.copy(id = ""))))
    }
}
