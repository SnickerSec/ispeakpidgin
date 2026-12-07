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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Clear
import androidx.compose.material.icons.filled.Search
import androidx.compose.material3.Button
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.unit.dp
import com.chokepidgin.app.data.model.PhraseItem
import com.chokepidgin.app.data.repository.PidginRepository
import com.chokepidgin.app.ui.components.CategoryBadge
import com.chokepidgin.app.ui.components.SpeakButton
import com.chokepidgin.app.viewmodel.PhrasesUiState

@Composable
fun PhrasesScreen(
    state: PhrasesUiState,
    loadingText: String?,
    playingText: String?,
    onSearchChange: (String) -> Unit,
    onCategorySelect: (String?) -> Unit,
    onSpeak: (String) -> Unit,
    onRetry: () -> Unit
) {
    val filtered = remember(state.phrases, state.searchQuery, state.selectedCategory) {
        val q = PidginRepository.normalizeText(state.searchQuery)
        state.phrases.filter { item ->
            val matchesCat = state.selectedCategory == null ||
                item.category.equals(state.selectedCategory, ignoreCase = true)
            val matchesQ = q.isEmpty() ||
                PidginRepository.normalizeText(item.pidgin).contains(q) ||
                PidginRepository.normalizeText(item.english).contains(q) ||
                PidginRepository.normalizeText(item.context.orEmpty()).contains(q)
            matchesCat && matchesQ
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        OutlinedTextField(
            value = state.searchQuery,
            onValueChange = onSearchChange,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 10.dp),
            placeholder = { Text("Search Pidgin phrases...") },
            leadingIcon = { Icon(Icons.Filled.Search, contentDescription = "Search") },
            trailingIcon = {
                if (state.searchQuery.isNotEmpty()) {
                    IconButton(onClick = { onSearchChange("") }) {
                        Icon(Icons.Filled.Clear, contentDescription = "Clear")
                    }
                }
            },
            singleLine = true,
            shape = RoundedCornerShape(14.dp)
        )

        LazyRow(
            contentPadding = PaddingValues(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp)
        ) {
            item {
                FilterChip(
                    selected = state.selectedCategory == null,
                    onClick = { onCategorySelect(null) },
                    label = { Text("All (${state.phrases.size})") }
                )
            }
            items(state.categories) { cat ->
                FilterChip(
                    selected = state.selectedCategory == cat,
                    onClick = { onCategorySelect(if (state.selectedCategory == cat) null else cat) },
                    label = { Text(cat.replaceFirstChar { it.uppercase() }) }
                )
            }
        }

        Spacer(Modifier.height(6.dp))

        when {
            state.isLoading && state.phrases.isEmpty() -> {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    CircularProgressIndicator()
                }
            }
            state.error != null && state.phrases.isEmpty() -> {
                Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                    Column(
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text(state.error, color = MaterialTheme.colorScheme.error)
                        Button(onClick = onRetry) { Text("Retry") }
                    }
                }
            }
            else -> {
                LazyColumn(
                    modifier = Modifier.fillMaxSize(),
                    contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    items(filtered, key = { it.id }) { phrase ->
                        PhraseCard(
                            phrase = phrase,
                            loadingText = loadingText,
                            playingText = playingText,
                            onSpeak = onSpeak
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun PhraseCard(
    phrase: PhraseItem,
    loadingText: String?,
    playingText: String?,
    onSpeak: (String) -> Unit
) {
    ElevatedCard(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(16.dp)
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(14.dp),
            verticalAlignment = Alignment.CenterVertically
        ) {
            Column(
                modifier = Modifier.weight(1f),
                verticalArrangement = Arrangement.spacedBy(4.dp)
            ) {
                CategoryBadge(phrase.category)
                Text(
                    text = phrase.pidgin,
                    style = MaterialTheme.typography.titleLarge,
                    color = MaterialTheme.colorScheme.primary
                )
                Text(
                    text = phrase.english,
                    style = MaterialTheme.typography.bodyLarge
                )
                phrase.pronunciation?.takeIf { it.isNotBlank() }?.let { pron ->
                    Text(
                        text = "/$pron/",
                        style = MaterialTheme.typography.bodyMedium,
                        fontStyle = FontStyle.Italic,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
                phrase.context?.takeIf { it.isNotBlank() }?.let { ctx ->
                    Text(
                        text = ctx,
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            }
            SpeakButton(
                textToSpeak = phrase.pidgin,
                loadingText = loadingText,
                playingText = playingText,
                onSpeak = onSpeak
            )
        }
    }
}
