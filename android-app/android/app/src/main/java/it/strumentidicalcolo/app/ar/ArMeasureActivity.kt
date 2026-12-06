package it.strumentidicalcolo.app.ar

import android.Manifest
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Color
import android.graphics.Typeface
import android.opengl.GLES20
import android.opengl.GLSurfaceView
import android.os.Bundle
import android.view.Gravity
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import com.google.ar.core.*
import com.google.ar.core.exceptions.*
import javax.microedition.khronos.egl.EGLConfig
import javax.microedition.khronos.opengles.GL10
import kotlin.math.sqrt

/**
 * Schermata AR nativa: puntino al centro da allineare al punto da misurare.
 * Passi: 1) "Fissa punto" sul primo punto, 2) "Fissa punto" sul secondo, 3) "Conferma".
 */
class ArMeasureActivity : AppCompatActivity(), GLSurfaceView.Renderer {

    companion object {
        const val EXTRA_DISTANCE_MM = "distance_mm"
        const val EXTRA_POINTS = "points"
        const val EXTRA_ERROR = "error"
        const val EXTRA_MIN_POINTS = "min_points"
        const val EXTRA_MAX_POINTS = "max_points"
    }

    private lateinit var glView: GLSurfaceView
    private lateinit var overlay: OverlayView
    private lateinit var status: TextView
    private lateinit var distanceText: TextView
    private lateinit var fixBtn: Button
    private lateinit var confirmBtn: Button
    private lateinit var undoBtn: Button

    private var session: Session? = null
    private var installRequested = false
    private val background = BackgroundRenderer()

    // Stato condiviso tra thread grafico e interfaccia
    @Volatile private var viewportW = 0
    @Volatile private var viewportH = 0
    @Volatile private var viewportChanged = false
    @Volatile private var fixRequested = false
    @Volatile private var undoRequested = false
    private val anchors = ArrayList<Anchor>(2)
    private var lastHit: Pose? = null
    private var minPoints = 2
    private var maxPoints = 2
    private var lastStatusKey = ""
    private var lastDistanceMm = -1.0

    private val cameraPermission =
        registerForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (!granted) finishWithError("Permesso fotocamera negato: serve per misurare.")
        }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        maxPoints = intent.getIntExtra(EXTRA_MAX_POINTS, 2).coerceAtLeast(2)
        minPoints = intent.getIntExtra(EXTRA_MIN_POINTS, 2).coerceIn(2, maxPoints)
        window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        setContentView(buildUi())
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) {
            cameraPermission.launch(Manifest.permission.CAMERA)
        }
    }

    // ---------- Interfaccia (costruita da codice, nessun file layout) ----------
    private fun buildUi(): FrameLayout {
        val d = resources.displayMetrics.density
        val root = FrameLayout(this)

        glView = GLSurfaceView(this).apply {
            preserveEGLContextOnPause = true
            setEGLContextClientVersion(2)
            setEGLConfigChooser(8, 8, 8, 8, 16, 0)
            setRenderer(this@ArMeasureActivity)
            renderMode = GLSurfaceView.RENDERMODE_CONTINUOUSLY
            setWillNotDraw(false)
        }
        root.addView(glView, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)

        overlay = OverlayView(this)
        root.addView(overlay, ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT)

        status = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 16f; setTypeface(typeface, Typeface.BOLD)
            setBackgroundColor(Color.argb(170, 0, 0, 0)); setPadding((12 * d).toInt(), (10 * d).toInt(), (12 * d).toInt(), (10 * d).toInt())
            text = "Avvio fotocamera…"
        }
        root.addView(status, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP))

        val bottom = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.argb(170, 0, 0, 0)); setPadding((12 * d).toInt(), (10 * d).toInt(), (12 * d).toInt(), (14 * d).toInt())
        }
        distanceText = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 22f; gravity = Gravity.CENTER; setTypeface(typeface, Typeface.BOLD)
            text = "Punti fissati: 0"
        }
        bottom.addView(distanceText)

        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        fun btn(label: String, onClick: () -> Unit) = Button(this).apply {
            text = label; setOnClickListener { onClick() }
            row.addView(this, LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f))
        }
        undoBtn = btn("Annulla") { undoRequested = true }
        fixBtn = btn("Fissa punto") { fixRequested = true }
        confirmBtn = btn("Fine") { confirm() }
        confirmBtn.isEnabled = false
        bottom.addView(row)

        val close = Button(this).apply { text = "Chiudi senza misurare"; setOnClickListener { setResult(RESULT_CANCELED); finish() } }
        bottom.addView(close)
        root.addView(bottom, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))
        return root
    }

    private fun confirm() {
        val pts = ArrayList<Float>()
        for (a in anchors) { val t = a.pose.translation; pts.add(t[0]); pts.add(t[1]); pts.add(t[2]) }
        if (anchors.size < minPoints) return
        val data = Intent()
            .putExtra(EXTRA_DISTANCE_MM, distanceMm())
            .putExtra(EXTRA_POINTS, pts.toFloatArray())
        setResult(RESULT_OK, data)
        finish()
    }

    private fun finishWithError(msg: String) {
        setResult(RESULT_CANCELED, Intent().putExtra(EXTRA_ERROR, msg))
        finish()
    }

    // ---------- Ciclo di vita e avvio ARCore ----------
    override fun onResume() {
        super.onResume()
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return
        if (session == null) {
            try {
                when (ArCoreApk.getInstance().requestInstall(this, !installRequested)) {
                    ArCoreApk.InstallStatus.INSTALL_REQUESTED -> { installRequested = true; return }
                    ArCoreApk.InstallStatus.INSTALLED -> {}
                }
                val s = Session(this)
                val config = Config(s).apply {
                    updateMode = Config.UpdateMode.LATEST_CAMERA_IMAGE
                    focusMode = Config.FocusMode.AUTO
                    planeFindingMode = Config.PlaneFindingMode.HORIZONTAL_AND_VERTICAL
                    // La profondità (se il telefono la supporta) rende la misura più precisa
                    if (s.isDepthModeSupported(Config.DepthMode.AUTOMATIC)) depthMode = Config.DepthMode.AUTOMATIC
                }
                s.configure(config)
                session = s
            } catch (e: UnavailableUserDeclinedInstallationException) {
                finishWithError("Per misurare serve 'Google Play Services per la AR'. Installazione rifiutata.")
                return
            } catch (e: UnavailableDeviceNotCompatibleException) {
                finishWithError("Questo telefono non supporta ARCore.")
                return
            } catch (e: Exception) {
                finishWithError("Impossibile avviare la AR: ${e.javaClass.simpleName}")
                return
            }
        }
        try {
            session?.resume()
        } catch (e: CameraNotAvailableException) {
            finishWithError("Fotocamera non disponibile (usata da un'altra app?).")
            return
        }
        glView.onResume()
    }

    override fun onPause() {
        super.onPause()
        glView.onPause()
        session?.pause()
    }

    override fun onDestroy() {
        anchors.forEach { it.detach() }
        session?.close()
        session = null
        super.onDestroy()
    }

    // ---------- Disegno (thread grafico) ----------
    override fun onSurfaceCreated(gl: GL10?, config: EGLConfig?) {
        GLES20.glClearColor(0f, 0f, 0f, 1f)
        background.createOnGlThread()
    }

    override fun onSurfaceChanged(gl: GL10?, width: Int, height: Int) {
        GLES20.glViewport(0, 0, width, height)
        viewportW = width; viewportH = height; viewportChanged = true
    }

    override fun onDrawFrame(gl: GL10?) {
        GLES20.glClear(GLES20.GL_COLOR_BUFFER_BIT or GLES20.GL_DEPTH_BUFFER_BIT)
        val s = session ?: return
        if (viewportW == 0) return
        try {
            s.setCameraTextureName(background.textureId)
            if (viewportChanged) {
                @Suppress("DEPRECATION")
                val rotation = windowManager.defaultDisplay.rotation
                s.setDisplayGeometry(rotation, viewportW, viewportH)
                viewportChanged = false
            }
            val frame = s.update()
            background.draw(frame)
            val camera = frame.camera
            val tracking = camera.trackingState == TrackingState.TRACKING

            // Cerca la superficie sotto il puntino centrale
            lastHit = null
            if (tracking) {
                val hit = frame.hitTest(viewportW / 2f, viewportH / 2f).firstOrNull { h ->
                    val t = h.trackable
                    (t is Plane && t.isPoseInPolygon(h.hitPose)) ||
                        t is DepthPoint ||
                        (t is Point && t.orientationMode == Point.OrientationMode.ESTIMATED_SURFACE_NORMAL)
                }
                lastHit = hit?.hitPose
            }

            handleButtons(s)
            publishUi(camera, tracking)
        } catch (e: Throwable) {
            // un singolo frame andato male non deve far chiudere la schermata
        }
    }

    private fun handleButtons(s: Session) {
        if (undoRequested) {
            undoRequested = false
            if (anchors.isNotEmpty()) anchors.removeAt(anchors.size - 1).detach()
        }
        if (fixRequested) {
            fixRequested = false
            val pose = lastHit
            if (pose != null && anchors.size < maxPoints) anchors.add(s.createAnchor(pose))
        }
    }

    private fun distanceMm(): Double {
        if (anchors.size < 2) return 0.0
        // ultimo tratto misurato (per due soli punti è la distanza tra loro)
        val a = anchors[anchors.size - 2].pose.translation; val b = anchors[anchors.size - 1].pose.translation
        val dx = a[0] - b[0]; val dy = a[1] - b[1]; val dz = a[2] - b[2]
        return sqrt((dx * dx + dy * dy + dz * dz).toDouble()) * 1000.0
    }

    /** Aggiorna testi, puntino e punti proiettati (chiamato dal thread grafico). */
    private fun publishUi(camera: Camera, tracking: Boolean) {
        // Messaggio di stato del tracciamento, in italiano semplice
        val (key, text) = when {
            camera.trackingState == TrackingState.STOPPED -> "stop" to "Tracciamento fermo. Chiudi e riapri la misura."
            tracking && lastHit != null -> "ok" to "Tracciamento buono. Allinea il puntino e premi «Fissa punto»."
            tracking -> "nohit" to "Tracciamento attivo, ma non vedo la superficie sotto il puntino. Muovi piano il telefono."
            else -> when (camera.trackingFailureReason) {
                TrackingFailureReason.INSUFFICIENT_LIGHT -> "light" to "Poca luce: accendi la luce o spostati dove c'è più luminosità."
                TrackingFailureReason.EXCESSIVE_MOTION -> "motion" to "Stai muovendo il telefono troppo veloce: rallenta."
                TrackingFailureReason.INSUFFICIENT_FEATURES -> "feat" to "Superficie troppo uniforme: inquadra una zona con più dettagli (spigoli, giunti, texture)."
                TrackingFailureReason.CAMERA_UNAVAILABLE -> "cam" to "Fotocamera non disponibile."
                else -> "init" to "Avvio del tracciamento: muovi lentamente il telefono a destra e a sinistra, con buona luce."
            }
        }
        val projected = anchors.map { project(camera, it.pose) }
        overlay.points = projected
        overlay.targetOk = tracking && lastHit != null
        overlay.postInvalidate()

        val mm = distanceMm()
        val count = anchors.size
        if (key != lastStatusKey || mm != lastDistanceMm || count != lastCount) {
            lastStatusKey = key; lastDistanceMm = mm; lastCount = count
            runOnUiThread {
                status.text = text
                status.setBackgroundColor(when (key) {
                    "ok" -> Color.argb(190, 0, 110, 50)
                    "nohit", "init" -> Color.argb(190, 150, 90, 0)
                    else -> Color.argb(190, 160, 0, 0)
                })
                distanceText.text = when {
                    count < 2 -> "Punti fissati: $count"
                    maxPoints == 2 -> "Distanza: %.1f cm".format(mm / 10.0)
                    else -> "Punti: $count · ultimo lato: %.1f cm".format(mm / 10.0)
                }
                fixBtn.isEnabled = key == "ok" && count < maxPoints
                confirmBtn.isEnabled = count >= minPoints
                undoBtn.isEnabled = count > 0
            }
        }
    }

    private var lastCount = -1

    /** Trasforma un punto 3D in coordinate dello schermo (null se è dietro la camera). */
    private fun project(camera: Camera, pose: Pose): FloatArray? {
        val view = FloatArray(16); val proj = FloatArray(16)
        camera.getViewMatrix(view, 0)
        camera.getProjectionMatrix(proj, 0, 0.05f, 100f)
        val p = floatArrayOf(pose.tx(), pose.ty(), pose.tz(), 1f)
        val v = FloatArray(4); val c = FloatArray(4)
        android.opengl.Matrix.multiplyMV(v, 0, view, 0, p, 0)
        android.opengl.Matrix.multiplyMV(c, 0, proj, 0, v, 0)
        if (c[3] <= 0f) return null
        val x = (c[0] / c[3] + 1f) / 2f * viewportW
        val y = (1f - c[1] / c[3]) / 2f * viewportH
        return floatArrayOf(x, y)
    }
}
