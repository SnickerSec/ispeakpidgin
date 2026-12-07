package com.chokepidgin.app.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.Chat
import androidx.compose.material.icons.filled.Book
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.Translate
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScrollableTabRow
import androidx.compose.material3.Tab
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.dp
import androidx.navigation.NavGraph.Companion.findStartDestination
import androidx.navigation.compose.NavHost
import androidx.navigation.compose.composable
import androidx.navigation.compose.currentBackStackEntryAsState
import androidx.navigation.compose.rememberNavController
import com.chokepidgin.app.data.model.DictionaryEntry
import com.chokepidgin.app.ui.components.SettingsDialog
import com.chokepidgin.app.ui.components.WordDetailBottomSheet
import com.chokepidgin.app.ui.screens.AskLocalScreen
import com.chokepidgin.app.ui.screens.DictionaryScreen
import com.chokepidgin.app.ui.screens.GamesScreen
import com.chokepidgin.app.ui.screens.HomeScreen
import com.chokepidgin.app.ui.screens.PhrasesScreen
import com.chokepidgin.app.ui.screens.StoriesScreen
import com.chokepidgin.app.ui.screens.TalkStoryScreen
import com.chokepidgin.app.ui.screens.TranslatorScreen
import com.chokepidgin.app.viewmodel.MainViewModel

private enum class NavDestination(val route: String, val label: String, val icon: ImageVector) {
    HOME("home", "Home", Icons.Filled.Home),
    DICTIONARY("dictionary", "Dictionary", Icons.Filled.Book),
    TRANSLATOR("translator", "Translate", Icons.Filled.Translate),
    TALK_STORY("talk_story", "Talk Story", Icons.AutoMirrored.Filled.Chat),
    EXPLORE("explore", "Explore", Icons.Filled.Explore)
}

private enum class ExploreSection(val label: String) {
    STORIES("Stories"),
    PHRASES("Phrases"),
    ASK_LOCAL("Ask a Local"),
    GAMES("Games")
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChokePidginApp(viewModel: MainViewModel) {
    val navController = rememberNavController()
    val backStackEntry by navController.currentBackStackEntryAsState()
    val currentRoute = backStackEntry?.destination?.route ?: NavDestination.HOME.route

    val dailyWord by viewModel.dailyWord.collectAsState()
    val dictionaryState by viewModel.dictionaryState.collectAsState()
    val translatorState by viewModel.translatorState.collectAsState()
    val talkStoryState by viewModel.talkStoryState.collectAsState()
    val storiesState by viewModel.storiesState.collectAsState()
    val phrasesState by viewModel.phrasesState.collectAsState()
    val askLocalState by viewModel.askLocalState.collectAsState()
    val quizState by viewModel.quizState.collectAsState()
    val wordleState by viewModel.wordleState.collectAsState()
    val favoriteIds by viewModel.favoriteIds.collectAsState()
    val apiBaseUrl by viewModel.apiBaseUrl.collectAsState()
    val bestQuizScore by viewModel.bestQuizScore.collectAsState()
    val wordleWins by viewModel.wordleWins.collectAsState()
    val loadingText by viewModel.audioPlayer.loadingText.collectAsState()
    val playingText by viewModel.audioPlayer.playingText.collectAsState()

    var selectedWord by remember { mutableStateOf<DictionaryEntry?>(null) }
    var showSettings by remember { mutableStateOf(false) }
    var selectedExploreIndex by rememberSaveable { mutableIntStateOf(0) }

    fun navigateTo(dest: NavDestination) {
        navController.navigate(dest.route) {
            popUpTo(navController.graph.findStartDestination().id) { saveState = true }
            launchSingleTop = true
            restoreState = true
        }
    }

    fun navigateToExplore(section: ExploreSection) {
        selectedExploreIndex = section.ordinal
        navigateTo(NavDestination.EXPLORE)
    }

    val currentTitle = when (currentRoute) {
        NavDestination.HOME.route -> "ChokePidgin 🤙"
        NavDestination.DICTIONARY.route -> "Dictionary"
        NavDestination.TRANSLATOR.route -> "Translate"
        NavDestination.TALK_STORY.route -> "Talk Story AI"
        NavDestination.EXPLORE.route -> ExploreSection.entries.getOrNull(selectedExploreIndex)?.label ?: "Explore"
        else -> "ChokePidgin"
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text(currentTitle) },
                actions = {
                    IconButton(onClick = { showSettings = true }) {
                        Icon(Icons.Filled.Settings, contentDescription = "Settings")
                    }
                }
            )
        },
        bottomBar = {
            NavigationBar {
                NavDestination.entries.forEach { dest ->
                    NavigationBarItem(
                        selected = currentRoute == dest.route,
                        onClick = { navigateTo(dest) },
                        icon = { Icon(dest.icon, contentDescription = dest.label) },
                        label = { Text(dest.label) }
                    )
                }
            }
        }
    ) { innerPadding ->
        NavHost(
            navController = navController,
            startDestination = NavDestination.HOME.route,
            modifier = Modifier.padding(innerPadding)
        ) {
            composable(NavDestination.HOME.route) {
                HomeScreen(
                    dailyWord = dailyWord,
                    totalWords = dictionaryState.entries.size,
                    savedCount = favoriteIds.size,
                    bestQuizScore = bestQuizScore,
                    wordleWins = wordleWins,
                    favoriteIds = favoriteIds,
                    loadingText = loadingText,
                    playingText = playingText,
                    onSpeak = { viewModel.speak(it) },
                    onToggleFavorite = viewModel::toggleFavorite,
                    onOpenWord = { selectedWord = it },
                    onNavigateDictionary = { navigateTo(NavDestination.DICTIONARY) },
                    onNavigateTranslator = { navigateTo(NavDestination.TRANSLATOR) },
                    onNavigateTalkStory = { navigateTo(NavDestination.TALK_STORY) },
                    onNavigateStories = { navigateToExplore(ExploreSection.STORIES) },
                    onNavigatePhrases = { navigateToExplore(ExploreSection.PHRASES) },
                    onNavigateAskLocal = { navigateToExplore(ExploreSection.ASK_LOCAL) },
                    onNavigateGames = { navigateToExplore(ExploreSection.GAMES) }
                )
            }
            composable(NavDestination.DICTIONARY.route) {
                DictionaryScreen(
                    state = dictionaryState,
                    favoriteIds = favoriteIds,
                    loadingText = loadingText,
                    playingText = playingText,
                    onSearchChange = viewModel::onDictionarySearchChange,
                    onCategorySelect = viewModel::onDictionaryCategorySelect,
                    onFavoritesOnlyToggle = viewModel::onDictionaryFavoritesOnlyToggle,
                    onToggleFavorite = viewModel::toggleFavorite,
                    onSpeak = { viewModel.speak(it) },
                    onWordClick = { selectedWord = it },
                    onRetry = { viewModel.loadDictionary(forceRefresh = true) }
                )
            }
            composable(NavDestination.TRANSLATOR.route) {
                TranslatorScreen(
                    state = translatorState,
                    loadingText = loadingText,
                    playingText = playingText,
                    onInputChange = viewModel::onTranslatorInputChange,
                    onSwapDirection = viewModel::swapTranslatorDirection,
                    onToneChange = viewModel::onTranslatorToneChange,
                    onTranslate = viewModel::runTranslation,
                    onSpeak = { viewModel.speak(it) }
                )
            }
            composable(NavDestination.TALK_STORY.route) {
                TalkStoryScreen(
                    state = talkStoryState,
                    loadingText = loadingText,
                    playingText = playingText,
                    onCharacterSelect = viewModel::onTalkStoryCharacterSelect,
                    onScenarioSelect = viewModel::onTalkStoryScenarioSelect,
                    onInputChange = viewModel::onTalkStoryInputChange,
                    onSend = viewModel::sendTalkStoryMessage,
                    onClearChat = viewModel::clearTalkStoryChat,
                    onSpeak = viewModel::speak
                )
            }
            composable(NavDestination.EXPLORE.route) {
                Column(modifier = Modifier.fillMaxSize()) {
                    ScrollableTabRow(
                        selectedTabIndex = selectedExploreIndex,
                        edgePadding = 12.dp
                    ) {
                        ExploreSection.entries.forEachIndexed { idx, section ->
                            Tab(
                                selected = selectedExploreIndex == idx,
                                onClick = { selectedExploreIndex = idx },
                                text = { Text(section.label) }
                            )
                        }
                    }

                    when (ExploreSection.entries[selectedExploreIndex]) {
                        ExploreSection.STORIES -> StoriesScreen(
                            state = storiesState,
                            loadingText = loadingText,
                            playingText = playingText,
                            onSearchChange = viewModel::onStoriesSearchChange,
                            onDifficultySelect = viewModel::onStoriesDifficultySelect,
                            onSpeak = { viewModel.speak(it) },
                            onRetry = viewModel::loadStories
                        )
                        ExploreSection.PHRASES -> PhrasesScreen(
                            state = phrasesState,
                            loadingText = loadingText,
                            playingText = playingText,
                            onSearchChange = viewModel::onPhrasesSearchChange,
                            onCategorySelect = viewModel::onPhrasesCategorySelect,
                            onSpeak = { viewModel.speak(it) },
                            onRetry = { viewModel.loadPhrases(forceRefresh = true) }
                        )
                        ExploreSection.ASK_LOCAL -> AskLocalScreen(
                            state = askLocalState,
                            loadingText = loadingText,
                            playingText = playingText,
                            onFilterSelect = viewModel::onAskLocalFilterSelect,
                            onRefresh = viewModel::loadQuestions,
                            onSubmitQuestion = viewModel::submitLocalQuestion,
                            onClearBanner = viewModel::clearAskLocalBanner,
                            onSpeak = { viewModel.speak(it) }
                        )
                        ExploreSection.GAMES -> GamesScreen(
                            quizState = quizState,
                            wordleState = wordleState,
                            loadingText = loadingText,
                            playingText = playingText,
                            onStartQuiz = viewModel::startNewQuiz,
                            onSelectQuizOption = viewModel::selectQuizOption,
                            onNextQuizQuestion = viewModel::nextQuizQuestion,
                            onWordleKey = viewModel::onWordleKey,
                            onWordleBackspace = viewModel::onWordleBackspace,
                            onWordleSubmit = viewModel::onWordleSubmit,
                            onReloadWordle = viewModel::loadDailyWordle,
                            onSpeak = { viewModel.speak(it) }
                        )
                    }
                }
            }
        }
    }

    selectedWord?.let { entry ->
        WordDetailBottomSheet(
            entry = entry,
            isFavorite = favoriteIds.contains(entry.id),
            loadingText = loadingText,
            playingText = playingText,
            onDismiss = { selectedWord = null },
            onToggleFavorite = { viewModel.toggleFavorite(entry.id) },
            onSpeak = { viewModel.speak(it) }
        )
    }

    if (showSettings) {
        SettingsDialog(
            currentBaseUrl = apiBaseUrl,
            onDismiss = { showSettings = false },
            onSaveBaseUrl = viewModel::updateApiBaseUrl,
            onClearAudioCache = viewModel::clearAudioCache
        )
    }
}
