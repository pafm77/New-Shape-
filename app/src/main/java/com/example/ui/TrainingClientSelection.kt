package com.example.ui

/** Retain a selected active client through list refreshes. */
internal fun resolveTrainingClientId(selectedId: String?, activeIds: List<String>): String =
    selectedId?.takeIf { it in activeIds } ?: activeIds.firstOrNull().orEmpty()
