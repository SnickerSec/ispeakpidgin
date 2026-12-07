package com.chokepidgin.app.data.model

import kotlinx.serialization.SerialName
import kotlinx.serialization.Serializable

@Serializable
data class DictionaryEntry(
    val id: String = "",
    val pidgin: String = "",
    val english: List<String> = emptyList(),
    val category: String = "general",
    val pronunciation: String? = null,
    val examples: List<String> = emptyList(),
    val usage: String? = null,
    val origin: String? = null,
    val difficulty: String? = null,
    val frequency: String? = null,
    val tags: List<String> = emptyList(),
    @SerialName("is_semantic") val isSemantic: Boolean = false
) {
    val primaryEnglish: String
        get() = english.firstOrNull().orEmpty()

    val allEnglishFormatted: String
        get() = english.joinToString(", ")
}

@Serializable
data class DictionaryStats(
    val totalEntries: Int = 0,
    val byCategory: Map<String, Int> = emptyMap(),
    val lastUpdated: String? = null
)

@Serializable
data class DictionaryAllResponse(
    val entries: List<DictionaryEntry> = emptyList(),
    val stats: DictionaryStats? = null
)

@Serializable
data class DailyWordResponse(
    val word: DictionaryEntry,
    val date: String = "",
    val dayOfYear: Int = 0
)

@Serializable
data class DictionarySearchResponse(
    val query: String = "",
    val results: List<DictionaryEntry> = emptyList(),
    val count: Int = 0,
    val method: String = "keyword"
)

@Serializable
data class CategoryItem(
    val name: String,
    val count: Int = 0
)

@Serializable
data class CategoriesResponse(
    val categories: List<CategoryItem> = emptyList()
)

@Serializable
data class PhraseItem(
    val id: Int = 0,
    val pidgin: String = "",
    val english: String = "",
    val category: String = "expressions",
    val context: String? = null,
    val pronunciation: String? = null,
    val difficulty: String? = null,
    val tags: List<String> = emptyList()
)

@Serializable
data class PhrasesResponse(
    val phrases: List<PhraseItem> = emptyList()
)

@Serializable
data class TranslateContextItem(
    val pidgin: String,
    val english: List<String>,
    val usage: String? = null
)

@Serializable
data class TranslateRequest(
    val text: String,
    val direction: String, // "eng-to-pidgin" or "pidgin-to-eng"
    val tone: String = "standard", // "light", "standard", "heavy"
    val context: List<TranslateContextItem> = emptyList()
)

@Serializable
data class TranslateResponse(
    val translation: String = "",
    val explanation: String? = null,
    val confidence: Double? = null
)

@Serializable
data class TtsRequest(
    val text: String,
    val originalText: String? = null,
    val voiceId: String? = null
)

@Serializable
data class QuizOption(
    val text: String = "",
    val points: Int = 0,
    val feedback: String = ""
)

@Serializable
data class QuizQuestion(
    val id: String = "",
    val question: String = "",
    val description: String = "",
    val image: String = "🤙",
    val options: List<QuizOption> = emptyList(),
    val category: String? = null,
    val difficulty: String? = null
)

@Serializable
data class QuizQuestionsResponse(
    val questions: List<QuizQuestion> = emptyList(),
    val count: Int = 0
)

@Serializable
data class WordleDailyResponse(
    val word: String = "",
    val meaning: String = "",
    val pronunciation: String? = null,
    val difficulty: String? = null,
    val date: String = ""
)

@Serializable
data class WordleValidateResponse(
    val valid: Boolean = false,
    val word: String? = null,
    val reason: String? = null
)

// --- v2: Talk Story AI Tutor ---

@Serializable
data class TalkStoryHistoryItem(
    val role: String, // "user" or "model"
    val content: String
)

@Serializable
data class TalkStoryRequest(
    val message: String,
    val history: List<TalkStoryHistoryItem> = emptyList(),
    val character: String = "kimo",
    val scenario: String = "general"
)

@Serializable
data class TalkStoryResponse(
    val pidgin: String = "",
    val translation: String = "",
    val hint: String? = null,
    val character: String = "kimo",
    val scenario: String = "general",
    val voiceId: String? = null
)

// --- v2: Stories ---

@Serializable
data class StoryVocabItem(
    val pidgin: String = "",
    val english: String = "",
    val pronunciation: String? = null
)

@Serializable
data class StoryItem(
    val id: String = "",
    val title: String = "",
    @SerialName("pidgin_text") val pidginText: String = "",
    @SerialName("english_translation") val englishTranslation: String = "",
    @SerialName("cultural_notes") val culturalNotes: String? = null,
    val vocabulary: List<StoryVocabItem> = emptyList(),
    val tags: List<String> = emptyList(),
    val difficulty: String = "beginner"
)

@Serializable
data class StoriesResponse(
    val stories: List<StoryItem> = emptyList(),
    val count: Int = 0
)

// --- v2: Ask a Local (Questions) ---

@Serializable
data class LocalAnswerItem(
    val id: Int = 0,
    @SerialName("question_id") val questionId: Int = 0,
    @SerialName("responder_name") val responderName: String = "Local Expert",
    @SerialName("response_text") val responseText: String = "",
    @SerialName("helpful_count") val helpfulCount: Int = 0,
    @SerialName("created_at") val createdAt: String? = null
)

@Serializable
data class LocalQuestionItem(
    val id: Int = 0,
    @SerialName("user_name") val userName: String = "Anonymous",
    @SerialName("question_text") val questionText: String = "",
    val status: String = "pending",
    @SerialName("created_at") val createdAt: String? = null,
    val responses: List<LocalAnswerItem> = emptyList()
)

@Serializable
data class QuestionsResponse(
    val questions: List<LocalQuestionItem> = emptyList()
)

@Serializable
data class SubmitQuestionRequest(
    @SerialName("user_name") val userName: String? = null,
    @SerialName("question_text") val questionText: String
)

@Serializable
data class SubmitQuestionResponse(
    val message: String = "",
    val question: LocalQuestionItem? = null,
    @SerialName("ai_response") val aiResponse: LocalAnswerItem? = null
)

