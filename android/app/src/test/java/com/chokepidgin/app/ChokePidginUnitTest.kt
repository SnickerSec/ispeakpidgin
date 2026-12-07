package com.chokepidgin.app

import com.chokepidgin.app.data.api.ApiClientFactory
import com.chokepidgin.app.data.model.DailyWordResponse
import com.chokepidgin.app.data.model.QuestionsResponse
import com.chokepidgin.app.data.model.QuizQuestionsResponse
import com.chokepidgin.app.data.model.StoriesResponse
import com.chokepidgin.app.data.model.TalkStoryResponse
import com.chokepidgin.app.data.model.WordleDailyResponse
import com.chokepidgin.app.data.repository.PidginRepository
import com.chokepidgin.app.viewmodel.LetterStatus
import com.chokepidgin.app.viewmodel.WordleEvaluator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class ChokePidginUnitTest {

    @Test
    fun wordleEvaluator_handlesExactMatchAndDuplicates() {
        assertEquals(
            listOf(
                LetterStatus.CORRECT,
                LetterStatus.CORRECT,
                LetterStatus.CORRECT,
                LetterStatus.CORRECT,
                LetterStatus.CORRECT
            ),
            WordleEvaluator.evaluateGuess("MALAS", "MALAS")
        )

        // Target has two 'A's (indices 1 and 3); guess has 'A' at 0, 1, 2 ->
        // index 1 is CORRECT, index 0 is PRESENT (consumes second 'A'), index 2 is ABSENT
        assertEquals(
            listOf(
                LetterStatus.PRESENT,
                LetterStatus.CORRECT,
                LetterStatus.ABSENT,
                LetterStatus.ABSENT,
                LetterStatus.ABSENT
            ),
            WordleEvaluator.evaluateGuess("AAAXX", "MALAS")
        )
    }

    @Test
    fun normalizeText_stripsHawaiianDiacriticsAndOkina() {
        assertEquals("ohana", PidginRepository.normalizeText("ʻOhana"))
        assertEquals("tutu", PidginRepository.normalizeText("Tūtū"))
        assertEquals("aole", PidginRepository.normalizeText("'A'ole"))
    }

    @Test
    fun normalizeBaseUrl_addsSchemeAndTrailingSlash() {
        assertEquals("https://chokepidgin.com/", ApiClientFactory.normalizeBaseUrl("chokepidgin.com"))
        assertEquals("http://10.0.2.2:3000/", ApiClientFactory.normalizeBaseUrl("http://10.0.2.2:3000"))
    }

    @Test
    fun jsonParsing_decodesLiveApiShapes() {
        val dailyJson = """
            {"word":{"id":"humbug_256","pidgin":"humbug","english":["a bother","trouble"],"category":"expressions","pronunciation":"HUM-bug","examples":["Das one humbug job"]},"date":"2026-11-23","dayOfYear":327}
        """.trimIndent()
        val daily = ApiClientFactory.json.decodeFromString<DailyWordResponse>(dailyJson)
        assertEquals("humbug", daily.word.pidgin)
        assertEquals("a bother, trouble", daily.word.allEnglishFormatted)

        val wordleJson = """
            {"word":"MALAS","meaning":"Malasada; Portuguese hole-less sugar doughnut staple","pronunciation":"mah-lah-SAH-dah","difficulty":"easy","date":"2026-11-23"}
        """.trimIndent()
        val wordle = ApiClientFactory.json.decodeFromString<WordleDailyResponse>(wordleJson)
        assertEquals("MALAS", wordle.word)

        val quizJson = """
            {"questions":[{"id":"dynamic-0","question":"We go ________ around da island.","description":"Fill in the blank!","image":"🌋","options":[{"text":"Holo holo","points":10,"feedback":"Rajah dat!"}]}],"count":1}
        """.trimIndent()
        val quiz = ApiClientFactory.json.decodeFromString<QuizQuestionsResponse>(quizJson)
        assertTrue(quiz.questions.size == 1)
        assertEquals("Holo holo", quiz.questions.first().options.first().text)
    }

    @Test
    fun jsonParsing_decodesV2TalkStoryStoriesAndQuestions() {
        val talkJson = """
            {"pidgin":"Howzit brah! Da grindz stay ono today.","translation":"Hello friend! The food is delicious today.","hint":"'Ono' means delicious.","character":"kimo","scenario":"drive-in","voiceId":"f0ODjLMfcJmlKfs7dFCW"}
        """.trimIndent()
        val talk = ApiClientFactory.json.decodeFromString<TalkStoryResponse>(talkJson)
        assertEquals("kimo", talk.character)
        assertEquals("f0ODjLMfcJmlKfs7dFCW", talk.voiceId)

        val storiesJson = """
            {"stories":[{"id":"chinatown_market","title":"Shopping at Chinatown Market","pidgin_text":"Saturday morning...","english_translation":"Saturday morning...","cultural_notes":"Chinatown note","vocabulary":[{"pidgin":"dis","english":"this","pronunciation":"dis"}],"tags":["food"],"difficulty":"beginner"}],"count":1}
        """.trimIndent()
        val stories = ApiClientFactory.json.decodeFromString<StoriesResponse>(storiesJson)
        assertEquals(1, stories.stories.size)
        assertEquals("dis", stories.stories.first().vocabulary.first().pidgin)

        val questionsJson = """
            {"questions":[{"id":5,"user_name":"Carson","question_text":"What local etiquette should I know?","status":"ai_suggested","responses":[{"id":4,"question_id":5,"responder_name":"Kimo (AI)","response_text":"Take off da slippahs!","helpful_count":1}]}]}
        """.trimIndent()
        val questions = ApiClientFactory.json.decodeFromString<QuestionsResponse>(questionsJson)
        assertEquals("Carson", questions.questions.first().userName)
        assertEquals("Kimo (AI)", questions.questions.first().responses.first().responderName)
    }
}
