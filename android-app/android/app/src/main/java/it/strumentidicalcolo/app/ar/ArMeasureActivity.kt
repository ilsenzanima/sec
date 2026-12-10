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
import android.view.KeyEvent
import android.view.View
import android.view.ViewGroup
import android.view.WindowManager
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.core.content.ContextCompat
import androidx.core.view.ViewCompat
import androidx.core.view.WindowInsetsCompat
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
        const val EXTRA_LOW = "low_confidence"
        const val EXTRA_MIN_POINTS = "min_points"
        const val EXTRA_MAX_POINTS = "max_points"
        // true = aggancio automatico alle superfici rilevate (vecchio comportamento). Predefinito: spento.
        const val EXTRA_AUTO_SNAP = "auto_snap"
        // true = l'ultimo punto è stato fissato sul primo (chiusura del giro): serve a stimare l'errore di chiusura
        const val EXTRA_CLOSED = "closed"
        // indici dei punti segnati come riferimento sul muro; true = chiusura a L richiesta (3 angoli presi)
        const val EXTRA_REFS = "refs"
        const val EXTRA_L = "l_shape"
        // Calibrazione: area minima (m²) del pavimento rilevato e frame di stabilità richiesti (~1 s)
        private const val CAL_AREA = 3f
        private const val CAL_FRAMES = 30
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
    @Volatile private var closeRequested = false
    private var closedLoop = false
    // il tracciamento si è interrotto dopo aver fissato dei punti: potrebbero essersi spostati
    private var lostAfterFix = false
    private var lostCount = 0
    private lateinit var trackText: TextView
    private lateinit var closeBtn: Button
    private lateinit var refBtn: Button
    private lateinit var lBtn: Button
    private lateinit var closeNoBtn: Button
    @Volatile private var refRequested = false
    @Volatile private var lRequested = false
    private var lShape = false
    // per ogni punto fissato: true se è un punto di riferimento sul muro (rombo dorato), non un angolo
    private val isRef = ArrayList<Boolean>(8)
    @Volatile private var torchWanted = false
    @Volatile private var torchApply = false
    private lateinit var torchBtn: Button
    private val anchors = ArrayList<Anchor>(2)
    private var lastHit: Pose? = null
    // Tipo di punto trovato: "plane" = piano rilevato e tracciato (preferito), "lock" = piano orizzontale
    // del primo punto, "depth" = profondità (ripiego), "point" = punto isolato (ripiego, precisione bassa)
    private var lastHitKind = ""
    private var lastHitPlane: Plane? = null
    // per ogni punto fissato: true se è stato preso con precisione ridotta (profondità/punto isolato)
    private val fixDegraded = ArrayList<Boolean>(8)
    private var lastHitDistance = 0f
    private var depthOn = false
    // ultimi punti trovati: mediati al momento di "Fissa punto" per ridurre il tremolio della mano
    private val recentHits = ArrayDeque<FloatArray>()
    private var minPoints = 2
    private var maxPoints = 2
    private var autoSnap = false
    // Calibrazione del pavimento (rilievo stanza senza aggancio): prima del primo punto serve un pavimento
    // rilevato, esteso e stabile. Una volta completata resta valida.
    private var calibrated = false
    private var stableFrames = 0
    private var lastFloorY = Float.NaN
    private var calibPct = 0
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
        autoSnap = intent.getBooleanExtra(EXTRA_AUTO_SNAP, false)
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
        trackText = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 14f; gravity = Gravity.CENTER; setTypeface(typeface, Typeface.BOLD)
            text = "Tracciamento: avvio"
        }
        bottom.addView(trackText)
        distanceText = TextView(this).apply {
            setTextColor(Color.WHITE); textSize = 22f; gravity = Gravity.CENTER; setTypeface(typeface, Typeface.BOLD)
            text = "Punti fissati: 0"
        }
        bottom.addView(distanceText)

        // Pulsanti in basso come nell'altra app: indietro | grande tondo per fissare l'angolo | rombo dorato (riferimento)
        fun round(label: String, sizeDp: Int, bg: Int, textSp: Float, onClick: () -> Unit) = Button(this).apply {
            text = label; textSize = textSp; setTextColor(Color.WHITE); setTypeface(typeface, Typeface.BOLD)
            isAllCaps = false; setPadding(0, 0, 0, 0); minWidth = 0; minHeight = 0; minimumWidth = 0; minimumHeight = 0
            background = android.graphics.drawable.GradientDrawable().apply { shape = android.graphics.drawable.GradientDrawable.OVAL; setColor(bg); setStroke((2 * d).toInt(), Color.WHITE) }
            layoutParams = LinearLayout.LayoutParams((sizeDp * d).toInt(), (sizeDp * d).toInt()).apply { setMargins((14 * d).toInt(), 0, (14 * d).toInt(), 0) }
            setOnClickListener { onClick() }
        }
        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL; gravity = Gravity.CENTER }
        undoBtn = round("↶", 52, Color.argb(200, 60, 60, 60), 24f) { undoRequested = true }
        fixBtn = round("+", 76, Color.parseColor("#00A152"), 40f) { fixRequested = true }
        refBtn = round("◆", 52, Color.parseColor("#B8860B"), 24f) { refRequested = true }
        row.addView(undoBtn); row.addView(fixBtn); row.addView(refBtn)
        if (maxPoints <= 2) refBtn.visibility = View.GONE
        bottom.addView(row)
        root.addView(bottom, FrameLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM))

        // Icone in alto a destra, sotto la barra verde: chiudi senza misurare, torcia, fine, chiudi sul 1° punto, chiudi a L
        val tools = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; gravity = Gravity.END }
        fun tool(label: String, onClick: () -> Unit) = round(label, 44, Color.argb(190, 30, 30, 30), 18f, onClick).also {
            (it.layoutParams as LinearLayout.LayoutParams).setMargins(0, (6 * d).toInt(), (10 * d).toInt(), 0)
            tools.addView(it)
        }
        closeNoBtn = tool("✕") { setResult(RESULT_CANCELED); finish() }
        torchBtn = tool("🔦") { torchWanted = !torchWanted; torchApply = true }
        confirmBtn = tool("✓") { confirm() }
        confirmBtn.isEnabled = false
        closeBtn = tool("↺1") { closeRequested = true }
        lBtn = tool("L") { lRequested = true }
        closeBtn.isEnabled = false; lBtn.isEnabled = false
        if (maxPoints <= 2) { closeBtn.visibility = View.GONE; lBtn.visibility = View.GONE }
        root.addView(tools, FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP or Gravity.END))
        // le icone stanno subito sotto la barra verde, qualunque sia la sua altezza
        status.addOnLayoutChangeListener { _, _, _, _, bt, _, _, _, _ ->
            (tools.layoutParams as FrameLayout.LayoutParams).topMargin = bt + (4 * d).toInt(); tools.requestLayout()
        }
        // Il testo in alto e i pulsanti in basso non devono finire sotto la barra di stato / di navigazione
        val sp = status.paddingTop; val bp = bottom.paddingBottom
        ViewCompat.setOnApplyWindowInsetsListener(root) { _, insets ->
            val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
            status.setPadding(status.paddingLeft, sp + bars.top, status.paddingRight, status.paddingBottom)
            bottom.setPadding(bottom.paddingLeft, bottom.paddingTop, bottom.paddingRight, bp + bars.bottom)
            insets
        }
        ViewCompat.requestApplyInsets(root)
        return root
    }

    // Tasto volume GIÙ = "Fissa punto" (comodo: non si tocca lo schermo e il telefono non si muove)
    override fun onKeyDown(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) {
            if (event.repeatCount == 0 && fixBtn.isEnabled) fixRequested = true
            return true // evita che cambi il volume
        }
        return super.onKeyDown(keyCode, event)
    }

    override fun onKeyUp(keyCode: Int, event: KeyEvent): Boolean {
        if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN) return true
        return super.onKeyUp(keyCode, event)
    }

    private fun confirm() {
        val pts = ArrayList<Float>()
        for (a in anchors) { val t = a.pose.translation; pts.add(t[0]); pts.add(t[1]); pts.add(t[2]) }
        if (anchors.size < minPoints) return
        // punti dubbi: presi con precisione ridotta oppure con ancora non più "tracciata" al momento della conferma
        // "non tracciata" = ancora fuori dall'inquadratura (PAUSED) è normale: dubbio solo se l'ancora è stata fermata (STOPPED)
        val low = anchors.indices.filter { fixDegraded.getOrElse(it) { false } || anchors[it].trackingState == TrackingState.STOPPED }
        val data = Intent()
            .putExtra(EXTRA_DISTANCE_MM, distanceMm())
            .putExtra(EXTRA_POINTS, pts.toFloatArray())
            .putExtra(EXTRA_LOW, low.toIntArray())
            .putExtra(EXTRA_CLOSED, closedLoop)
            .putExtra(EXTRA_L, lShape)
            .putExtra(EXTRA_REFS, anchors.indices.filter { isRef.getOrElse(it) { false } }.toIntArray())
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
                    if (s.isDepthModeSupported(Config.DepthMode.AUTOMATIC)) {
                        depthMode = Config.DepthMode.AUTOMATIC
                        depthOn = true
                    }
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
            lastHitKind = ""
            lastHitPlane = null
            // Tracciamento perso dopo aver fissato dei punti: segnali come dubbi (le ancore seguono le correzioni di
            // ARCore, ma un riallineamento può averli spostati) e avvisa
            if (!tracking && anchors.isNotEmpty() && !lostAfterFix) {
                lostAfterFix = true; lostCount = anchors.size
                for (i in anchors.indices) { while (fixDegraded.size <= i) fixDegraded.add(false); fixDegraded[i] = true }
            }
            if (anchors.isEmpty()) lostAfterFix = false
            if (tracking) { updateCalibration(); findTarget(frame, camera) }
            val h = lastHit
            if (h != null) {
                recentHits.addLast(floatArrayOf(h.tx(), h.ty(), h.tz()))
                while (recentHits.size > 6) recentHits.removeFirst()
            } else recentHits.clear()

            applyTorch(s)
            handleButtons(s)
            updateVisuals(s, frame, camera, tracking)
            publishUi(camera, tracking)
        } catch (e: Throwable) {
            // un singolo frame andato male non deve far chiudere la schermata
        }
    }

    /** Sceglie il punto da misurare sotto il puntino, privilegiando le fonti più precise. */
    private fun findTarget(frame: Frame, camera: Camera) {
        val camPose = camera.displayOrientedPose
        val o = camPose.translation
        // Rilievo di una stanza (più di 2 punti), senza aggancio automatico: il punto dipende SOLO da dove
        // punta l'utente. Il raggio dello schermo viene intersecato con un piano orizzontale: dopo il primo
        // punto è il suo piano, prima è il pavimento rilevato (serve solo per l'altezza). L'app non cerca
        // angoli, bordi o superfici: ostacoli (cavi, scaffali, pilastri) non possono "rubare" il punto.
        if (maxPoints > 2 && (anchors.isNotEmpty() || !autoSnap)) {
            val planeY = if (anchors.isNotEmpty()) anchors[0].pose.ty() else floorY()
            if (planeY == null) return
            // Direzione del raggio: centro ESATTO dello schermo (dove è disegnato il pallino), ricavato con la stessa
            // matrice usata per disegnare i punti. L'asse ottico della camera può non coincidere col centro dello schermo.
            val d = centerRayDir(camera) ?: camPose.rotateVector(floatArrayOf(0f, 0f, -1f))
            if (kotlin.math.abs(d[1]) > 0.05f) {
                val t = (planeY - o[1]) / d[1]
                if (t in 0.2f..8f) {
                    lastHit = Pose.makeTranslation(o[0] + d[0] * t, planeY, o[2] + d[2] * t)
                    lastHitKind = "lock"
                    lastHitDistance = t
                }
            }
            return
        }
        // Primo punto (o misura di sola distanza): PRIMA un piano rilevato e ben tracciato, con il puntino
        // dentro i suoi bordi (quota coerente). Profondità e punti caratteristici solo come ripiego.
        val hits = frame.hitTest(viewportW / 2f, viewportH / 2f)
        fun pick(f: (HitResult) -> Boolean) = hits.firstOrNull(f)
        val best = pick {
            val t = it.trackable
            t is Plane && t.trackingState == TrackingState.TRACKING && t.isPoseInPolygon(it.hitPose)
        }?.also { lastHitKind = "plane"; lastHitPlane = it.trackable as Plane }
            ?: pick { it.trackable is DepthPoint }?.also { lastHitKind = "depth" }
            ?: pick { val t = it.trackable; t is Point && t.orientationMode == Point.OrientationMode.ESTIMATED_SURFACE_NORMAL }
                ?.also { lastHitKind = "point" }
        if (best != null) {
            lastHit = best.hitPose
            lastHitDistance = best.distance
        }
    }

    /** Direzione (versore) del raggio che parte dalla camera e passa per il centro dello schermo. */
    private fun centerRayDir(camera: Camera): FloatArray? {
        val view = FloatArray(16); val proj = FloatArray(16); val vp = FloatArray(16); val inv = FloatArray(16)
        camera.getViewMatrix(view, 0)
        camera.getProjectionMatrix(proj, 0, 0.05f, 100f)
        android.opengl.Matrix.multiplyMM(vp, 0, proj, 0, view, 0)
        if (!android.opengl.Matrix.invertM(inv, 0, vp, 0)) return null
        fun un(z: Float): FloatArray {
            val w = FloatArray(4)
            android.opengl.Matrix.multiplyMV(w, 0, inv, 0, floatArrayOf(0f, 0f, z, 1f), 0)
            return floatArrayOf(w[0] / w[3], w[1] / w[3], w[2] / w[3])
        }
        val a = un(-1f); val b = un(1f)
        val dx = b[0] - a[0]; val dy = b[1] - a[1]; val dz = b[2] - a[2]
        val n = sqrt((dx * dx + dy * dy + dz * dz).toDouble()).toFloat()
        if (n < 1e-6f) return null
        return floatArrayOf(dx / n, dy / n, dz / n)
    }

    /** Il pavimento: il piano orizzontale (rivolto in su) più basso, abbastanza grande (almeno 1 m²). */
    private fun floorPlane(): Plane? {
        val s = session ?: return null
        var best: Plane? = null
        for (pl in s.getAllTrackables(Plane::class.java)) {
            if (pl.trackingState != TrackingState.TRACKING || pl.subsumedBy != null) continue
            if (pl.type != Plane.Type.HORIZONTAL_UPWARD_FACING) continue
            if (pl.extentX * pl.extentZ < 1f) continue
            if (best == null || pl.centerPose.ty() < best.centerPose.ty()) best = pl
        }
        return best
    }

    private fun floorY(): Float? = floorPlane()?.centerPose?.ty()

    /** Rilievo stanza senza aggancio: serve la calibrazione del pavimento prima del primo punto. */
    private fun needsCalibration() = maxPoints > 2 && !autoSnap && anchors.isEmpty() && !calibrated

    /** Aggiorna la calibrazione: pavimento esteso e fermo (stessa quota entro 2 cm) per circa 1 secondo. */
    private fun updateCalibration() {
        if (!needsCalibration()) return
        val fp = floorPlane()
        if (fp == null) { stableFrames = 0; lastFloorY = Float.NaN; calibPct = 0; return }
        val y = fp.centerPose.ty()
        val big = fp.extentX * fp.extentZ >= CAL_AREA
        stableFrames = if (big && !lastFloorY.isNaN() && kotlin.math.abs(y - lastFloorY) < 0.02f) stableFrames + 1 else 0
        lastFloorY = y
        val area = (fp.extentX * fp.extentZ / CAL_AREA).coerceAtMost(1f)
        calibPct = (100 * minOf(area, 0.5f + 0.5f * stableFrames / CAL_FRAMES)).toInt()
        if (stableFrames >= CAL_FRAMES) { calibrated = true; calibPct = 100 }
    }

    /** Puntini bianchi sul pavimento rilevato (come nell'altra app): mostrano quanto pavimento l'app ha capito. */
    private fun floorDots(camera: Camera): FloatArray {
        if (maxPoints <= 2 || autoSnap) return FloatArray(0)
        val fp = floorPlane() ?: return FloatArray(0)
        val out = ArrayList<Float>()
        val cp = fp.centerPose
        val ex = fp.extentX / 2f; val ez = fp.extentZ / 2f
        val step = 0.2f
        var x = -ex
        while (x <= ex && out.size < 600) {
            var z = -ez
            while (z <= ez && out.size < 600) {
                val w = cp.transformPoint(floatArrayOf(x, 0f, z))
                if (fp.isPoseInPolygon(Pose.makeTranslation(w[0], w[1], w[2]))) {
                    val sp = projectXyz(camera, w[0], w[1], w[2])
                    if (sp != null) { out.add(sp[0]); out.add(sp[1]) }
                }
                z += step
            }
            x += step
        }
        return out.toFloatArray()
    }

    private fun noDepth() = if (depthOn) "" else " - questo telefono non ha la profondità ARCore"

    /** Posizione da fissare: media degli ultimi istanti (la mano trema mentre si preme). */
    private fun steadyPose(): Pose? {
        val last = lastHit ?: return null
        if (recentHits.size < 3) return last
        val n = recentHits.size
        val m = FloatArray(3)
        for (p in recentHits) { m[0] += p[0] / n; m[1] += p[1] / n; m[2] += p[2] / n }
        // se i punti sono sparpagliati (>3 cm) la mano si sta muovendo: meglio l'ultimo
        val spread = recentHits.maxOf {
            sqrt(((it[0] - m[0]) * (it[0] - m[0]) + (it[1] - m[1]) * (it[1] - m[1]) + (it[2] - m[2]) * (it[2] - m[2])).toDouble())
        }
        return if (spread < 0.03) Pose.makeTranslation(m[0], m[1], m[2]) else last
    }

    /** Accende/spegne la torcia tramite ARCore (la fotocamera è sua: CameraManager.setTorchMode non è affidabile in parallelo). */
    private fun applyTorch(s: Session) {
        if (!torchApply) return
        torchApply = false
        val want = torchWanted
        try {
            val c = s.config
            c.flashMode = if (want) Config.FlashMode.TORCH else Config.FlashMode.OFF
            s.configure(c)
            runOnUiThread { torchBtn.alpha = if (want) 1f else 0.7f; torchBtn.background.setTint(if (want) Color.parseColor("#F9A825") else Color.argb(190, 30, 30, 30)) }
        } catch (e: Throwable) {
            torchWanted = false
            runOnUiThread {
                torchBtn.alpha = 0.7f
                android.widget.Toast.makeText(this, "Torcia non disponibile su questo telefono.", android.widget.Toast.LENGTH_LONG).show()
            }
        }
    }

    private fun handleButtons(s: Session) {
        if (undoRequested) {
            undoRequested = false
            if (anchors.isNotEmpty()) {
                anchors.removeAt(anchors.size - 1).detach()
                if (fixDegraded.isNotEmpty()) fixDegraded.removeAt(fixDegraded.size - 1)
                if (isRef.isNotEmpty()) isRef.removeAt(isRef.size - 1)
            }
        }
        if (closeRequested) {
            closeRequested = false
            val pose = steadyPose()
            if (pose != null && anchors.size >= 3 && anchors.size < maxPoints) {
                anchors.add(s.createAnchor(pose))
                isRef.add(false)
                fixDegraded.add(lastHitKind != "plane" && lastHitKind != "lock")
                closedLoop = true
                runOnUiThread { confirm() }
            }
        }
        if (lRequested) {
            lRequested = false
            // Chiusura a L: servono esattamente 3 angoli (i riferimenti non contano). Il quarto lo ricava il sito.
            if (anchors.size >= 3 && isRef.count { !it } == 3) { lShape = true; runOnUiThread { confirm() } }
        }
        if (refRequested) {
            refRequested = false
            val pose = steadyPose()
            if (pose != null && anchors.size < maxPoints && anchors.isNotEmpty()) {
                anchors.add(s.createAnchor(pose))
                fixDegraded.add(lastHitKind != "plane" && lastHitKind != "lock")
                isRef.add(true)
            }
        }
        if (closeRequested) {
            closeRequested = false
            val pose = steadyPose()
            if (pose != null && anchors.size >= 3 && anchors.size < maxPoints) {
                anchors.add(s.createAnchor(pose))
                fixDegraded.add(lastHitKind != "plane" && lastHitKind != "lock")
                closedLoop = true
                runOnUiThread { confirm() }
            }
        }
        if (fixRequested) {
            fixRequested = false
            val pose = steadyPose()
            if (pose != null && anchors.size < maxPoints) {
                anchors.add(s.createAnchor(pose))
                isRef.add(false)
                fixDegraded.add(lastHitKind != "plane" && lastHitKind != "lock")
            }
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
            tracking && needsCalibration() -> "calib" to "Calibrazione $calibPct%: guarda il pavimento e muovi lentamente il telefono a destra e a sinistra finché i puntini bianchi coprono una zona ampia."
            tracking && lastHit != null && lastHitDistance > 4.5f -> "far" to "Troppo lontano: avvicinati (meno di 4 metri) per misurare meglio."
            tracking && lastHit != null && lastHitDistance < 0.25f -> "near" to "Troppo vicino: allontana un po' il telefono."
            tracking && lastHit != null -> "ok" to when (lastHitKind) {
                "plane" -> "Precisione BUONA (piano rilevato). Allinea il puntino e premi «Fissa punto»."
                "lock" -> (if (anchors.isEmpty()) "Punto calcolato dove punti tu, sul pavimento. Allinea il puntino alla base dell'angolo e premi «Fissa punto»." else "Punto calcolato dove punti tu, sullo stesso piano del primo. Allinea il puntino e premi «Fissa punto».")
                "depth" -> "Piano non rilevato: uso la profondità, precisione RIDOTTA. Meglio muovere il telefono finché compare un piano."
                else -> "Precisione BASSA (punto isolato)" + noDepth() + ": muovi il telefono per far rilevare il piano."
            }
            tracking && maxPoints > 2 && anchors.isNotEmpty() -> "nohit" to "Inquadra il pavimento (o il piano del primo punto), guardando un po' verso il basso."
            tracking && maxPoints > 2 && !autoSnap -> "nohit" to "Muovi piano il telefono finché l'app riconosce il pavimento (serve solo per l'altezza: i punti li scegli tu), guardando verso il basso."
            tracking -> "nohit" to "Tracciamento attivo, ma non vedo la superficie sotto il puntino. Muovi piano il telefono."
            else -> when (camera.trackingFailureReason) {
                TrackingFailureReason.INSUFFICIENT_LIGHT -> "light" to "Poca luce: accendi la luce o spostati dove c'è più luminosità."
                TrackingFailureReason.EXCESSIVE_MOTION -> "motion" to "Stai muovendo il telefono troppo veloce: rallenta."
                TrackingFailureReason.INSUFFICIENT_FEATURES -> "feat" to "Superficie troppo uniforme: inquadra una zona con più dettagli (spigoli, giunti, texture)."
                TrackingFailureReason.CAMERA_UNAVAILABLE -> "cam" to "Fotocamera non disponibile."
                else -> "init" to "Avvio del tracciamento: muovi lentamente il telefono a destra e a sinistra, con buona luce."
            }.let { (k, t) ->
                // se ci sono già punti fissati, avvisa che potrebbero spostarsi finché il tracciamento non riparte
                if (anchors.isNotEmpty() && k != "init") k to "Tracciamento perso: i punti fissati potrebbero spostarsi. Torna a inquadrare la zona già vista. " + t
                else k to t
            }
        }
        val projected = anchors.map { project(camera, it.pose) }
        overlay.points = projected
        overlay.pointsOk = anchors.map { it.trackingState == TrackingState.TRACKING }
        overlay.targetLevel = if (!tracking || lastHit == null) 0 else if (lastHitKind == "plane" || lastHitKind == "lock") 2 else 1
        overlay.postInvalidate()

        val mm = distanceMm()
        val count = anchors.size
        if ((key + lastHitKind + calibPct + camera.trackingState + lostAfterFix) != lastStatusKey || mm != lastDistanceMm || count != lastCount) {
            val ts0 = camera.trackingState
            lastStatusKey = key + lastHitKind + calibPct + camera.trackingState + lostAfterFix; lastDistanceMm = mm; lastCount = count
            runOnUiThread {
                status.text = text
                status.setBackgroundColor(when (key) {
                    "ok" -> if (lastHitKind == "plane" || lastHitKind == "lock") Color.argb(190, 0, 110, 50) else Color.argb(190, 150, 90, 0)
                    "nohit", "init", "far", "near", "calib" -> Color.argb(190, 150, 90, 0)
                    else -> Color.argb(190, 160, 0, 0)
                })
                distanceText.text = when {
                    count < 2 -> "Punti fissati: $count"
                    maxPoints == 2 -> "Distanza: %.1f cm".format(mm / 10.0)
                    else -> "Punti: $count · ultimo lato: %.1f cm".format(mm / 10.0)
                }
                val ts = ts0
                trackText.text = when {
                    ts == TrackingState.TRACKING && !lostAfterFix -> "● Tracciamento: OK"
                    ts == TrackingState.TRACKING -> "● Tracciamento ripreso, ma si era interrotto dopo $lostCount punti: quei punti potrebbero essersi spostati. Controlla la forma."
                    ts == TrackingState.PAUSED && lostAfterFix -> "● Tracciamento PERSO dopo $lostCount punti: torna a inquadrare la zona già vista, i punti già fissati potrebbero spostarsi."
                    ts == TrackingState.PAUSED -> "● Tracciamento LIMITATO: muovi lentamente il telefono"
                    else -> "● Tracciamento PERSO"
                }
                trackText.setTextColor(when {
                    ts == TrackingState.TRACKING && !lostAfterFix -> Color.parseColor("#00E676")
                    ts == TrackingState.TRACKING -> Color.parseColor("#FFA726")
                    ts == TrackingState.PAUSED && !lostAfterFix -> Color.parseColor("#FFA726")
                    else -> Color.parseColor("#FF5252")
                })
                closeBtn.isEnabled = key == "ok" && count >= 3 && count < maxPoints && maxPoints > 2
                lBtn.isEnabled = maxPoints > 2 && count >= 3 && isRef.count { !it } == 3
                refBtn.isEnabled = key == "ok" && count in 1 until maxPoints
                for (b in listOf(closeBtn, lBtn, confirmBtn, undoBtn, fixBtn, refBtn)) b.alpha = if (b.isEnabled) 1f else 0.4f
                fixBtn.isEnabled = key == "ok" && count < maxPoints
                confirmBtn.isEnabled = count >= minPoints
                undoBtn.isEnabled = count > 0
            }
        }
    }

    private var lastCount = -1

    /** Disegna sopra la camera i piani rilevati (quello sotto il puntino in verde) e la nuvola di punti. */
    private fun updateVisuals(s: Session, frame: Frame, camera: Camera, tracking: Boolean) {
        if (!tracking) {
            overlay.planes = emptyList(); overlay.cloud = FloatArray(0); overlay.hotPlane = -1; overlay.grid = FloatArray(0); overlay.floorDots = FloatArray(0); overlay.calibrating = needsCalibration()
            return
        }
        val planes = ArrayList<FloatArray>()
        var hot = -1
        for (pl in s.getAllTrackables(Plane::class.java)) {
            if (planes.size >= 12) break
            if (pl.trackingState != TrackingState.TRACKING || pl.subsumedBy != null) continue
            val poly = pl.polygon
            val n = poly.remaining() / 2
            if (n < 3) continue
            val out = FloatArray(n * 2)
            var ok = true
            for (i in 0 until n) {
                val lx = poly.get(poly.position() + 2 * i)
                val lz = poly.get(poly.position() + 2 * i + 1)
                val w = pl.centerPose.transformPoint(floatArrayOf(lx, 0f, lz))
                val sp = projectXyz(camera, w[0], w[1], w[2])
                if (sp == null) { ok = false; break }
                out[2 * i] = sp[0]; out[2 * i + 1] = sp[1]
            }
            if (!ok) continue
            if (pl == lastHitPlane) hot = planes.size
            planes.add(out)
        }
        val dots = ArrayList<Float>()
        try { frame.acquirePointCloud().use { pc ->
            val buf = pc.points
            val n = buf.remaining() / 4
            val step = maxOf(1, n / 250)
            var i = 0
            while (i < n) {
                val b = buf.position() + 4 * i
                if (buf.get(b + 3) > 0.3f) {
                    val sp = projectXyz(camera, buf.get(b), buf.get(b + 1), buf.get(b + 2))
                    if (sp != null) { dots.add(sp[0]); dots.add(sp[1]) }
                }
                i += step
            }
        } } catch (e: Exception) { /* nuvola non ancora disponibile: si salta questo frame */ }
        // Rilievo stanza senza aggancio: niente riquadri azzurri dei piani (muri, pilastri), solo griglia e puntini del pavimento
        val soloPavimento = maxPoints > 2 && !autoSnap
        overlay.planes = if (soloPavimento) emptyList() else planes
        overlay.hotPlane = if (soloPavimento) -1 else hot
        overlay.calibrating = needsCalibration()
        overlay.grid = floorGrid(camera)
        overlay.floorDots = if (anchors.isEmpty()) floorDots(camera) else FloatArray(0)
        overlay.cloud = dots.toFloatArray()
    }

    /**
     * Griglia da 1 m sul piano del pavimento (solo rilievo stanza senza aggancio): mostra a che altezza
     * l'app calcola i punti. Se la griglia "galleggia" o taglia il muro, il pavimento non è stato letto bene.
     */
    private fun floorGrid(camera: Camera): FloatArray {
        if (maxPoints <= 2 || autoSnap) return FloatArray(0)
        val y = (if (anchors.isNotEmpty()) anchors[0].pose.ty() else floorY()) ?: return FloatArray(0)
        val cam = camera.displayOrientedPose.translation
        val cx = Math.round(cam[0]); val cz = Math.round(cam[2])
        val out = ArrayList<Float>()
        val half = 4; val step = 0.5f
        for (i in -half..half) {
            // linea lungo z (x fisso) e linea lungo x (z fisso), spezzate in tratti da 0,5 m per tagliare bene ai bordi
            var k = -half.toFloat()
            while (k < half) {
                val a = projectXyz(camera, (cx + i).toFloat(), y, cz + k)
                val b = projectXyz(camera, (cx + i).toFloat(), y, cz + k + step)
                if (a != null && b != null) { out.add(a[0]); out.add(a[1]); out.add(b[0]); out.add(b[1]) }
                val c = projectXyz(camera, cx + k, y, (cz + i).toFloat())
                val e = projectXyz(camera, cx + k + step, y, (cz + i).toFloat())
                if (c != null && e != null) { out.add(c[0]); out.add(c[1]); out.add(e[0]); out.add(e[1]) }
                k += step
            }
        }
        return out.toFloatArray()
    }

    /** Trasforma un punto 3D in coordinate dello schermo (null se è dietro la camera). */
    private fun project(camera: Camera, pose: Pose): FloatArray? = projectXyz(camera, pose.tx(), pose.ty(), pose.tz())

    private fun projectXyz(camera: Camera, wx: Float, wy: Float, wz: Float): FloatArray? {
        val view = FloatArray(16); val proj = FloatArray(16)
        camera.getViewMatrix(view, 0)
        camera.getProjectionMatrix(proj, 0, 0.05f, 100f)
        val p = floatArrayOf(wx, wy, wz, 1f)
        val v = FloatArray(4); val c = FloatArray(4)
        android.opengl.Matrix.multiplyMV(v, 0, view, 0, p, 0)
        android.opengl.Matrix.multiplyMV(c, 0, proj, 0, v, 0)
        if (c[3] <= 0f) return null
        val x = (c[0] / c[3] + 1f) / 2f * viewportW
        val y = (1f - c[1] / c[3]) / 2f * viewportH
        return floatArrayOf(x, y)
    }
}
