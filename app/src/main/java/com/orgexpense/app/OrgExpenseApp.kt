package com.orgexpense.app

import android.app.Application
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.firestoreSettings
import com.google.firebase.firestore.persistentCacheSettings

class OrgExpenseApp : Application() {
    override fun onCreate() {
        super.onCreate()
        // Enable offline persistence (local cache) for a responsive, offline-capable app.
        FirebaseFirestore.getInstance().firestoreSettings = firestoreSettings {
            setLocalCacheSettings(persistentCacheSettings {})
        }
    }
}
