package com.chokepidgin.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.FilledIconButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.chokepidgin.app.ui.components.SpeakButton
import com.chokepidgin.app.viewmodel.TalkStoryMessage
import com.chokepidgin.app.viewmodel.TalkStoryUiState

data class PersonaInfo(val key: String, val emoji: String, val name: String, val role: String)
data class ScenarioInfo(val key: String, val label: String)

private val TALK_STORY_PERSONAS = listOf(
    PersonaInfo("kimo", "🎣", "Uncle Kimo", "Elder & storyteller"),
    PersonaInfo("aunty_pua", "🍱", "Aunty Pua", "Drive-in cook"),
    PersonaInfo("hoku", "🌺", "Sister Hoku", "Island guide"),
    PersonaInfo("keanu", "🏄", "Keanu", "North Shore surfer"),
    PersonaInfo("kaipo", "🚗", "Cousin Kaipo", "Oahu local")
)

private val TALK_STORY_SCENARIOS = listOf(
    ScenarioInfo("general", "General Chat"),
    ScenarioInfo("drive-in", "Local Drive-In"),
    ScenarioInfo("surf-lineup", "Surf Lineup"),
    ScenarioInfo("pau-hana", "Pau Hana"),
    ScenarioInfo("airport-greeting", "Airport Pickup"),
    ScenarioInfo("holoholo-cruise", "Holoholo Cruise"),
    ScenarioInfo("kanakapila-jam", "Kanakapila Jam"),
    ScenarioInfo("farmers-market", "Farmers Market")
)

@OptIn(ExperimentalLayoutApi::class)
@Composable
fun TalkStoryScreen(
    state: TalkStoryUiState,
    loadingText: String?,
    playingText: String?,
    onCharacterSelect: (String) -> Unit,
    onScenarioSelect: (String) -> Unit,
    onInputChange: (String) -> Unit,
    onSend: (String?) -> Unit,
    onClearChat: () -> Unit,
    onSpeak: (String, String?) -> Unit
) {
    val listState = rememberLazyListState()
    val activePersona = TALK_STORY_PERSONAS.firstOrNull { it.key == state.selectedCharacter }
        ?: TALK_STORY_PERSONAS.first()

    LaunchedEffect(state.messages.size) {
        if (state.messages.isNotEmpty()) {
            listState.animateScrollToItem(state.messages.lastIndex)
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        // Persona Selector
        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            items(TALK_STORY_PERSONAS) { persona ->
                FilterChip(
                    selected = state.selectedCharacter == persona.key,
                    onClick = { onCharacterSelect(persona.key) },
                    label = { Text("${persona.emoji} ${persona.name}") }
                )
            }
        }

        // Scenario Selector
        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            items(TALK_STORY_SCENARIOS) { scenario ->
                FilterChip(
                    selected = state.selectedScenario == scenario.key,
                    onClick = { onScenarioSelect(scenario.key) },
                    label = { Text(scenario.label) }
                )
            }
        }

        Spacer(Modifier.height(4.dp))
        HorizontalDivider()

        // Messages area
        if (state.messages.isEmpty()) {
            Box(
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth()
                    .padding(20.dp),
                contentAlignment = Alignment.Center
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(
                        text = "${activePersona.emoji} Talk Story wit' ${activePersona.name}",
                        style = MaterialTheme.typography.headlineMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                    Text(
                        text = "${activePersona.role} — Practice real Hawaiian Pidgin conversation with English translations, grammar tips, and authentic audio.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                    Spacer(Modifier.height(4.dp))
                    val starters = when (state.selectedScenario) {
                        "drive-in" -> listOf(
                            "Howzit! What's da special today?",
                            "Can I get one loco moco, two scoops rice?"
                        )
                        "surf-lineup" -> listOf(
                            "How's da swell looking today?",
                            "Any good waves on da South Shore?"
                        )
                        else -> listOf(
                            "Howzit! Teach me one local greeting.",
                            "Where's da best place fo' get ono grindz?",
                            "What does 'pau hana' mean?"
                        )
                    }
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                        verticalArrangement = Arrangement.spacedBy(6.dp)
                    ) {
                        starters.forEach { prompt ->
                            AssistChip(
                                onClick = { onSend(prompt) },
                                label = { Text(prompt) }
                            )
                        }
                    }
                }
            }
        } else {
            LazyColumn(
                state = listState,
                modifier = Modifier
                    .weight(1f)
                    .fillMaxWidth(),
                contentPadding = PaddingValues(16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                items(state.messages, key = { it.id }) { msg ->
                    TalkStoryBubble(
                        message = msg,
                        loadingText = loadingText,
                        playingText = playingText,
                        onSpeak = onSpeak
                    )
                }
                if (state.isSending) {
                    item {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            modifier = Modifier.padding(vertical = 4.dp)
                        ) {
                            CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp)
                            Text(
                                text = "${activePersona.name} stay thinking...",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }
            }
        }

        state.error?.let { err ->
            Surface(
                color = MaterialTheme.colorScheme.errorContainer,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = err,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp)
                )
            }
        }

        // Input Bar
        Surface(
            color = MaterialTheme.colorScheme.surface,
            tonalElevation = 2.dp,
            modifier = Modifier.fillMaxWidth()
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp)
            ) {
                if (state.messages.isNotEmpty()) {
                    IconButton(onClick = onClearChat) {
                        Icon(Icons.Filled.Refresh, contentDescription = "New conversation")
                    }
                }
                OutlinedTextField(
                    value = state.inputText,
                    onValueChange = onInputChange,
                    modifier = Modifier.weight(1f),
                    placeholder = { Text("Talk story in English or Pidgin...", maxLines = 1) },
                    maxLines = 3,
                    shape = RoundedCornerShape(22.dp)
                )
                FilledIconButton(
                    onClick = { onSend(null) },
                    enabled = state.inputText.isNotBlank() && !state.isSending
                ) {
                    Icon(Icons.AutoMirrored.Filled.Send, contentDescription = "Send")
                }
            }
        }
    }
}

@Composable
private fun TalkStoryBubble(
    message: TalkStoryMessage,
    loadingText: String?,
    playingText: String?,
    onSpeak: (String, String?) -> Unit
) {
    val persona = TALK_STORY_PERSONAS.firstOrNull { it.key == message.characterKey }
        ?: TALK_STORY_PERSONAS.first()

    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (message.isUser) Arrangement.End else Arrangement.Start
    ) {
        if (message.isUser) {
            Card(
                shape = RoundedCornerShape(18.dp, 18.dp, 4.dp, 18.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.primary),
                modifier = Modifier.widthIn(max = 290.dp)
            ) {
                Text(
                    text = message.pidgin,
                    color = MaterialTheme.colorScheme.onPrimary,
                    style = MaterialTheme.typography.bodyLarge,
                    modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)
                )
            }
        } else {
            Card(
                shape = RoundedCornerShape(18.dp, 18.dp, 18.dp, 4.dp),
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.surface),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                modifier = Modifier.widthIn(max = 320.dp)
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically
                    ) {
                        Text(
                            text = "${persona.emoji} ${persona.name}",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                        SpeakButton(
                            textToSpeak = message.pidgin,
                            loadingText = loadingText,
                            playingText = playingText,
                            onSpeak = { text -> onSpeak(text, message.voiceId) }
                        )
                    }

                    Text(
                        text = message.pidgin,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.SemiBold
                    )

                    message.translation?.let { eng ->
                        Text(
                            text = eng,
                            style = MaterialTheme.typography.bodyMedium,
                            fontStyle = FontStyle.Italic,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }

                    message.hint?.let { hint ->
                        Surface(
                            color = MaterialTheme.colorScheme.secondaryContainer,
                            shape = RoundedCornerShape(10.dp)
                        ) {
                            Text(
                                text = "💡 $hint",
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSecondaryContainer,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp)
                            )
                        }
                    }
                }
            }
        }
    }
}
