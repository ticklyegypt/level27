package com.ticklyegypt.level27.companion

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.result.contract.ActivityResultContract
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.core.content.FileProvider
import androidx.health.connect.client.HealthConnectClient
import androidx.health.connect.client.PermissionController
import androidx.lifecycle.lifecycleScope
import kotlinx.coroutines.launch
import java.io.File
import java.time.LocalDate

/** One screen: connect Health Connect (read only), see the last 14 days, share them as a file for Level 27. */
class MainActivity : ComponentActivity() {
    private val ask = registerForActivityResult(PermissionController.createRequestPermissionResultContract() as ActivityResultContract<Set<String>, Set<String>>) { refresh() }
    private var state by mutableStateOf<UiState>(UiState.Loading)

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setContent { MaterialTheme { Surface(Modifier.fillMaxSize()) { Screen(state, onConnect = { ask.launch(HealthReader.PERMISSIONS) }, onShare = ::share) } } }
        refresh()
    }
    override fun onResume() { super.onResume(); refresh() }

    private fun refresh() {
        if (HealthReader.status(this) != HealthConnectClient.SDK_AVAILABLE) { state = UiState.Unavailable; return }
        val client = HealthConnectClient.getOrCreate(this)
        lifecycleScope.launch {
            state = try { if (!HealthReader.granted(client)) UiState.NeedsPermission else UiState.Ready(HealthReader.lastDays(client)) }
            catch (e: Exception) { UiState.Failed(e.message ?: "Health Connect could not be read.") }
        }
    }
    private fun share(days: List<DayTotals>) {
        val dir = File(cacheDir, "exports").apply { mkdirs() }
        val f = File(dir, "level27-health-${LocalDate.now()}.csv").apply { writeText(Csv.write(days)) }
        val uri: Uri = FileProvider.getUriForFile(this, "$packageName.files", f)
        startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/csv").putExtra(Intent.EXTRA_STREAM, uri).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION), "Save or send the file"))
    }
}

sealed interface UiState {
    data object Loading : UiState
    data object Unavailable : UiState
    data object NeedsPermission : UiState
    data class Ready(val days: List<DayTotals>) : UiState
    data class Failed(val why: String) : UiState
}

@Composable
private fun Screen(s: UiState, onConnect: () -> Unit, onShare: (List<DayTotals>) -> Unit) {
    Column(Modifier.padding(24.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Level 27 Companion", style = MaterialTheme.typography.headlineSmall)
        Text("Reads steps and sleep from Health Connect. It has no internet access: you share a file and import it in Level 27 (Body, then Import).", style = MaterialTheme.typography.bodyMedium)
        when (s) {
            UiState.Loading -> CircularProgressIndicator()
            UiState.Unavailable -> Text("Health Connect isn't available on this phone, or needs an update. Typing your steps and sleep in Level 27 still works.")
            UiState.NeedsPermission -> Button(onClick = onConnect) { Text("Allow steps and sleep (read only)") }
            is UiState.Failed -> Text(s.why)
            is UiState.Ready -> {
                val withData = s.days.filter { it.steps != null || it.sleepMinutes != null }
                if (withData.isEmpty()) Text("Health Connect has no steps or sleep for the last 14 days. Check that Mi Fitness (or another app) writes to Health Connect.")
                for (d in s.days.takeLast(7).reversed()) Text("${d.date}: ${d.steps?.let { "$it steps" } ?: "no steps"}, ${d.sleepMinutes?.let { "${it / 60}h ${it % 60}m sleep" } ?: "no sleep"}")
                Button(onClick = { onShare(s.days) }, enabled = withData.isNotEmpty()) { Text("Share 14 days as a file") }
            }
        }
    }
}
