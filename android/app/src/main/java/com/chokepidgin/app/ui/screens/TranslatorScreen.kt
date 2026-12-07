package com.chokepidgin.app.ui.screens

import android.content.Intent
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ContentCopy
import androidx.compose.material.icons.filled.Share
import androidx.compose.material.icons.filled.SwapHoriz
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilledTonalIconButton
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.chokepidgin.app.ui.components.SpeakButton
import com.chokepidgin.app.viewmodel.TranslatorUiState

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TranslatorScreen(
    state: TranslatorUiState,
    loadingText: String?,
    playingText: String?,
    onInputChange: (String) -> Unit,
    onSwapDirection: () -> Unit,
    onToneChange: (String) -> Unit,
    onTranslate: () -> Unit,
    onSpeak: (String) -> Unit
) {
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    val isEngToPidgin = state.direction == "eng-to-pidgin"

    val samplePhrases = if (isEngToPidgin) {
        listOf(
            "Where are you going?",
            "Did you eat yet?",
            "This food is really delicious!",
            "I'm finished with work for today."
        )
    } else {
        listOf(
            "Howzit brah, wea you stay?",
            "Dis grindz broke da mouth!",
            "No worry, pau hana soon.",
            "We go holoholo down da beach."
        )
    }

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp)
    ) {
        // Direction Bar
        ElevatedCard(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(16.dp)
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween
            ) {
                Text(
                    text = if (isEngToPidgin) "English" else "Hawaiian Pidgin",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary
                )
                FilledTonalIconButton(onClick = onSwapDirection) {
                    Icon(Icons.Filled.SwapHoriz, contentDescription = "Swap languages")
                }
                Text(
                    text = if (isEngToPidgin) "Hawaiian Pidgin" else "English",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.secondary
                )
            }
        }

        // Tone selector (only for English -> Pidgin)
        if (isEngToPidgin) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "Pidgin Style",
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "light" to "Light",
                        "standard" to "Standard",
                        "heavy" to "Heavy Local"
                    ).forEach { (key, label) ->
                        FilterChip(
                            selected = state.tone == key,
                            onClick = { onToneChange(key) },
                            label = { Text(label) }
                        )
                    }
                }
            }
        }

        OutlinedTextField(
            value = state.inputText,
            onValueChange = onInputChange,
            modifier = Modifier.fillMaxWidth(),
            minLines = 3,
            maxLines = 6,
            shape = RoundedCornerShape(14.dp),
            label = {
                Text(if (isEngToPidgin) "Enter English text" else "Enter Hawaiian Pidgin text")
            },
            placeholder = {
                Text(if (isEngToPidgin) "e.g. Let's go grab some food!" else "e.g. Eh brah, we go grind!")
            }
        )

        Button(
            onClick = onTranslate,
            enabled = state.inputText.isNotBlank() && !state.isLoading,
            modifier = Modifier
                .fillMaxWidth()
                .height(50.dp),
            shape = RoundedCornerShape(14.dp)
        ) {
            if (state.isLoading) {
                CircularProgressIndicator(
                    modifier = Modifier.size(20.dp),
                    strokeWidth = 2.dp,
                    color = MaterialTheme.colorScheme.onPrimary
                )
                Spacer(Modifier.width(10.dp))
                Text("Translating...")
            } else {
                Text("Translate", style = MaterialTheme.typography.titleMedium)
            }
        }

        state.error?.let { err ->
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.errorContainer),
                shape = RoundedCornerShape(12.dp)
            ) {
                Text(
                    text = err,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    modifier = Modifier.padding(14.dp),
                    style = MaterialTheme.typography.bodyMedium
                )
            }
        }

        state.result?.let { res ->
            Card(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                colors = CardDefaults.cardColors(
                    containerColor = MaterialTheme.colorScheme.primaryContainer
                )
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = if (isEngToPidgin) "Hawaiian Pidgin" else "English",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            if (isEngToPidgin) {
                                SpeakButton(
                                    textToSpeak = res.translation,
                                    loadingText = loadingText,
                                    playingText = playingText,
                                    onSpeak = onSpeak
                                )
                            }
                            IconButton(onClick = {
                                clipboard.setText(AnnotatedString(res.translation))
                            }) {
                                Icon(Icons.Filled.ContentCopy, contentDescription = "Copy translation")
                            }
                            IconButton(onClick = {
                                val intent = Intent(Intent.ACTION_SEND).apply {
                                    type = "text/plain"
                                    putExtra(Intent.EXTRA_TEXT, "${state.inputText} → ${res.translation} (via ChokePidgin)")
                                }
                                context.startActivity(Intent.createChooser(intent, "Share translation"))
                            }) {
                                Icon(Icons.Filled.Share, contentDescription = "Share translation")
                            }
                        }
                    }

                    Text(
                        text = res.translation,
                        style = MaterialTheme.typography.headlineMedium,
                        color = MaterialTheme.colorScheme.onSurface
                    )

                    res.explanation?.takeIf { it.isNotBlank() }?.let { note ->
                        Surface(
                            color = MaterialTheme.colorScheme.surface,
                            shape = RoundedCornerShape(12.dp)
                        ) {
                            Column(modifier = Modifier.padding(12.dp)) {
                                Text(
                                    text = "Local Note",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.secondary
                                )
                                Spacer(Modifier.height(4.dp))
                                Text(text = note, style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                }
            }
        }

        // Quick Samples
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                text = "Try a quick phrase",
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
            FlowRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                samplePhrases.forEach { sample ->
                    AssistChip(
                        onClick = { onInputChange(sample) },
                        label = { Text(sample) }
                    )
                }
            }
        }
    }
}
