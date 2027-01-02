package com.ticklyegypt.level27.companion

import android.content.Context
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.permission.HealthPermission
import androidx.health.connect.client.records.SleepSessionRecord
import androidx.health.connect.client.records.StepsRecord
import androidx.health.connect.client.request.AggregateGroupByPeriodRequest
import androidx.health.connect.client.request.ReadRecordsRequest
import androidx.health.connect.client.time.TimeRangeFilter
import java.time.Duration
import java.time.LocalDate
import java.time.Period
import java.time.ZoneId

/** Read-only access to daily steps and sleep. Nothing is written to Health Connect. */
object HealthReader {
    val PERMISSIONS = setOf(HealthPermission.getReadPermission(StepsRecord::class), HealthPermission.getReadPermission(SleepSessionRecord::class))

    /** SDK_AVAILABLE, or why not (not installed, needs an update). */
    fun status(context: Context): Int = HealthConnectClient.getSdkStatus(context)

    suspend fun granted(client: HealthConnectClient): Boolean = client.permissionController.getGrantedPermissions().containsAll(PERMISSIONS)

    /** Steps per calendar day (device time zone) and minutes asleep for the night that ended that morning. */
    suspend fun lastDays(client: HealthConnectClient, days: Int = 14, zone: ZoneId = ZoneId.systemDefault()): List<DayTotals> {
        val today = LocalDate.now(zone)
        val start = today.minusDays(days.toLong() - 1)
        val steps = client.aggregateGroupByPeriod(AggregateGroupByPeriodRequest(
            metrics = setOf(StepsRecord.COUNT_TOTAL),
            timeRangeFilter = TimeRangeFilter.between(start.atStartOfDay(), today.plusDays(1).atStartOfDay()),
            timeRangeSlicer = Period.ofDays(1),
        )).associate { it.startTime.toLocalDate() to it.result[StepsRecord.COUNT_TOTAL] }
        // A night counts for the day it ends on, from noon the day before to noon that day.
        val sleep = HashMap<LocalDate, Long>()
        var page: String? = null
        do {
            val r = client.readRecords(ReadRecordsRequest(SleepSessionRecord::class,
                TimeRangeFilter.between(start.minusDays(1).atTime(12, 0).atZone(zone).toInstant(), today.atTime(12, 0).atZone(zone).toInstant()), pageToken = page))
            for (s in r.records) {
                val asleep = s.stages.filter { it.stage !in setOf(SleepSessionRecord.STAGE_TYPE_AWAKE, SleepSessionRecord.STAGE_TYPE_AWAKE_IN_BED, SleepSessionRecord.STAGE_TYPE_OUT_OF_BED) }
                val minutes = if (asleep.isEmpty()) Duration.between(s.startTime, s.endTime).toMinutes() else asleep.sumOf { Duration.between(it.startTime, it.endTime).toMinutes() }
                val day = s.endTime.atZone(zone).let { if (it.hour < 12) it.toLocalDate() else it.toLocalDate().plusDays(1) }
                sleep[day] = (sleep[day] ?: 0) + minutes
            }
            page = r.pageToken
        } while (page != null)
        return (0 until days).map { start.plusDays(it.toLong()) }.map { d -> DayTotals(d, steps[d], sleep[d]?.coerceAtMost(16 * 60)) }
    }
}
