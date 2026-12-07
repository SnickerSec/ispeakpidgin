package com.chokepidgin.app.data.repository

import com.chokepidgin.app.data.api.ApiClientFactory
import com.chokepidgin.app.data.api.ChokePidginApi
import com.chokepidgin.app.data.local.AppPreferences
import com.chokepidgin.app.data.model.DailyWordResponse
import com.chokepidgin.app.data.model.DictionaryEntry
import com.chokepidgin.app.data.model.LocalQuestionItem
import com.chokepidgin.app.data.model.PhraseItem
import com.chokepidgin.app.data.model.QuizQuestion
import com.chokepidgin.app.data.model.StoryItem
import com.chokepidgin.app.data.model.SubmitQuestionRequest
import com.chokepidgin.app.data.model.SubmitQuestionResponse
import com.chokepidgin.app.data.model.TalkStoryHistoryItem
import com.chokepidgin.app.data.model.TalkStoryRequest
import com.chokepidgin.app.data.model.TalkStoryResponse
import com.chokepidgin.app.data.model.TranslateContextItem
import com.chokepidgin.app.data.model.TranslateRequest
import com.chokepidgin.app.data.model.TranslateResponse
import com.chokepidgin.app.data.model.WordleDailyResponse
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import kotlinx.serialization.builtins.ListSerializer
import java.text.Normalizer

class PidginRepository(
    private val preferences: AppPreferences
) {
    @Volatile
    private var api: ChokePidginApi = ApiClientFactory.create(preferences.apiBaseUrl.value)

    @Volatile
    private var cachedEntries: List<DictionaryEntry> = emptyList()

    fun currentApi(): ChokePidginApi = api

    fun updateBaseUrl(newUrl: String) {
        val normalized = ApiClientFactory.normalizeBaseUrl(newUrl)
        preferences.setApiBaseUrl(normalized)
        api = ApiClientFactory.create(normalized)
    }

    suspend fun getAllDictionary(forceRefresh: Boolean = false): Result<List<DictionaryEntry>> =
        withContext(Dispatchers.IO) {
            if (!forceRefresh && cachedEntries.isNotEmpty()) {
                return@withContext Result.success(cachedEntries)
            }
            try {
                val response = api.getAllDictionary()
                cachedEntries = response.entries
                runCatching {
                    val encoded = ApiClientFactory.json.encodeToString(
                        ListSerializer(DictionaryEntry.serializer()),
                        response.entries
                    )
                    preferences.saveCachedDictionary(encoded)
                }
                Result.success(response.entries)
            } catch (e: Exception) {
                val fallback = loadCachedDictionaryEntries()
                if (fallback.isNotEmpty()) {
                    cachedEntries = fallback
                    Result.success(fallback)
                } else {
                    Result.failure(e)
                }
            }
        }

    private fun loadCachedDictionaryEntries(): List<DictionaryEntry> {
        val raw = preferences.loadCachedDictionary() ?: return emptyList()
        return runCatching {
            ApiClientFactory.json.decodeFromString(
                ListSerializer(DictionaryEntry.serializer()),
                raw
            )
        }.getOrDefault(emptyList())
    }

    suspend fun getDailyWord(): Result<DailyWordResponse> = withContext(Dispatchers.IO) {
        runCatching { api.getDailyWord() }
    }

    suspend fun searchRemote(query: String): Result<List<DictionaryEntry>> =
        withContext(Dispatchers.IO) {
            runCatching { api.searchDictionary(query = query).results }
        }

    fun filterDictionaryLocally(
        entries: List<DictionaryEntry>,
        query: String,
        selectedCategory: String?,
        favoritesOnly: Boolean,
        favoriteIds: Set<String>
    ): List<DictionaryEntry> {
        val normalizedQuery = normalizeText(query)
        return entries.filter { entry ->
            val matchesFav = !favoritesOnly || favoriteIds.contains(entry.id)
            val matchesCategory = selectedCategory == null ||
                entry.category.equals(selectedCategory, ignoreCase = true)
            val matchesQuery = normalizedQuery.isEmpty() ||
                normalizeText(entry.pidgin).contains(normalizedQuery) ||
                entry.english.any { normalizeText(it).contains(normalizedQuery) } ||
                normalizeText(entry.pronunciation.orEmpty()).contains(normalizedQuery) ||
                entry.tags.any { normalizeText(it).contains(normalizedQuery) }
            matchesFav && matchesCategory && matchesQuery
        }.sortedWith(
            compareByDescending<DictionaryEntry> {
                normalizedQuery.isNotEmpty() && normalizeText(it.pidgin) == normalizedQuery
            }.thenByDescending {
                normalizedQuery.isNotEmpty() && normalizeText(it.pidgin).startsWith(normalizedQuery)
            }.thenBy { normalizeText(it.pidgin) }
        )
    }

    suspend fun getPhrases(forceRefresh: Boolean = false): Result<List<PhraseItem>> =
        withContext(Dispatchers.IO) {
            try {
                val response = api.getPhrases(limit = 1000)
                runCatching {
                    val encoded = ApiClientFactory.json.encodeToString(
                        ListSerializer(PhraseItem.serializer()),
                        response.phrases
                    )
                    preferences.saveCachedPhrases(encoded)
                }
                Result.success(response.phrases)
            } catch (e: Exception) {
                val raw = preferences.loadCachedPhrases()
                val cached = raw?.let {
                    runCatching {
                        ApiClientFactory.json.decodeFromString(
                            ListSerializer(PhraseItem.serializer()),
                            it
                        )
                    }.getOrDefault(emptyList())
                }.orEmpty()
                if (cached.isNotEmpty()) Result.success(cached) else Result.failure(e)
            }
        }

    suspend fun translate(
        text: String,
        direction: String,
        tone: String
    ): Result<TranslateResponse> = withContext(Dispatchers.IO) {
        runCatching {
            val contextItems = extractVocabularyContext(text)
            api.translate(
                TranslateRequest(
                    text = text.trim(),
                    direction = direction,
                    tone = tone,
                    context = contextItems
                )
            )
        }
    }

    private fun extractVocabularyContext(text: String): List<TranslateContextItem> {
        if (cachedEntries.isEmpty()) return emptyList()
        val lower = normalizeText(text)
        return cachedEntries
            .filter { entry ->
                val p = normalizeText(entry.pidgin)
                (p.length >= 3 && lower.contains(p)) ||
                    entry.english.any { eng ->
                        val e = normalizeText(eng)
                        e.length >= 3 && lower.contains(e)
                    }
            }
            .take(8)
            .map {
                TranslateContextItem(
                    pidgin = it.pidgin,
                    english = it.english,
                    usage = it.usage
                )
            }
    }

    suspend fun getQuizQuestions(count: Int = 10): Result<List<QuizQuestion>> =
        withContext(Dispatchers.IO) {
            runCatching { api.getQuizQuestions(count = count).questions }
        }

    suspend fun getDailyWordle(): Result<WordleDailyResponse> = withContext(Dispatchers.IO) {
        runCatching { api.getDailyWordle() }
    }

    suspend fun validateWordleGuess(word: String): Boolean = withContext(Dispatchers.IO) {
        runCatching { api.validateWordleGuess(word.lowercase()).valid }.getOrDefault(true)
    }

    suspend fun talkStory(
        message: String,
        history: List<TalkStoryHistoryItem>,
        character: String,
        scenario: String
    ): Result<TalkStoryResponse> = withContext(Dispatchers.IO) {
        runCatching {
            api.talkStory(
                TalkStoryRequest(
                    message = message.trim(),
                    history = history.takeLast(12),
                    character = character,
                    scenario = scenario
                )
            )
        }
    }

    suspend fun getStories(): Result<List<StoryItem>> = withContext(Dispatchers.IO) {
        runCatching { api.getStories().stories }
    }

    suspend fun getQuestions(): Result<List<LocalQuestionItem>> = withContext(Dispatchers.IO) {
        runCatching { api.getQuestions(limit = 30).questions }
    }

    suspend fun submitQuestion(
        userName: String?,
        questionText: String
    ): Result<SubmitQuestionResponse> = withContext(Dispatchers.IO) {
        runCatching {
            api.submitQuestion(
                SubmitQuestionRequest(
                    userName = userName?.trim()?.takeIf { it.isNotEmpty() },
                    questionText = questionText.trim()
                )
            )
        }
    }

    companion object {
        fun normalizeText(input: String): String {
            val decomposed = Normalizer.normalize(input.lowercase(), Normalizer.Form.NFD)
            return decomposed
                .replace(Regex("[\\u0300-\\u036f]"), "")
                .replace("ʻ", "")
                .replace("'", "")
                .trim()
        }
    }
}
