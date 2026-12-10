package it.strumentidicalcolo.app.ar

import android.content.Intent
import androidx.activity.result.ActivityResult
import com.getcapacitor.JSArray
import com.getcapacitor.JSObject
import com.getcapacitor.Plugin
import com.getcapacitor.PluginCall
import com.getcapacitor.PluginMethod
import com.getcapacitor.annotation.ActivityCallback
import com.getcapacitor.annotation.CapacitorPlugin
import com.google.ar.core.ArCoreApk

/**
 * Ponte tra il sito (JavaScript) e la schermata AR nativa.
 * Dal sito: Capacitor.Plugins.ArMeasure.isSupported() / .measure()
 */
@CapacitorPlugin(name = "ArMeasure")
class ArMeasurePlugin : Plugin() {

    /** Dice al sito se questo telefono può usare ARCore. */
    @PluginMethod
    fun isSupported(call: PluginCall) {
        val availability = ArCoreApk.getInstance().checkAvailability(context)
        val ret = JSObject()
        // "in verifica" (transient) lo consideriamo possibile: la schermata AR ricontrolla da sola
        ret.put("supported", availability.isSupported || availability.isTransient)
        ret.put("status", availability.name)
        call.resolve(ret)
    }

    /** Apre la schermata AR e restituisce la misura al sito. */
    @PluginMethod
    fun measure(call: PluginCall) {
        val intent = Intent(context, ArMeasureActivity::class.java)
            // minPoints/maxPoints: 2 e 2 = una distanza; 3 e 50 = angoli di una stanza
            .putExtra(ArMeasureActivity.EXTRA_MIN_POINTS, call.getInt("minPoints", 2) ?: 2)
            .putExtra(ArMeasureActivity.EXTRA_MAX_POINTS, call.getInt("maxPoints", 2) ?: 2)
            // autoSnap: aggancio automatico alle superfici rilevate (spento se non indicato)
            .putExtra(ArMeasureActivity.EXTRA_AUTO_SNAP, call.getBoolean("autoSnap", false) ?: false)
        startActivityForResult(call, intent, "onMeasureResult")
    }

    @ActivityCallback
    private fun onMeasureResult(call: PluginCall?, result: ActivityResult) {
        if (call == null) return
        val data = result.data
        val ret = JSObject()
        if (result.resultCode == android.app.Activity.RESULT_OK && data != null) {
            val mm = data.getDoubleExtra(ArMeasureActivity.EXTRA_DISTANCE_MM, 0.0)
            val pts = data.getFloatArrayExtra(ArMeasureActivity.EXTRA_POINTS) ?: FloatArray(0)
            val arr = JSArray()
            var i = 0
            while (i + 2 < pts.size) {
                val p = JSObject()
                p.put("x", pts[i].toDouble()); p.put("y", pts[i + 1].toDouble()); p.put("z", pts[i + 2].toDouble())
                arr.put(p); i += 3
            }
            val low = JSArray()
            (data.getIntArrayExtra(ArMeasureActivity.EXTRA_LOW) ?: IntArray(0)).forEach { low.put(it) }
            ret.put("closed", data.getBooleanExtra(ArMeasureActivity.EXTRA_CLOSED, false))
            ret.put("lShape", data.getBooleanExtra(ArMeasureActivity.EXTRA_L, false))
            val refs = JSArray()
            (data.getIntArrayExtra(ArMeasureActivity.EXTRA_REFS) ?: IntArray(0)).forEach { refs.put(it) }
            ret.put("refs", refs) // indici dei punti segnati come riferimento sul muro
            ret.put("lowConfidence", low) // indici dei punti presi con tracciamento ridotto
            ret.put("cancelled", false)
            ret.put("distanceMm", Math.round(mm))
            ret.put("points", arr) // coordinate in metri, solo per eventuali usi futuri
            ret.put("source", "arcore-native")
        } else {
            ret.put("cancelled", true)
            data?.getStringExtra(ArMeasureActivity.EXTRA_ERROR)?.let { ret.put("error", it) }
        }
        call.resolve(ret)
    }
}
