package com.ticklyegypt.level27.companion

import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.*
import androidx.glance.action.clickable
import androidx.glance.appwidget.*
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.layout.*
import androidx.glance.text.*
import androidx.health.connect.client.HealthConnectClient
import java.time.LocalDate
import java.time.temporal.ChronoUnit

/**
 * Home-screen widget: days left to the countdown date and today's steps from Health Connect. A tap opens
 * Level 27 in the browser. It shows nothing from your Level 27 account (tasks, money): the companion has no
 * internet access and no sign-in, so it can't read them. That stays a possible later step.
 */
const val COUNTDOWN_DATE = "2027-06-01" // the countdown date set in Level 27 on Dec 31, 2026
const val APP_URL = "https://level27.ticklyegypt.com/"

class Level27Widget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        val left = ChronoUnit.DAYS.between(LocalDate.now(), LocalDate.parse(COUNTDOWN_DATE)).coerceAtLeast(0)
        val steps: Long? = try {
            if (HealthReader.status(context) == HealthConnectClient.SDK_AVAILABLE) {
                val c = HealthConnectClient.getOrCreate(context)
                if (HealthReader.granted(c)) HealthReader.lastDays(c, days = 1).firstOrNull()?.steps else null
            } else null
        } catch (_: Exception) { null }
        provideContent { GlanceTheme {
            Column(GlanceModifier.fillMaxSize().background(GlanceTheme.colors.widgetBackground).padding(16.dp)
                .clickable(actionStartActivity(Intent(Intent.ACTION_VIEW, Uri.parse(APP_URL))))) {
                Text("Countdown", style = TextStyle(fontSize = 13.sp, color = GlanceTheme.colors.onSurfaceVariant))
                Text("$left days", style = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.Bold, color = GlanceTheme.colors.onSurface))
                Spacer(GlanceModifier.defaultWeight())
                Text(if (steps == null) "Steps: open the app to allow" else "$steps steps today", style = TextStyle(fontSize = 15.sp, color = GlanceTheme.colors.onSurface), maxLines = 1)
            }
        } }
    }
}
class Level27WidgetReceiver : GlanceAppWidgetReceiver() { override val glanceAppWidget: GlanceAppWidget = Level27Widget() }
