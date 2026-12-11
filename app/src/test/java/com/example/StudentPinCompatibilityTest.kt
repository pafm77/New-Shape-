package com.example

import com.example.security.StudentPinHasher
import kotlinx.coroutines.runBlocking
import org.junit.Assert.*
import org.junit.Test

class StudentPinCompatibilityTest {
    // Synthetic reference vector generated independently with Python hashlib.
    private val fixture = "pbkdf2_sha256\$50000\$00112233445566778899aabbccddeeff\$b6465f75bbdaf958c4d968e628f782c17d2dca877fefe3004c40b67aeb0e4fb3"

    @Test
    fun existingCompatiblePinWithLeadingZero() = runBlocking {
        assertTrue(StudentPinHasher.verifyPin("0123", fixture))
        assertFalse(StudentPinHasher.verifyPin("1234", fixture))
        assertFalse(StudentPinHasher.verifyPin("123", fixture))
    }

    @Test
    fun rejectsInvalidFormat() = runBlocking {
        assertFalse(StudentPinHasher.verifyPin("0123", "invalid"))
        assertTrue(StudentPinHasher.isValidFourDigitPin("0123"))
        assertFalse(StudentPinHasher.isValidFourDigitPin("12345"))
    }

    @Test
    fun newSyntheticHashKeepsCompatibleFormat() = runBlocking {
        val hash = StudentPinHasher.hashPin("0123")
        val parts = hash.split('$')
        assertEquals(4, parts.size)
        assertEquals("pbkdf2_sha256", parts[0])
        assertEquals("50000", parts[1])
        assertTrue(parts[2].matches(Regex("[0-9a-f]{32}")))
        assertTrue(parts[3].matches(Regex("[0-9a-f]{64}")))
        assertTrue(StudentPinHasher.verifyPin("0123", hash))
    }
}
