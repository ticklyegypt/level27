package com.ticklyegypt.level27.companion

import java.time.LocalDate

/** One day of totals. null means Health Connect had nothing for that day: the cell stays empty, never 0. */
data class DayTotals(val date: LocalDate, val steps: Long?, val sleepMinutes: Long?)

/**
 * The file Level 27 already imports (Body -> Import -> Spreadsheet file): a header row, then one row a day,
 * year-month-day dates. next/test/fixtures/health-connect-export.csv is this exact format, and
 * next/test/app/health-export.test.mjs checks that Level 27 reads it.
 */
object Csv {
    const val HEADER = "date,steps,sleep minutes"
    fun write(days: List<DayTotals>): String = buildString {
        append(HEADER).append('\n')
        for (d in days.sortedBy { it.date }) {
            if (d.steps == null && d.sleepMinutes == null) continue
            append(d.date).append(',').append(d.steps?.toString() ?: "").append(',').append(d.sleepMinutes?.toString() ?: "").append('\n')
        }
    }
}
