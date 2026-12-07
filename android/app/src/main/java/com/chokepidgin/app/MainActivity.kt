package com.chokepidgin.app

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.viewmodel.compose.viewModel
import com.chokepidgin.app.ui.ChokePidginApp
import com.chokepidgin.app.ui.theme.ChokePidginTheme
import com.chokepidgin.app.viewmodel.MainViewModel

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        setContent {
            ChokePidginTheme {
                val mainViewModel: MainViewModel = viewModel()
                ChokePidginApp(viewModel = mainViewModel)
            }
        }
    }
}
