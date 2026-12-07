package com.chokepidgin.app.ui.screens

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ElevatedCard
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Tab
import androidx.compose.material3.TabRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.chokepidgin.app.ui.components.SpeakButton
import com.chokepidgin.app.ui.theme.PalmGreen
import com.chokepidgin.app.ui.theme.SunGold
import com.chokepidgin.app.viewmodel.LetterStatus
import com.chokepidgin.app.viewmodel.QuizUiState
import com.chokepidgin.app.viewmodel.WordleUiState

@Composable
fun GamesScreen(
    quizState: QuizUiState,
    wordleState: WordleUiState,
    loadingText: String?,
    playingText: String?,
    onStartQuiz: () -> Unit,
    onSelectQuizOption: (Int) -> Unit,
    onNextQuizQuestion: () -> Unit,
    onWordleKey: (Char) -> Unit,
    onWordleBackspace: () -> Unit,
    onWordleSubmit: () -> Unit,
    onReloadWordle: () -> Unit,
    onSpeak: (String) -> Unit
) {
    var selectedTab by rememberSaveable { mutableIntStateOf(0) }

    Column(modifier = Modifier.fillMaxSize()) {
        TabRow(selectedTabIndex = selectedTab) {
            Tab(
                selected = selectedTab == 0,
                onClick = { selectedTab = 0 },
                text = { Text("Daily Wordle") }
            )
            Tab(
                selected = selectedTab == 1,
                onClick = { selectedTab = 1 },
                text = { Text("Pidgin Quiz") }
            )
        }

        when (selectedTab) {
            0 -> WordleTab(
                state = wordleState,
                loadingText = loadingText,
                playingText = playingText,
                onKey = onWordleKey,
                onBackspace = onWordleBackspace,
                onSubmit = onWordleSubmit,
                onReload = onReloadWordle,
                onSpeak = onSpeak
            )
            1 -> QuizTab(
                state = quizState,
                onStartQuiz = onStartQuiz,
                onSelectOption = onSelectQuizOption,
                onNextQuestion = onNextQuizQuestion
            )
        }
    }
}

@Composable
private fun WordleTab(
    state: WordleUiState,
    loadingText: String?,
    playingText: String?,
    onKey: (Char) -> Unit,
    onBackspace: () -> Unit,
    onSubmit: () -> Unit,
    onReload: () -> Unit,
    onSpeak: (String) -> Unit
) {
    val daily = state.daily
    if (state.isLoading && daily == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            CircularProgressIndicator()
        }
        return
    }
    if (daily == null) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Column(
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(12.dp)
            ) {
                Text(state.message ?: "Unable to load Daily Pidgin Wordle.")
                Button(onClick = onReload) { Text("Retry") }
            }
        }
        return
    }

    val wordLen = daily.word.length.coerceAtLeast(5)

    Column(
        modifier = Modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 12.dp, vertical = 10.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        Text(
            text = "Daily Pidgin Wordle • ${daily.date}",
            style = MaterialTheme.typography.titleMedium,
            color = MaterialTheme.colorScheme.primary
        )

        // 6 x N Tile Grid
        Column(
            verticalArrangement = Arrangement.spacedBy(6.dp),
            modifier = Modifier.fillMaxWidth(0.84f)
        ) {
            for (row in 0 until 6) {
                val guess = state.guesses.getOrNull(row)
                val eval = state.evaluations.getOrNull(row)
                val isCurrentRow = row == state.guesses.size && !state.isWon && !state.isLost
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp)
                ) {
                    for (col in 0 until wordLen) {
                        val letter = when {
                            guess != null -> guess.getOrNull(col)?.toString().orEmpty()
                            isCurrentRow -> state.currentInput.getOrNull(col)?.toString().orEmpty()
                            else -> ""
                        }
                        val status = eval?.getOrNull(col) ?: LetterStatus.EMPTY
                        val bgColor = when (status) {
                            LetterStatus.CORRECT -> PalmGreen
                            LetterStatus.PRESENT -> SunGold
                            LetterStatus.ABSENT -> Color(0xFF64748B)
                            LetterStatus.EMPTY -> Color.Transparent
                        }
                        val borderColor = if (status == LetterStatus.EMPTY) {
                            MaterialTheme.colorScheme.outline
                        } else {
                            bgColor
                        }
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .aspectRatio(1f)
                                .clip(RoundedCornerShape(8.dp))
                                .background(bgColor)
                                .border(2.dp, borderColor, RoundedCornerShape(8.dp)),
                            contentAlignment = Alignment.Center
                        ) {
                            Text(
                                text = letter,
                                fontSize = 22.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = if (status == LetterStatus.EMPTY) MaterialTheme.colorScheme.onSurface else Color.White
                            )
                        }
                    }
                }
            }
        }

        state.message?.let { msg ->
            Text(
                text = msg,
                style = MaterialTheme.typography.titleMedium,
                color = if (state.isWon) PalmGreen else MaterialTheme.colorScheme.primary,
                textAlign = TextAlign.Center
            )
        }

        if (state.isWon || state.isLost) {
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
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = daily.word.uppercase(),
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.primary
                        )
                        daily.pronunciation?.takeIf { it.isNotBlank() }?.let {
                            Text("/$it/", fontStyle = FontStyle.Italic, style = MaterialTheme.typography.bodyMedium)
                        }
                        Text(daily.meaning, style = MaterialTheme.typography.bodyLarge)
                    }
                    SpeakButton(
                        textToSpeak = daily.word.lowercase(),
                        loadingText = loadingText,
                        playingText = playingText,
                        onSpeak = onSpeak
                    )
                }
            }
        }

        Spacer(Modifier.height(4.dp))

        // On-screen QWERTY keyboard
        val rows = listOf("QWERTYUIOP", "ASDFGHJKL", "ZXCVBNM")
        Column(
            modifier = Modifier.fillMaxWidth(),
            verticalArrangement = Arrangement.spacedBy(6.dp)
        ) {
            rows.forEachIndexed { idx, rowChars ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(4.dp, Alignment.CenterHorizontally)
                ) {
                    if (idx == 2) {
                        WordleActionKey("ENTER", onClick = onSubmit, modifier = Modifier.weight(1.5f))
                    }
                    rowChars.forEach { c ->
                        val st = state.keyStatuses[c]
                        val bg = when (st) {
                            LetterStatus.CORRECT -> PalmGreen
                            LetterStatus.PRESENT -> SunGold
                            LetterStatus.ABSENT -> Color(0xFF64748B)
                            else -> MaterialTheme.colorScheme.surfaceVariant
                        }
                        val fg = if (st != null) Color.White else MaterialTheme.colorScheme.onSurface
                        Surface(
                            color = bg,
                            shape = RoundedCornerShape(6.dp),
                            modifier = Modifier
                                .weight(1f)
                                .height(46.dp)
                                .clickable { onKey(c) }
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Text(c.toString(), color = fg, fontWeight = FontWeight.Bold, fontSize = 14.sp)
                            }
                        }
                    }
                    if (idx == 2) {
                        WordleActionKey("⌫", onClick = onBackspace, modifier = Modifier.weight(1.3f))
                    }
                }
            }
        }
    }
}

@Composable
private fun WordleActionKey(label: String, onClick: () -> Unit, modifier: Modifier = Modifier) {
    Surface(
        color = MaterialTheme.colorScheme.primaryContainer,
        shape = RoundedCornerShape(6.dp),
        modifier = modifier
            .height(46.dp)
            .clickable(onClick = onClick)
    ) {
        Box(contentAlignment = Alignment.Center) {
            Text(
                text = label,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
                fontWeight = FontWeight.Bold,
                fontSize = 12.sp
            )
        }
    }
}

@Composable
private fun QuizTab(
    state: QuizUiState,
    onStartQuiz: () -> Unit,
    onSelectOption: (Int) -> Unit,
    onNextQuestion: () -> Unit
) {
    LaunchedEffect(Unit) {
        if (state.questions.isEmpty() && !state.isLoading && state.error == null) {
            onStartQuiz()
        }
    }

    when {
        state.isLoading -> {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                CircularProgressIndicator()
            }
        }
        state.error != null -> {
            Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp)
                ) {
                    Text(state.error, color = MaterialTheme.colorScheme.error)
                    Button(onClick = onStartQuiz) { Text("Try Again") }
                }
            }
        }
        state.isFinished -> {
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(24.dp),
                contentAlignment = Alignment.Center
            ) {
                ElevatedCard(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(20.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(24.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(12.dp)
                    ) {
                        Text("🤙 Pau Quiz!", style = MaterialTheme.typography.headlineLarge)
                        Text(
                            text = "${state.score} Points",
                            style = MaterialTheme.typography.headlineMedium,
                            color = MaterialTheme.colorScheme.primary
                        )
                        Text(
                            text = "You got ${state.correctCount} out of ${state.questions.size} right!",
                            style = MaterialTheme.typography.bodyLarge
                        )
                        Button(
                            onClick = onStartQuiz,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text("Play Again")
                        }
                    }
                }
            }
        }
        state.questions.isNotEmpty() -> {
            val q = state.questions[state.currentIndex]
            val progress = (state.currentIndex + 1).toFloat() / state.questions.size.toFloat()
            val maxPoints = q.options.maxOfOrNull { it.points } ?: 10

            Column(
                modifier = Modifier
                    .fillMaxSize()
                    .verticalScroll(rememberScrollState())
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp)
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween
                ) {
                    Text(
                        text = "Question ${state.currentIndex + 1} / ${state.questions.size}",
                        style = MaterialTheme.typography.labelMedium
                    )
                    Text(
                        text = "Score: ${state.score}",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.primary
                    )
                }
                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(8.dp)
                        .clip(RoundedCornerShape(4.dp))
                )

                ElevatedCard(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(18.dp)
                ) {
                    Column(
                        modifier = Modifier.padding(20.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp)
                    ) {
                        Text(text = q.image, fontSize = 36.sp)
                        Text(text = q.question, style = MaterialTheme.typography.headlineMedium)
                        if (q.description.isNotBlank()) {
                            Text(
                                text = q.description,
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant
                            )
                        }
                    }
                }

                q.options.forEachIndexed { idx, opt ->
                    val isSelected = state.selectedOptionIndex == idx
                    val answered = state.selectedOptionIndex != null
                    val isBest = opt.points >= maxPoints && opt.points > 0
                    val cardColor = when {
                        !answered -> MaterialTheme.colorScheme.surface
                        isBest -> PalmGreen.copy(alpha = 0.22f)
                        isSelected -> MaterialTheme.colorScheme.errorContainer
                        else -> MaterialTheme.colorScheme.surface
                    }
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clickable(enabled = !answered) { onSelectOption(idx) },
                        shape = RoundedCornerShape(14.dp),
                        border = BorderStroke(
                            width = if (answered && (isBest || isSelected)) 2.dp else 1.dp,
                            color = when {
                                answered && isBest -> PalmGreen
                                answered && isSelected -> MaterialTheme.colorScheme.error
                                else -> MaterialTheme.colorScheme.outlineVariant
                            }
                        ),
                        colors = CardDefaults.cardColors(containerColor = cardColor)
                    ) {
                        Column(modifier = Modifier.padding(16.dp)) {
                            Text(
                                text = opt.text,
                                style = MaterialTheme.typography.titleMedium,
                                fontWeight = if (isSelected || (answered && isBest)) FontWeight.Bold else FontWeight.Medium
                            )
                            if (answered && (isSelected || isBest) && opt.feedback.isNotBlank()) {
                                Spacer(Modifier.height(4.dp))
                                Text(
                                    text = opt.feedback,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant
                                )
                            }
                        }
                    }
                }

                if (state.selectedOptionIndex != null) {
                    Button(
                        onClick = onNextQuestion,
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp),
                        shape = RoundedCornerShape(14.dp)
                    ) {
                        Text(
                            if (state.currentIndex + 1 >= state.questions.size) "Finish Quiz" else "Next Question →"
                        )
                    }
                }
            }
        }
    }
}
