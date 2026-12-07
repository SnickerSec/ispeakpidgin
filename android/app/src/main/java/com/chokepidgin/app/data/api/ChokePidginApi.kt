package com.chokepidgin.app.data.api

import com.chokepidgin.app.data.model.CategoriesResponse
import com.chokepidgin.app.data.model.DailyWordResponse
import com.chokepidgin.app.data.model.DictionaryAllResponse
import com.chokepidgin.app.data.model.DictionarySearchResponse
import com.chokepidgin.app.data.model.PhrasesResponse
import com.chokepidgin.app.data.model.QuestionsResponse
import com.chokepidgin.app.data.model.QuizQuestionsResponse
import com.chokepidgin.app.data.model.StoriesResponse
import com.chokepidgin.app.data.model.SubmitQuestionRequest
import com.chokepidgin.app.data.model.SubmitQuestionResponse
import com.chokepidgin.app.data.model.TalkStoryRequest
import com.chokepidgin.app.data.model.TalkStoryResponse
import com.chokepidgin.app.data.model.TranslateRequest
import com.chokepidgin.app.data.model.TranslateResponse
import com.chokepidgin.app.data.model.TtsRequest
import com.chokepidgin.app.data.model.WordleDailyResponse
import com.chokepidgin.app.data.model.WordleValidateResponse
import okhttp3.ResponseBody
import retrofit2.Response
import retrofit2.http.Body
import retrofit2.http.GET
import retrofit2.http.POST
import retrofit2.http.Path
import retrofit2.http.Query

interface ChokePidginApi {

    @GET("api/dictionary/all")
    suspend fun getAllDictionary(): DictionaryAllResponse

    @GET("api/dictionary/daily")
    suspend fun getDailyWord(): DailyWordResponse

    @GET("api/dictionary/search")
    suspend fun searchDictionary(
        @Query("q") query: String,
        @Query("limit") limit: Int = 25
    ): DictionarySearchResponse

    @GET("api/dictionary/categories")
    suspend fun getCategories(): CategoriesResponse

    @GET("api/phrases")
    suspend fun getPhrases(
        @Query("limit") limit: Int = 1000
    ): PhrasesResponse

    @POST("api/ai/translate")
    suspend fun translate(
        @Body request: TranslateRequest
    ): TranslateResponse

    @POST("api/text-to-speech")
    suspend fun synthesizeSpeech(
        @Body request: TtsRequest
    ): Response<ResponseBody>

    @GET("api/quiz/questions")
    suspend fun getQuizQuestions(
        @Query("count") count: Int = 10,
        @Query("random") random: String = "true"
    ): QuizQuestionsResponse

    @GET("api/wordle/daily")
    suspend fun getDailyWordle(): WordleDailyResponse

    @GET("api/wordle/validate/{word}")
    suspend fun validateWordleGuess(
        @Path("word") word: String
    ): WordleValidateResponse

    @POST("api/ai/talk-story")
    suspend fun talkStory(
        @Body request: TalkStoryRequest
    ): TalkStoryResponse

    @GET("api/stories")
    suspend fun getStories(): StoriesResponse

    @GET("api/questions")
    suspend fun getQuestions(
        @Query("limit") limit: Int = 30
    ): QuestionsResponse

    @POST("api/questions")
    suspend fun submitQuestion(
        @Body request: SubmitQuestionRequest
    ): SubmitQuestionResponse
}
