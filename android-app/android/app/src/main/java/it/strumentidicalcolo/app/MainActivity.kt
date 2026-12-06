package it.strumentidicalcolo.app

import android.os.Bundle
import com.getcapacitor.BridgeActivity
import it.strumentidicalcolo.app.ar.ArMeasurePlugin
import it.strumentidicalcolo.app.update.AppUpdater

/** Schermata principale: mostra il sito (online oppure file nell'app). */
class MainActivity : BridgeActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        // Registra il modulo nativo di misura AR: il sito lo richiama come "ArMeasure"
        registerPlugin(ArMeasurePlugin::class.java)
        super.onCreate(savedInstanceState)
        // All'avvio controlla se esiste una versione più nuova dell'app
        AppUpdater.checkOnStart(this)
    }

    override fun onResume() {
        super.onResume()
        // Se l'utente era andato a concedere il permesso di installazione, riprende da lì
        AppUpdater.resumePending(this)
    }
}
