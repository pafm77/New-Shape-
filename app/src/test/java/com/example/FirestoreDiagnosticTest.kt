package com.example

import com.example.data.OperationType
import com.example.data.firestoreDiagnostic
import com.google.firebase.firestore.FirebaseFirestoreException
import org.junit.Assert.assertEquals
import org.junit.Test

class FirestoreDiagnosticTest {
    @Test fun freeTextAndAccountDataAreExcluded() {
        val failure = IllegalStateException("synthetic@example.invalid /test/synthetic-only")
        assertEquals("""{"operationType":"write","code":"UNKNOWN"}""",
            firestoreDiagnostic(failure, OperationType.WRITE))
    }

    @Test fun nestedErrorsKeepOnlyTheStandardCode() {
        val cause = FirebaseFirestoreException("synthetic-only", FirebaseFirestoreException.Code.PERMISSION_DENIED)
        assertEquals("""{"operationType":"get","code":"PERMISSION_DENIED"}""",
            firestoreDiagnostic(IllegalStateException("example", cause), OperationType.GET))
    }
}
