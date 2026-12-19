package com.orgexpense.app.ui.auth

import android.content.Context
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.orgexpense.app.data.ServiceLocator
import com.orgexpense.app.data.model.AppUser
import com.orgexpense.app.data.repo.AuthRepository
import com.orgexpense.app.data.repo.UserRepository
import kotlinx.coroutines.Job
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.launch

enum class AuthStatus { INITIALIZING, SIGNED_OUT, LOADING_PROFILE, BLOCKED, READY, ERROR }

data class AuthUiState(
    val status: AuthStatus = AuthStatus.INITIALIZING,
    val appUser: AppUser? = null,
    val errorMessage: String? = null,
    val infoMessage: String? = null,
    val signingIn: Boolean = false,
)

class AuthViewModel(
    private val authRepository: AuthRepository = ServiceLocator.authRepository,
    private val userRepository: UserRepository = ServiceLocator.userRepository,
) : ViewModel() {

    private val _state = MutableStateFlow(AuthUiState())
    val state: StateFlow<AuthUiState> = _state.asStateFlow()

    private var profileJob: Job? = null

    init {
        viewModelScope.launch {
            authRepository.authState().collect { firebaseUser ->
                profileJob?.cancel()
                if (firebaseUser == null) {
                    _state.value = AuthUiState(status = AuthStatus.SIGNED_OUT)
                } else {
                    _state.value = _state.value.copy(status = AuthStatus.LOADING_PROFILE)
                    loadProfile()
                }
            }
        }
    }

    private fun loadProfile() {
        val firebaseUser = authRepository.currentUser ?: return
        profileJob = viewModelScope.launch {
            try {
                userRepository.loadOrBootstrap(firebaseUser)
                // Keep the profile live so Host-driven role changes reflect immediately.
                userRepository.watch(firebaseUser.uid).collect { user ->
                    _state.value = when {
                        user == null -> _state.value.copy(status = AuthStatus.BLOCKED)
                        user.isAssigned -> _state.value.copy(
                            status = AuthStatus.READY, appUser = user, errorMessage = null,
                        )
                        else -> _state.value.copy(status = AuthStatus.BLOCKED, appUser = user)
                    }
                }
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    status = AuthStatus.ERROR,
                    errorMessage = profileError(e),
                )
            }
        }
    }

    fun signIn(context: Context) {
        if (_state.value.signingIn) return
        _state.value = _state.value.copy(signingIn = true, errorMessage = null, infoMessage = null)
        viewModelScope.launch {
            try {
                authRepository.signInWithGoogle(context)
            } catch (e: Exception) {
                _state.value = _state.value.copy(
                    errorMessage = friendlyError(e),
                )
            } finally {
                _state.value = _state.value.copy(signingIn = false)
            }
        }
    }

    fun signOut(context: Context) {
        viewModelScope.launch {
            authRepository.signOut(context)
            ServiceLocator.clearCaches()
        }
    }

    /**
     * Plain-language sign-in errors. Raw exception text is never surfaced: it is
     * meaningless to the user and leaks internals.
     */
    private fun friendlyError(e: Exception): String? {
        val msg = e.message.orEmpty()
        val has = { s: String -> msg.contains(s, ignoreCase = true) }

        return when {
            // User dismissed the Google sheet — not an error worth showing.
            has("cancel") -> null

            has("no credential") || has("NoCredentialException") ->
                "No Google account found on this device. Add one in Settings \u203a " +
                    "Accounts, then try again."

            has("network") || has("unable to resolve host") || has("timeout") ->
                "No internet connection. Check your network and try again."

            has("disabled") ->
                "This account has been disabled. Contact your administrator."

            has("blocked") || has("too many") ->
                "Too many attempts. Please wait a moment and try again."

            has("developer") || has("10:") || has("api exception") ->
                "Sign-in isn't configured for this build. Contact your administrator."

            else -> "Could not sign in. Please try again."
        }
    }

    private fun profileError(e: Exception): String {
        val msg = e.message.orEmpty()
        val has = { s: String -> msg.contains(s, ignoreCase = true) }
        return when {
            has("permission") || has("insufficient") ->
                "Your account doesn't have access yet. Ask your administrator to add you."
            has("unavailable") || has("network") || has("timeout") ->
                "No internet connection. Check your network and try again."
            else -> "Could not load your profile. Please try again."
        }
    }
}
