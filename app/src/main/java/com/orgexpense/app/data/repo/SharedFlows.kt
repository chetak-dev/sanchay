package com.orgexpense.app.data.repo

import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.shareIn

/** Application-lifetime scope for repository snapshot listeners. */
private val repoScope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

/**
 * Shares one Firestore listener across every screen watching the same data and
 * replays the last value, so navigating back to a screen shows data instantly
 * instead of re-subscribing and re-downloading. The listener is kept alive
 * briefly after the last subscriber leaves to survive screen transitions.
 */
internal fun <T> Flow<T>.shareLatest(): Flow<T> =
    shareIn(repoScope, SharingStarted.WhileSubscribed(stopTimeoutMillis = 5_000), replay = 1)
