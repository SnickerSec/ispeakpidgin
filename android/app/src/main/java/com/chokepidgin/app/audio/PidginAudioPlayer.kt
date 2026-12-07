package com.chokepidgin.app.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.MediaPlayer
import android.speech.tts.TextToSpeech
import com.chokepidgin.app.data.model.TtsRequest
import com.chokepidgin.app.data.repository.PidginRepository
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.io.File
import java.security.MessageDigest
import java.util.Locale

class PidginAudioPlayer(
    private val context: Context,
    private val repository: PidginRepository
) {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)
    private var mediaPlayer: MediaPlayer? = null
    private var androidTts: TextToSpeech? = null
    private var ttsReady = false

    private val _loadingText = MutableStateFlow<String?>(null)
    val loadingText: StateFlow<String?> = _loadingText.asStateFlow()

    private val _playingText = MutableStateFlow<String?>(null)
    val playingText: StateFlow<String?> = _playingText.asStateFlow()

    private val cacheDir: File by lazy {
        File(context.cacheDir, "pidgin_tts").apply { mkdirs() }
    }

    init {
        androidTts = TextToSpeech(context) { status ->
            if (status == TextToSpeech.SUCCESS) {
                androidTts?.language = Locale.US
                androidTts?.setSpeechRate(0.92f)
                ttsReady = true
            }
        }
    }

    fun speak(text: String, voiceId: String? = null) {
        val cleaned = text.trim()
        if (cleaned.isEmpty()) return

        if (_playingText.value == cleaned) {
            stop()
            return
        }

        stop()
        _loadingText.value = cleaned

        scope.launch {
            val audioFile = fetchOrGetCachedAudio(cleaned, voiceId)
            if (audioFile != null && audioFile.exists() && audioFile.length() > 0) {
                playFile(audioFile, cleaned)
            } else {
                _loadingText.value = null
                speakWithAndroidTts(cleaned)
            }
        }
    }

    private suspend fun fetchOrGetCachedAudio(text: String, voiceId: String?): File? = withContext(Dispatchers.IO) {
        val voiceKey = voiceId.orEmpty().ifBlank { "default" }
        val hash = md5("${voiceKey}:${text.lowercase()}")
        val cached = File(cacheDir, "$hash.mp3")
        if (cached.exists() && cached.length() > 100) {
            return@withContext cached
        }

        runCatching {
            val response = repository.currentApi().synthesizeSpeech(
                TtsRequest(text = text, originalText = text, voiceId = voiceId)
            )
            if (response.isSuccessful) {
                val bytes = response.body()?.bytes()
                if (bytes != null && bytes.size > 100) {
                    cached.writeBytes(bytes)
                    return@runCatching cached
                }
            }
            null
        }.getOrNull()
    }

    private fun playFile(file: File, label: String) {
        runCatching {
            val mp = MediaPlayer().apply {
                setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_MEDIA)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                setDataSource(file.absolutePath)
                setOnPreparedListener {
                    _loadingText.value = null
                    _playingText.value = label
                    it.start()
                }
                setOnCompletionListener {
                    _playingText.value = null
                    releasePlayer()
                }
                setOnErrorListener { _, _, _ ->
                    _loadingText.value = null
                    _playingText.value = null
                    releasePlayer()
                    speakWithAndroidTts(label)
                    true
                }
                prepareAsync()
            }
            mediaPlayer = mp
        }.onFailure {
            _loadingText.value = null
            speakWithAndroidTts(label)
        }
    }

    private fun speakWithAndroidTts(text: String) {
        if (ttsReady) {
            _playingText.value = text
            androidTts?.speak(text, TextToSpeech.QUEUE_FLUSH, null, "pidgin_${text.hashCode()}")
            scope.launch {
                kotlinx.coroutines.delay(1800)
                if (_playingText.value == text) {
                    _playingText.value = null
                }
            }
        }
    }

    fun clearCache(): Int {
        val files = cacheDir.listFiles() ?: return 0
        var deleted = 0
        files.forEach { if (it.delete()) deleted++ }
        return deleted
    }

    fun stop() {
        releasePlayer()
        androidTts?.stop()
        _loadingText.value = null
        _playingText.value = null
    }

    private fun releasePlayer() {
        runCatching {
            mediaPlayer?.stop()
            mediaPlayer?.release()
        }
        mediaPlayer = null
    }

    fun shutdown() {
        stop()
        androidTts?.shutdown()
        androidTts = null
    }

    private fun md5(input: String): String {
        val digest = MessageDigest.getInstance("MD5").digest(input.toByteArray())
        return digest.joinToString("") { "%02x".format(it) }
    }
}
