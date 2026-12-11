package com.example

import android.app.Application
import com.google.firebase.FirebaseApp
import com.google.firebase.FirebaseOptions
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreSettings
import com.google.firebase.firestore.MemoryCacheSettings

/** Sandbox branch only. FirebaseInitProvider is removed from the manifest. */
class SandboxApplication : Application() {
    override fun onCreate() {
        super.onCreate()
        check(BuildConfig.DEBUG && packageName == "com.aistudio.newshape.kxmpzq.sandbox") {
            "A variante isolada de teste é obrigatória."
        }
        check(FirebaseApp.getApps(this).isEmpty()) { "Inicialização Firebase inesperada." }
        val app = FirebaseApp.initializeApp(
            this,
            FirebaseOptions.Builder()
                .setProjectId("demo-new-shape")
                .setApplicationId("1:1234567890:android:0000000000000000000000")
                .setApiKey("demo-new-shape-fake-api-key")
                .build()
        )
        check(app.options.projectId == "demo-new-shape")
        FirebaseAuth.getInstance(app).useEmulator("10.0.2.2", 9099)
        val db = FirebaseFirestore.getInstance(app)
        db.firestoreSettings = FirebaseFirestoreSettings.Builder()
            .setLocalCacheSettings(MemoryCacheSettings.newBuilder().build())
            .build()
        db.useEmulator("10.0.2.2", 8085)
    }
}
