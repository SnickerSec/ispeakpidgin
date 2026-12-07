package com.chokepidgin.app.viewmodel

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.chokepidgin.app.audio.PidginAudioPlayer
import com.chokepidgin.app.data.local.AppPreferences
import com.chokepidgin.app.data.model.DailyWordResponse
import com.chokepidgin.app.data.model.DictionaryEntry
import com.chokepidgin.app.data.model.LocalQuestionItem
import com.chokepidgin.app.data.model.PhraseItem
import com.chokepidgin.app.data.model.QuizQuestion
import com.chokepidgin.app.data.model.StoryItem
import com.chokepidgin.app.data.model.TalkStoryHistoryItem
import com.chokepidgin.app.data.model.TranslateResponse
import com.chokepidgin.app.data.model.WordleDailyResponse
import com.chokepidgin.app.data.repository.PidginRepository
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class LetterStatus { EMPTY, ABSENT, PRESENT, CORRECT }

object WordleEvaluator {
    fun evaluateGuess(guess: String, target: String): List<LetterStatus> {
        val g = guess.uppercase()
        val t = target.uppercase()
        val result = MutableList(t.length) { LetterStatus.ABSENT }
        val remaining = mutableMapOf<Char, Int>()

        for (i in t.indices) {
            if (i < g.length && g[i] == t[i]) {
                result[i] = LetterStatus.CORRECT
            } else {
                remaining[t[i]] = (remaining[t[i]] ?: 0) + 1
            }
        }
        for (i in g.indices) {
            if (i < t.length && result[i] != LetterStatus.CORRECT) {
                val count = remaining[g[i]] ?: 0
                if (count > 0) {
                    result[i] = LetterStatus.PRESENT
                    remaining[g[i]] = count - 1
                }
            }
        }
        return result
    }
}

data class DictionaryUiState(
    val entries: List<DictionaryEntry> = emptyList(),
    val filteredEntries: List<DictionaryEntry> = emptyList(),
    val categories: List<String> = emptyList(),
    val searchQuery: String = "",
    val selectedCategory: String? = null,
    val favoritesOnly: Boolean = false,
    val isLoading: Boolean = true,
    val error: String? = null
)

data class TranslatorUiState(
    val inputText: String = "",
    val direction: String = "eng-to-pidgin",
    val tone: String = "standard",
    val result: TranslateResponse? = null,
    val isLoading: Boolean = false,
    val error: String? = null
)

data class PhrasesUiState(
    val phrases: List<PhraseItem> = emptyList(),
    val categories: List<String> = emptyList(),
    val selectedCategory: String? = null,
    val searchQuery: String = "",
    val isLoading: Boolean = true,
    val error: String? = null
)

data class QuizUiState(
    val questions: List<QuizQuestion> = emptyList(),
    val currentIndex: Int = 0,
    val selectedOptionIndex: Int? = null,
    val score: Int = 0,
    val correctCount: Int = 0,
    val isFinished: Boolean = false,
    val isLoading: Boolean = false,
    val error: String? = null
)

data class WordleUiState(
    val daily: WordleDailyResponse? = null,
    val guesses: List<String> = emptyList(),
    val evaluations: List<List<LetterStatus>> = emptyList(),
    val currentInput: String = "",
    val keyStatuses: Map<Char, LetterStatus> = emptyMap(),
    val isWon: Boolean = false,
    val isLost: Boolean = false,
    val isLoading: Boolean = false,
    val message: String? = null
)

data class TalkStoryMessage(
    val id: String,
    val isUser: Boolean,
    val pidgin: String,
    val translation: String? = null,
    val hint: String? = null,
    val characterKey: String = "kimo",
    val voiceId: String? = null
)

data class TalkStoryUiState(
    val selectedCharacter: String = "kimo",
    val selectedScenario: String = "general",
    val inputText: String = "",
    val messages: List<TalkStoryMessage> = emptyList(),
    val isSending: Boolean = false,
    val error: String? = null
)

data class StoriesUiState(
    val stories: List<StoryItem> = emptyList(),
    val selectedDifficulty: String? = null,
    val searchQuery: String = "",
    val isLoading: Boolean = true,
    val error: String? = null
)

data class AskLocalUiState(
    val questions: List<LocalQuestionItem> = emptyList(),
    val selectedFilter: String = "all", // "all", "answered", "ai_suggested"
    val isLoading: Boolean = true,
    val isSubmitting: Boolean = false,
    val submitSuccess: String? = null,
    val error: String? = null
)

class MainViewModel(application: Application) : AndroidViewModel(application) {

    val preferences = AppPreferences(application)
    val repository = PidginRepository(preferences)
    val audioPlayer = PidginAudioPlayer(application, repository)

    private val _dailyWord = MutableStateFlow<DailyWordResponse?>(null)
    val dailyWord: StateFlow<DailyWordResponse?> = _dailyWord.asStateFlow()

    private val _dictionaryState = MutableStateFlow(DictionaryUiState())
    val dictionaryState: StateFlow<DictionaryUiState> = _dictionaryState.asStateFlow()

    private val _translatorState = MutableStateFlow(TranslatorUiState())
    val translatorState: StateFlow<TranslatorUiState> = _translatorState.asStateFlow()

    private val _phrasesState = MutableStateFlow(PhrasesUiState())
    val phrasesState: StateFlow<PhrasesUiState> = _phrasesState.asStateFlow()

    private val _quizState = MutableStateFlow(QuizUiState())
    val quizState: StateFlow<QuizUiState> = _quizState.asStateFlow()

    private val _wordleState = MutableStateFlow(WordleUiState())
    val wordleState: StateFlow<WordleUiState> = _wordleState.asStateFlow()

    private val _talkStoryState = MutableStateFlow(TalkStoryUiState())
    val talkStoryState: StateFlow<TalkStoryUiState> = _talkStoryState.asStateFlow()

    private val _storiesState = MutableStateFlow(StoriesUiState())
    val storiesState: StateFlow<StoriesUiState> = _storiesState.asStateFlow()

    private val _askLocalState = MutableStateFlow(AskLocalUiState())
    val askLocalState: StateFlow<AskLocalUiState> = _askLocalState.asStateFlow()

    val favoriteIds: StateFlow<Set<String>> = preferences.favoriteIds
    val apiBaseUrl: StateFlow<String> = preferences.apiBaseUrl
    val bestQuizScore: StateFlow<Int> = preferences.bestQuizScore
    val wordleWins: StateFlow<Int> = preferences.wordleWins

    init {
        loadInitialData()
    }

    fun loadInitialData(forceRefresh: Boolean = false) {
        loadDailyWord()
        loadDictionary(forceRefresh)
        loadPhrases(forceRefresh)
        loadDailyWordle()
        loadStories()
        loadQuestions()
    }

    fun updateApiBaseUrl(newUrl: String) {
        repository.updateBaseUrl(newUrl)
        loadInitialData(forceRefresh = true)
    }

    fun toggleFavorite(entryId: String) {
        preferences.toggleFavorite(entryId)
        recomputeFilteredDictionary()
    }

    fun speak(text: String, voiceId: String? = null) {
        audioPlayer.speak(text, voiceId)
    }

    fun clearAudioCache(): Int = audioPlayer.clearCache()

    // --- Home / Daily Word ---
    private fun loadDailyWord() {
        viewModelScope.launch {
            repository.getDailyWord().onSuccess { _dailyWord.value = it }
        }
    }

    // --- Dictionary ---
    fun loadDictionary(forceRefresh: Boolean = false) {
        viewModelScope.launch {
            _dictionaryState.update { it.copy(isLoading = true, error = null) }
            repository.getAllDictionary(forceRefresh).fold(
                onSuccess = { entries ->
                    val categories = entries
                        .mapNotNull { it.category.takeIf(String::isNotBlank) }
                        .distinct()
                        .sorted()
                    _dictionaryState.update { state ->
                        val filtered = repository.filterDictionaryLocally(
                            entries = entries,
                            query = state.searchQuery,
                            selectedCategory = state.selectedCategory,
                            favoritesOnly = state.favoritesOnly,
                            favoriteIds = favoriteIds.value
                        )
                        state.copy(
                            entries = entries,
                            filteredEntries = filtered,
                            categories = categories,
                            isLoading = false,
                            error = null
                        )
                    }
                },
                onFailure = { err ->
                    _dictionaryState.update {
                        it.copy(
                            isLoading = false,
                            error = err.localizedMessage ?: "Failed to load dictionary"
                        )
                    }
                }
            )
        }
    }

    fun onDictionarySearchChange(query: String) {
        _dictionaryState.update { it.copy(searchQuery = query) }
        recomputeFilteredDictionary()
    }

    fun onDictionaryCategorySelect(category: String?) {
        _dictionaryState.update { it.copy(selectedCategory = category, favoritesOnly = false) }
        recomputeFilteredDictionary()
    }

    fun onDictionaryFavoritesOnlyToggle(enabled: Boolean) {
        _dictionaryState.update {
            it.copy(favoritesOnly = enabled, selectedCategory = if (enabled) null else it.selectedCategory)
        }
        recomputeFilteredDictionary()
    }

    private fun recomputeFilteredDictionary() {
        _dictionaryState.update { state ->
            state.copy(
                filteredEntries = repository.filterDictionaryLocally(
                    entries = state.entries,
                    query = state.searchQuery,
                    selectedCategory = state.selectedCategory,
                    favoritesOnly = state.favoritesOnly,
                    favoriteIds = favoriteIds.value
                )
            )
        }
    }

    // --- Translator ---
    fun onTranslatorInputChange(text: String) {
        _translatorState.update { it.copy(inputText = text, error = null) }
    }

    fun swapTranslatorDirection() {
        _translatorState.update { state ->
            val nextDir = if (state.direction == "eng-to-pidgin") "pidgin-to-eng" else "eng-to-pidgin"
            val nextInput = state.result?.translation ?: state.inputText
            state.copy(direction = nextDir, inputText = nextInput, result = null, error = null)
        }
    }

    fun onTranslatorToneChange(tone: String) {
        _translatorState.update { it.copy(tone = tone) }
    }

    fun runTranslation() {
        val state = _translatorState.value
        val text = state.inputText.trim()
        if (text.isEmpty()) return

        viewModelScope.launch {
            _translatorState.update { it.copy(isLoading = true, error = null) }
            repository.translate(text, state.direction, state.tone).fold(
                onSuccess = { resp ->
                    _translatorState.update { it.copy(result = resp, isLoading = false, error = null) }
                },
                onFailure = { err ->
                    _translatorState.update {
                        it.copy(
                            isLoading = false,
                            error = "Could not translate right now. Check your connection and try again. (${err.localizedMessage ?: "error"})"
                        )
                    }
                }
            )
        }
    }

    // --- Phrases ---
    fun loadPhrases(forceRefresh: Boolean = false) {
        viewModelScope.launch {
            _phrasesState.update { it.copy(isLoading = true, error = null) }
            repository.getPhrases(forceRefresh).fold(
                onSuccess = { list ->
                    val cats = list.mapNotNull { it.category.takeIf(String::isNotBlank) }.distinct().sorted()
                    _phrasesState.update {
                        it.copy(phrases = list, categories = cats, isLoading = false, error = null)
                    }
                },
                onFailure = { err ->
                    _phrasesState.update {
                        it.copy(isLoading = false, error = err.localizedMessage ?: "Failed to load phrases")
                    }
                }
            )
        }
    }

    fun onPhrasesSearchChange(query: String) {
        _phrasesState.update { it.copy(searchQuery = query) }
    }

    fun onPhrasesCategorySelect(category: String?) {
        _phrasesState.update { it.copy(selectedCategory = category) }
    }

    // --- Quiz ---
    fun startNewQuiz() {
        viewModelScope.launch {
            _quizState.value = QuizUiState(isLoading = true)
            repository.getQuizQuestions(count = 10).fold(
                onSuccess = { questions ->
                    _quizState.value = QuizUiState(questions = questions, isLoading = false)
                },
                onFailure = { err ->
                    _quizState.value = QuizUiState(
                        isLoading = false,
                        error = err.localizedMessage ?: "Unable to load quiz questions"
                    )
                }
            )
        }
    }

    fun selectQuizOption(index: Int) {
        val state = _quizState.value
        if (state.selectedOptionIndex != null) return
        val question = state.questions.getOrNull(state.currentIndex) ?: return
        val option = question.options.getOrNull(index) ?: return
        val maxPoints = question.options.maxOfOrNull { it.points } ?: 10
        val isCorrect = option.points >= maxPoints && option.points > 0
        val nextScore = state.score + option.points
        _quizState.update {
            it.copy(
                selectedOptionIndex = index,
                score = nextScore,
                correctCount = it.correctCount + if (isCorrect) 1 else 0
            )
        }
    }

    fun nextQuizQuestion() {
        val state = _quizState.value
        val nextIdx = state.currentIndex + 1
        if (nextIdx >= state.questions.size) {
            preferences.recordQuizScore(state.score)
            _quizState.update { it.copy(isFinished = true) }
        } else {
            _quizState.update { it.copy(currentIndex = nextIdx, selectedOptionIndex = null) }
        }
    }

    // --- Daily Wordle ---
    fun loadDailyWordle() {
        viewModelScope.launch {
            _wordleState.update { it.copy(isLoading = true, message = null) }
            repository.getDailyWordle().fold(
                onSuccess = { daily ->
                    _wordleState.value = WordleUiState(daily = daily, isLoading = false)
                },
                onFailure = { err ->
                    _wordleState.update {
                        it.copy(isLoading = false, message = err.localizedMessage ?: "Could not load Daily Wordle")
                    }
                }
            )
        }
    }

    fun onWordleKey(char: Char) {
        val state = _wordleState.value
        val targetLen = state.daily?.word?.length ?: 5
        if (state.isWon || state.isLost || state.currentInput.length >= targetLen) return
        _wordleState.update {
            it.copy(currentInput = it.currentInput + char.uppercaseChar(), message = null)
        }
    }

    fun onWordleBackspace() {
        val state = _wordleState.value
        if (state.isWon || state.isLost || state.currentInput.isEmpty()) return
        _wordleState.update { it.copy(currentInput = it.currentInput.dropLast(1), message = null) }
    }

    fun onWordleSubmit() {
        val state = _wordleState.value
        val daily = state.daily ?: return
        val target = daily.word.uppercase()
        if (state.isWon || state.isLost) return
        if (state.currentInput.length != target.length) {
            _wordleState.update { it.copy(message = "Need ${target.length} letters, brah!") }
            return
        }

        val guess = state.currentInput.uppercase()
        val eval = WordleEvaluator.evaluateGuess(guess, target)
        val newGuesses = state.guesses + guess
        val newEvals = state.evaluations + listOf(eval)
        val newKeys = state.keyStatuses.toMutableMap()
        guess.forEachIndexed { idx, c ->
            val incoming = eval[idx]
            val existing = newKeys[c]
            if (existing == null || incoming.ordinal > existing.ordinal) {
                newKeys[c] = incoming
            }
        }
        val won = guess == target
        val lost = !won && newGuesses.size >= 6
        if (won) {
            preferences.recordWordleWin(daily.date)
        }
        _wordleState.update {
            it.copy(
                guesses = newGuesses,
                evaluations = newEvals,
                currentInput = "",
                keyStatuses = newKeys,
                isWon = won,
                isLost = lost,
                message = when {
                    won -> "Chee-hoo! You wen crack um!"
                    lost -> "Good try! Da word was $target."
                    else -> null
                }
            )
        }
    }

    // --- v2: Talk Story AI Tutor ---
    fun onTalkStoryInputChange(text: String) {
        _talkStoryState.update { it.copy(inputText = text, error = null) }
    }

    fun onTalkStoryCharacterSelect(character: String) {
        _talkStoryState.update {
            if (it.selectedCharacter == character) it
            else it.copy(selectedCharacter = character, messages = emptyList(), error = null)
        }
    }

    fun onTalkStoryScenarioSelect(scenario: String) {
        _talkStoryState.update {
            if (it.selectedScenario == scenario) it
            else it.copy(selectedScenario = scenario, messages = emptyList(), error = null)
        }
    }

    fun clearTalkStoryChat() {
        _talkStoryState.update { it.copy(messages = emptyList(), error = null) }
    }

    fun sendTalkStoryMessage(overrideMessage: String? = null) {
        val state = _talkStoryState.value
        val text = (overrideMessage ?: state.inputText).trim()
        if (text.isEmpty() || state.isSending) return

        val history = state.messages.map { msg ->
            TalkStoryHistoryItem(
                role = if (msg.isUser) "user" else "model",
                content = msg.pidgin
            )
        }
        val userMsg = TalkStoryMessage(
            id = "u_${System.currentTimeMillis()}",
            isUser = true,
            pidgin = text,
            characterKey = state.selectedCharacter
        )
        _talkStoryState.update {
            it.copy(
                inputText = if (overrideMessage == null) "" else it.inputText,
                messages = it.messages + userMsg,
                isSending = true,
                error = null
            )
        }

        viewModelScope.launch {
            repository.talkStory(
                message = text,
                history = history,
                character = state.selectedCharacter,
                scenario = state.selectedScenario
            ).fold(
                onSuccess = { resp ->
                    val botMsg = TalkStoryMessage(
                        id = "b_${System.currentTimeMillis()}",
                        isUser = false,
                        pidgin = resp.pidgin,
                        translation = resp.translation.takeIf { it.isNotBlank() },
                        hint = resp.hint?.takeIf { it.isNotBlank() },
                        characterKey = resp.character,
                        voiceId = resp.voiceId
                    )
                    _talkStoryState.update {
                        it.copy(messages = it.messages + botMsg, isSending = false, error = null)
                    }
                },
                onFailure = { err ->
                    _talkStoryState.update {
                        it.copy(
                            isSending = false,
                            error = "Talk Story unavailable right now. (${err.localizedMessage ?: "error"})"
                        )
                    }
                }
            )
        }
    }

    // --- v2: Stories ---
    fun loadStories() {
        viewModelScope.launch {
            _storiesState.update { it.copy(isLoading = true, error = null) }
            repository.getStories().fold(
                onSuccess = { list ->
                    _storiesState.update { it.copy(stories = list, isLoading = false, error = null) }
                },
                onFailure = { err ->
                    _storiesState.update {
                        it.copy(isLoading = false, error = err.localizedMessage ?: "Failed to load stories")
                    }
                }
            )
        }
    }

    fun onStoriesDifficultySelect(difficulty: String?) {
        _storiesState.update { it.copy(selectedDifficulty = difficulty) }
    }

    fun onStoriesSearchChange(query: String) {
        _storiesState.update { it.copy(searchQuery = query) }
    }

    // --- v2: Ask a Local ---
    fun loadQuestions() {
        viewModelScope.launch {
            _askLocalState.update { it.copy(isLoading = true, error = null) }
            repository.getQuestions().fold(
                onSuccess = { list ->
                    _askLocalState.update { it.copy(questions = list, isLoading = false, error = null) }
                },
                onFailure = { err ->
                    _askLocalState.update {
                        it.copy(isLoading = false, error = err.localizedMessage ?: "Failed to load questions")
                    }
                }
            )
        }
    }

    fun onAskLocalFilterSelect(filter: String) {
        _askLocalState.update { it.copy(selectedFilter = filter) }
    }

    fun clearAskLocalBanner() {
        _askLocalState.update { it.copy(submitSuccess = null, error = null) }
    }

    fun submitLocalQuestion(userName: String, questionText: String, onSuccess: () -> Unit) {
        val cleaned = questionText.trim()
        if (cleaned.length < 10) {
            _askLocalState.update { it.copy(error = "Please write at least 10 characters for your question.") }
            return
        }
        viewModelScope.launch {
            _askLocalState.update { it.copy(isSubmitting = true, error = null, submitSuccess = null) }
            repository.submitQuestion(userName, cleaned).fold(
                onSuccess = { resp ->
                    val newItem = resp.question?.let { q ->
                        val responses = listOfNotNull(resp.aiResponse)
                        q.copy(
                            status = if (responses.isNotEmpty()) "ai_suggested" else q.status,
                            responses = responses
                        )
                    }
                    _askLocalState.update { state ->
                        val updated = if (newItem != null) listOf(newItem) + state.questions else state.questions
                        state.copy(
                            questions = updated,
                            isSubmitting = false,
                            submitSuccess = resp.message.ifBlank { "Question submitted! Kimo replied below." },
                            error = null
                        )
                    }
                    onSuccess()
                },
                onFailure = { err ->
                    _askLocalState.update {
                        it.copy(
                            isSubmitting = false,
                            error = "Could not submit question right now. (${err.localizedMessage ?: "error"})"
                        )
                    }
                }
            )
        }
    }

    override fun onCleared() {
        super.onCleared()
        audioPlayer.shutdown()
    }
}
