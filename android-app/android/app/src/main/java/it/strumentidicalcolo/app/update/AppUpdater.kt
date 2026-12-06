package it.strumentidicalcolo.app.update

import android.app.Activity
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.Settings
import androidx.appcompat.app.AlertDialog
import androidx.core.content.FileProvider
import it.strumentidicalcolo.app.BuildConfig
import org.json.JSONObject
import java.io.File
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/**
 * Aggiornamento automatico dell'app.
 *
 * All'avvio legge  <sito>/app/version.json  ( {"versionCode":12,"versionName":"1.0.12","apkUrl":"...","notes":"..."} ).
 * Se versionCode è più alto di quello installato, propone di scaricare e installare il nuovo APK.
 * (Le modifiche al sito NON passano da qui: arrivano da sole perché l'app apre il sito online.)
 */
object AppUpdater {
    private var checked = false
    private var pendingApk: File? = null

    fun checkOnStart(activity: Activity) {
        val base = BuildConfig.UPDATE_BASE_URL.trimEnd('/')
        if (base.isEmpty() || checked) return // modalità offline o già controllato
        checked = true
        thread {
            try {
                val json = JSONObject(httpGet("$base/app/version.json"))
                val newCode = json.getInt("versionCode")
                if (newCode <= BuildConfig.VERSION_CODE) return@thread
                val name = json.optString("versionName", newCode.toString())
                val notes = json.optString("notes", "")
                val apkUrl = absolute(base, json.optString("apkUrl", "/app/strumenti-di-calcolo.apk"))
                activity.runOnUiThread { askUser(activity, name, notes, apkUrl) }
            } catch (e: Exception) {
                // Nessuna rete o file non trovato: si ignora, l'app funziona lo stesso
            }
        }
    }

    private fun askUser(activity: Activity, name: String, notes: String, apkUrl: String) {
        if (activity.isFinishing) return
        AlertDialog.Builder(activity)
            .setTitle("Nuova versione disponibile")
            .setMessage("Versione $name.\n" + (if (notes.isNotBlank()) "$notes\n\n" else "\n") + "Vuoi scaricarla e installarla ora?")
            .setPositiveButton("Aggiorna") { _, _ -> download(activity, apkUrl) }
            .setNegativeButton("Più tardi", null)
            .show()
    }

    private fun download(activity: Activity, apkUrl: String) {
        val progress = AlertDialog.Builder(activity).setTitle("Scarico l'aggiornamento…").setMessage("Attendi qualche istante.").setCancelable(false).create()
        progress.show()
        thread {
            try {
                val dir = File(activity.cacheDir, "updates").apply { mkdirs() }
                val file = File(dir, "update.apk")
                val conn = URL(apkUrl).openConnection() as HttpURLConnection
                conn.connectTimeout = 15000; conn.readTimeout = 30000
                conn.inputStream.use { input -> file.outputStream().use { input.copyTo(it) } }
                pendingApk = file
                activity.runOnUiThread { progress.dismiss(); install(activity) }
            } catch (e: Exception) {
                activity.runOnUiThread {
                    progress.dismiss()
                    AlertDialog.Builder(activity).setTitle("Aggiornamento non riuscito")
                        .setMessage("Controlla la connessione e riprova al prossimo avvio.").setPositiveButton("OK", null).show()
                }
            }
        }
    }

    /** Avvia l'installazione; se manca il permesso "installa app sconosciute" porta l'utente a concederlo. */
    private fun install(activity: Activity) {
        val file = pendingApk ?: return
        if (Build.VERSION.SDK_INT >= 26 && !activity.packageManager.canRequestPackageInstalls()) {
            AlertDialog.Builder(activity)
                .setTitle("Serve un permesso")
                .setMessage("Per aggiornare l'app, consenti a «Strumenti di calcolo» di installare app. Attiva l'interruttore e poi torna indietro: l'installazione parte da sola.")
                .setPositiveButton("Apri impostazioni") { _, _ ->
                    activity.startActivity(
                        Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:${activity.packageName}"))
                    )
                }
                .setNegativeButton("Annulla") { _, _ -> pendingApk = null }
                .show()
            return
        }
        val uri = FileProvider.getUriForFile(activity, "${activity.packageName}.fileprovider", file)
        pendingApk = null
        activity.startActivity(
            Intent(Intent.ACTION_VIEW)
                .setDataAndType(uri, "application/vnd.android.package-archive")
                .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        )
    }

    /** Chiamato quando l'app torna in primo piano (es. dopo aver concesso il permesso). */
    fun resumePending(activity: Activity) {
        if (pendingApk != null && Build.VERSION.SDK_INT >= 26 && activity.packageManager.canRequestPackageInstalls()) install(activity)
    }

    private fun absolute(base: String, url: String) =
        if (url.startsWith("http")) url else base + (if (url.startsWith("/")) url else "/$url")

    private fun httpGet(url: String): String {
        val c = URL(url).openConnection() as HttpURLConnection
        c.connectTimeout = 8000; c.readTimeout = 8000
        c.setRequestProperty("Cache-Control", "no-cache")
        return c.inputStream.bufferedReader().use { it.readText() }
    }
}
