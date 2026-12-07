package com.chokepidgin.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AddComment
import androidx.compose.material.icons.filled.Refresh
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.chokepidgin.app.data.model.LocalQuestionItem
import com.chokepidgin.app.ui.components.CategoryBadge
import com.chokepidgin.app.ui.components.SpeakButton
import com.chokepidgin.app.viewmodel.AskLocalUiState

@Composable
fun AskLocalScreen(
    state: AskLocalUiState,
    loadingText: String?,
    playingText: String?,
    onFilterSelect: (String) -> Unit,
    onRefresh: () -> Unit,
    onSubmitQuestion: (String, String, () -> Unit) -> Unit,
    onClearBanner: () -> Unit,
    onSpeak: (String) -> Unit
) {
    var showAskDialog by remember { mutableStateOf(false) }

    val filtered = remember(state.questions, state.selectedFilter) {
        when (state.selectedFilter) {
            "answered" -> state.questions.filter { it.status == "answered" }
            "ai_suggested" -> state.questions.filter { it.status == "ai_suggested" || it.responses.isNotEmpty() }
            else -> state.questions
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        // Header action bar
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically
        ) {
            Button(
                onClick = {
                    onClearBanner()
                    showAskDialog = true
                },
                shape = RoundedCornerShape(14.dp)
            ) {
                Icon(Icons.Filled.AddComment, contentDescription = null, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(8.dp))
                Text("Ask a Local")
            }
            IconButton(onClick = onRefresh) {
                Icon(Icons.Filled.Refresh, contentDescription = "Refresh questions")
            }
        }

        // Filter row
        Row(
            modifier = Modifier.padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            listOf(
                "all" to "All (${state.questions.size})",
                "ai_suggested" to "With Answers",
                "answered" to "Expert Answered"
            ).forEach { (key, label) ->
                FilterChip(
                    selected = state.selectedFilter == key,
                    onClick = { onFilterSelect(key) },
                    label = { Text(label) }
                )
            }
        }

        state.submitSuccess?.let { msg ->
            Card(
                colors = CardDefaults.cardColors(containerColor = MaterialTheme.colorScheme.secondaryContainer),
                shape = RoundedCornerShape(12.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 6.dp)
            ) {
                Text(
                    text = "🤙 $msg",
                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                    style = MaterialTheme.typography.bodyMedium,
                    modifier = Modifier.padding(12.dp)
                )
            }
        }

        when {
            state.isLoading && state.questions.isEmpty() -> {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
            state.error != null && state.questions.isEmpty() -> {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text(state.error, color = MaterialTheme.colorScheme.error)
                        Button(onClick = onRefresh) { Text("Retry") }
                    }
                }
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    items(filtered, key = { it.id }) { item ->
                        QuestionCard(
                            item = item,
                            loadingText = loadingText,
                            playingText = playingText,
                            onSpeak = onSpeak
                        )
                    }
                }
            }
        }
    }

    if (showAskDialog) {
        AskQuestionDialog(
            isSubmitting = state.isSubmitting,
            error = state.error,
            onDismiss = { if (!state.isSubmitting) showAskDialog = false },
            onSubmit = { name, question ->
                onSubmitQuestion(name, question) {
                    showAskDialog = false
                }
            }
        )
    }
}

@Composable
private fun QuestionCard(
    item: LocalQuestionItem,
    loadingText: String?,
    playingText: String?,
    onSpeak: (String) -> Unit
) {
    ElevatedCard(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp)
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp)
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically
            ) {
                Text(
                    text = item.userName.ifBlank { "Anonymous" },
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.primary
                )
                CategoryBadge(
                    when (item.status) {
                        "answered" -> "Local Expert"
                        "ai_suggested" -> "Kimo AI"
                        else -> if (item.responses.isNotEmpty()) "Answered" else "Pending"
                    }
                )
            }

            Text(
                text = item.questionText,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.SemiBold
            )

            if (item.responses.isNotEmpty()) {
                HorizontalDivider()
                item.responses.forEach { reply ->
                    val spokenPart = reply.responseText.substringBefore("\n\n*English:").trim()
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceContainer,
                        shape = RoundedCornerShape(12.dp),
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(
                            modifier = Modifier.padding(12.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp)
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically
                            ) {
                                Text(
                                    text = "🌺 ${reply.responderName}",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.secondary
                                )
                                if (spokenPart.isNotBlank()) {
                                    SpeakButton(
                                        textToSpeak = spokenPart.take(500),
                                        loadingText = loadingText,
                                        playingText = playingText,
                                        onSpeak = onSpeak
                                    )
                                }
                            }
                            Text(
                                text = reply.responseText.replace("*", ""),
                                style = MaterialTheme.typography.bodyMedium
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun AskQuestionDialog(
    isSubmitting: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onSubmit: (String, String) -> Unit
) {
    var name by remember { mutableStateOf("") }
    var question by remember { mutableStateOf("") }

    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Ask a Local 🏝️") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(
                    text = "Ask anything about Hawaiian Pidgin, slang, or local etiquette. Uncle Kimo (AI) will give an instant suggestion while local experts review!",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant
                )
                OutlinedTextField(
                    value = name,
                    onValueChange = { name = it },
                    label = { Text("Your Name (optional)") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                OutlinedTextField(
                    value = question,
                    onValueChange = { question = it },
                    label = { Text("Your Question (min 10 chars)") },
                    minLines = 3,
                    maxLines = 5,
                    modifier = Modifier.fillMaxWidth()
                )
                error?.let {
                    Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodyMedium)
                }
            }
        },
        confirmButton = {
            Button(
                onClick = { onSubmit(name, question) },
                enabled = question.trim().length >= 10 && !isSubmitting
            ) {
                if (isSubmitting) {
                    CircularProgressIndicator(modifier = Modifier.size(16.dp), strokeWidth = 2.dp)
                    Spacer(Modifier.width(8.dp))
                    Text("Sending...")
                } else {
                    Text("Submit")
                }
            }
        },
        dismissButton = {
            TextButton(onClick = onDismiss, enabled = !isSubmitting) {
                Text("Cancel")
            }
        }
    )
}
