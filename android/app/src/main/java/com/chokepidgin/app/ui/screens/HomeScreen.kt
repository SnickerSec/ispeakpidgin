package com.chokepidgin.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.AutoStories
import androidx.compose.material.icons.filled.Book
import androidx.compose.material.icons.filled.Favorite
import androidx.compose.material.icons.filled.FavoriteBorder
import androidx.compose.material.icons.filled.FormatQuote
import androidx.compose.material.icons.filled.Forum
import androidx.compose.material.icons.filled.Quiz
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.chokepidgin.app.data.model.DailyWordResponse
import com.chokepidgin.app.data.model.DictionaryEntry
import com.chokepidgin.app.ui.components.SpeakButton
import com.chokepidgin.app.ui.theme.LagoonTeal
import com.chokepidgin.app.ui.theme.OceanBlue

@Composable
fun HomeScreen(
    dailyWord: DailyWordResponse?,
    totalWords: Int,
    savedCount: Int,
    bestQuizScore: Int,
    wordleWins: Int,
    favoriteIds: Set<String>,
    loadingText: String?,
    playingText: String?,
    onSpeak: (String) -> Unit,
    onToggleFavorite: (String) -> Unit,
    onOpenWord: (DictionaryEntry) -> Unit,
    onNavigateDictionary: () -> Unit,
    onNavigateTranslator: () -> Unit,
    onNavigateTalkStory: () -> Unit,
    onNavigateStories: () -> Unit,
    onNavigatePhrases: () -> Unit,
    onNavigateAskLocal: () -> Unit,
    onNavigateGames: () -> Unit
) {
    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(16.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)
    ) {
        item {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .clip(RoundedCornerShape(20.dp))
                    .background(
                        Brush.linearGradient(listOf(OceanBlue, LagoonTeal))
                    )
                    .padding(20.dp)
            ) {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        text = "Howzit! 🌺🤙",
                        style = MaterialTheme.typography.headlineLarge,
                        color = Color.White
                    )
                    Text(
                        text = "Learn authentic Hawaiian Pidgin with Uncle Kimo audio, AI translation, phrases, and daily island games.",
                        style = MaterialTheme.typography.bodyLarge,
                        color = Color.White.copy(alpha = 0.92f)
                    )
                }
            }
        }

        // Word of the Day Card
        item {
            Text(
                text = "Word of the Day",
                style = MaterialTheme.typography.titleLarge
            )
            Spacer(Modifier.height(8.dp))
            ElevatedCard(
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable(enabled = dailyWord != null) {
                        dailyWord?.word?.let(onOpenWord)
                    },
                shape = RoundedCornerShape(18.dp)
            ) {
                if (dailyWord == null) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(24.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        Text(
                            text = "Loading today's Pidgin word...",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant
                        )
                    }
                } else {
                    val word = dailyWord.word
                    val isFav = favoriteIds.contains(word.id)
                    Column(
                        modifier = Modifier.padding(18.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = word.pidgin,
                                    style = MaterialTheme.typography.headlineMedium,
                                    color = MaterialTheme.colorScheme.primary
                                )
                                word.pronunciation?.takeIf { it.isNotBlank() }?.let { pron ->
                                    Text(
                                        text = "/$pron/",
                                        style = MaterialTheme.typography.bodyMedium,
                                        fontStyle = FontStyle.Italic,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                SpeakButton(
                                    textToSpeak = word.pidgin,
                                    loadingText = loadingText,
                                    playingText = playingText,
                                    onSpeak = onSpeak
                                )
                                IconButton(onClick = { onToggleFavorite(word.id) }) {
                                    Icon(
                                        imageVector = if (isFav) Icons.Filled.Favorite else Icons.Filled.FavoriteBorder,
                                        contentDescription = "Favorite",
                                        tint = if (isFav) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.onSurfaceVariant
                                    )
                                }
                            }
                        }
                        Text(
                            text = word.allEnglishFormatted,
                            style = MaterialTheme.typography.titleMedium
                        )
                        word.examples.firstOrNull()?.let { ex ->
                            Surface(
                                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f),
                                shape = RoundedCornerShape(10.dp)
                            ) {
                                Text(
                                    text = "\"$ex\"",
                                    style = MaterialTheme.typography.bodyMedium,
                                    fontStyle = FontStyle.Italic,
                                    modifier = Modifier.padding(10.dp)
                                )
                            }
                        }
                        Text(
                            text = "Tap for usage, origin & more examples →",
                            style = MaterialTheme.typography.labelMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                    }
                }
            }
        }

        // Stats Strip
        item {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp)
            ) {
                StatCard("Words", if (totalWords > 0) "$totalWords+" else "...", Modifier.weight(1f))
                StatCard("Saved", "$savedCount", Modifier.weight(1f))
                StatCard("Best Quiz", "$bestQuizScore", Modifier.weight(1f))
                StatCard("Wordles", "$wordleWins", Modifier.weight(1f))
            }
        }

        // Quick Actions Grid
        item {
            Text(
                text = "Explore ChokePidgin",
                style = MaterialTheme.typography.titleLarge
            )
            Spacer(Modifier.height(8.dp))
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    QuickActionCard(
                        title = "Dictionary",
                        subtitle = "Search & listen",
                        icon = Icons.Filled.Book,
                        onClick = onNavigateDictionary,
                        modifier = Modifier.weight(1f)
                    )
                    QuickActionCard(
                        title = "Translator",
                        subtitle = "English ↔ Pidgin",
                        icon = Icons.Filled.Translate,
                        onClick = onNavigateTranslator,
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    QuickActionCard(
                        title = "Talk Story AI",
                        subtitle = "Chat wit' locals",
                        icon = Icons.AutoMirrored.Filled.Chat,
                        onClick = onNavigateTalkStory,
                        modifier = Modifier.weight(1f)
                    )
                    QuickActionCard(
                        title = "Stories",
                        subtitle = "Bilingual tales",
                        icon = Icons.Filled.AutoStories,
                        onClick = onNavigateStories,
                        modifier = Modifier.weight(1f)
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp)
                ) {
                    QuickActionCard(
                        title = "Phrases",
                        subtitle = "Local expressions",
                        icon = Icons.Filled.FormatQuote,
                        onClick = onNavigatePhrases,
                        modifier = Modifier.weight(1f)
                    )
                    QuickActionCard(
                        title = "Ask a Local",
                        subtitle = "Community Q&A",
                        icon = Icons.Filled.Forum,
                        onClick = onNavigateAskLocal,
                        modifier = Modifier.weight(1f)
                    )
                }
                QuickActionCard(
                    title = "Games & Quiz",
                    subtitle = "Play Daily Pidgin Wordle & test your local knowledge",
                    icon = Icons.Filled.Quiz,
                    onClick = onNavigateGames,
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }
    }
}

@Composable
private fun StatCard(label: String, value: String, modifier: Modifier = Modifier) {
    Card(
        modifier = modifier,
        shape = RoundedCornerShape(14.dp),
        colors = CardDefaults.cardColors(
            containerColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.55f)
        )
    ) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .padding(vertical = 12.dp, horizontal = 8.dp),
            horizontalAlignment = Alignment.CenterHorizontally
        ) {
            Text(
                text = value,
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.primary
            )
            Text(
                text = label,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}

@Composable
private fun QuickActionCard(
    title: String,
    subtitle: String,
    icon: ImageVector,
    onClick: () -> Unit,
    modifier: Modifier = Modifier
) {
    ElevatedCard(
        modifier = modifier.clickable(onClick = onClick),
        shape = RoundedCornerShape(16.dp)
    ) {
        Column(
            modifier = Modifier.padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            Icon(
                imageVector = icon,
                contentDescription = title,
                tint = MaterialTheme.colorScheme.primary,
                modifier = Modifier.size(28.dp)
            )
            Text(text = title, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(
                text = subtitle,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant
            )
        }
    }
}
