package com.chokepidgin.app.data.local

import android.content.Context
import android.content.SharedPreferences
import com.chokepidgin.app.BuildConfig
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

class AppPreferences(context: Context) {

    private val prefs: SharedPreferences =
        context.getSharedPreferences("chokepidgin_prefs", Context.MODE_PRIVATE)

    private val _favoriteIds = MutableStateFlow(loadFavorites())
    val favoriteIds: StateFlow<Set<String>> = _favoriteIds.asStateFlow()

    private val _apiBaseUrl = MutableStateFlow(loadApiBaseUrl())
    val apiBaseUrl: StateFlow<String> = _apiBaseUrl.asStateFlow()

    private val _bestQuizScore = MutableStateFlow(prefs.getInt(KEY_BEST_QUIZ_SCORE, 0))
    val bestQuizScore: StateFlow<Int> = _bestQuizScore.asStateFlow()

    private val _wordleWins = MutableStateFlow(prefs.getInt(KEY_WORDLE_WINS, 0))
    val wordleWins: StateFlow<Int> = _wordleWins.asStateFlow()

    private fun loadFavorites(): Set<String> =
        prefs.getStringSet(KEY_FAVORITES, emptySet())?.toSet() ?: emptySet()

    private fun loadApiBaseUrl(): String =
        prefs.getString(KEY_API_BASE_URL, BuildConfig.DEFAULT_API_BASE_URL)
            ?: BuildConfig.DEFAULT_API_BASE_URL

    fun toggleFavorite(entryId: String): Boolean {
        val current = _favoriteIds.value.toMutableSet()
        val added = if (current.contains(entryId)) {
            current.remove(entryId)
            false
        } else {
            current.add(entryId)
            true
        }
        prefs.edit().putStringSet(KEY_FAVORITES, current).apply()
        _favoriteIds.value = current.toSet()
        return added
    }

    fun setApiBaseUrl(url: String) {
        prefs.edit().putString(KEY_API_BASE_URL, url).apply()
        _apiBaseUrl.value = url
    }

    fun recordQuizScore(score: Int) {
        if (score > _bestQuizScore.value) {
            prefs.edit().putInt(KEY_BEST_QUIZ_SCORE, score).apply()
            _bestQuizScore.value = score
        }
    }

    fun recordWordleWin(date: String) {
        val lastDate = prefs.getString(KEY_LAST_WORDLE_WIN_DATE, "")
        if (lastDate != date) {
            val nextWins = _wordleWins.value + 1
            prefs.edit()
                .putInt(KEY_WORDLE_WINS, nextWins)
                .putString(KEY_LAST_WORDLE_WIN_DATE, date)
                .apply()
            _wordleWins.value = nextWins
        }
    }

    fun saveCachedDictionary(json: String) {
        prefs.edit().putString(KEY_CACHED_DICTIONARY, json).apply()
    }

    fun loadCachedDictionary(): String? = prefs.getString(KEY_CACHED_DICTIONARY, null)

    fun saveCachedPhrases(json: String) {
        prefs.edit().putString(KEY_CACHED_PHRASES, json).apply()
    }

    fun loadCachedPhrases(): String? = prefs.getString(KEY_CACHED_PHRASES, null)

    companion object {
        private const val KEY_FAVORITES = "favorite_word_ids"
        private const val KEY_API_BASE_URL = "api_base_url"
        private const val KEY_BEST_QUIZ_SCORE = "best_quiz_score"
        private const val KEY_WORDLE_WINS = "wordle_wins"
        private const val KEY_LAST_WORDLE_WIN_DATE = "last_wordle_win_date"
        private const val KEY_CACHED_DICTIONARY = "cached_dictionary_v1"
        private const val KEY_CACHED_PHRASES = "cached_phrases_v1"
    }
}
