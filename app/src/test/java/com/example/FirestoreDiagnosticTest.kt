package com.example

import com.example.data.OperationType
import com.example.data.firestoreDiagnostic
import org.junit.Assert.assertEquals
import org.junit.Test

class FirestoreDiagnosticTest {
    @Test fun freeTextAndAccountDataAreExcluded() {
        val failure = IllegalStateException("synthetic@example.invalid /test/synthetic-only")
        assertEquals("""{"operationType":"write","code":"UNKNOWN"}""",
            firestoreDiagnostic(failure, OperationType.WRITE))
    }
}
