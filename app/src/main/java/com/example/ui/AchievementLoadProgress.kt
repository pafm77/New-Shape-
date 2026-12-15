package com.example.ui

import com.example.data.model.WorkoutLoadLogRecord

internal data class AchievementLoadProgress(val progressions: Int, val exercises: Int)

private class ExerciseLoads(var first: WorkoutLoadLogRecord, var max: Double)

// Mirror web in a single pass, retaining the original order on timestamp ties.
internal fun achievementLoadProgress(clientId: String, logs: List<WorkoutLoadLogRecord>): AchievementLoadProgress {
    val values = mutableMapOf<String, ExerciseLoads>()
    for (log in logs) {
        if (log.clientId != clientId || !log.numericKg.isFinite() || log.numericKg <= 0.0) continue
        val name = log.exerciseName.trim().lowercase()
        if (name.isEmpty()) continue
        val entry = values.getOrPut(name) { ExerciseLoads(log, log.numericKg) }
        if (log.loggedAtMillis < entry.first.loggedAtMillis) entry.first = log
        entry.max = maxOf(entry.max, log.numericKg)
    }
    return AchievementLoadProgress(values.values.count { it.max > it.first.numericKg + 0.05 }, values.size)
}
