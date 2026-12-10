package it.strumentidicalcolo.app.ar

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.view.View

/** Disegna sopra la fotocamera: il puntino centrale, i punti fissati e la linea tra loro. */
class OverlayView(context: Context) : View(context) {
    // Punti fissati già proiettati sullo schermo (null = fuori inquadratura)
    @Volatile var points: List<FloatArray?> = emptyList()
    // true = punto agganciato bene; false = tracciamento perso (punto disegnato vuoto e grigio)
    @Volatile var pointsOk: List<Boolean> = emptyList()
    // Piani rilevati da ARCore (poligoni già proiettati sullo schermo: x0,y0,x1,y1,...) e quello sotto il puntino
    @Volatile var planes: List<FloatArray> = emptyList()
    @Volatile var hotPlane: Int = -1
    // "Nuvola" di punti riconosciuti da ARCore (x,y a coppie)
    @Volatile var cloud: FloatArray = FloatArray(0)
    // true = calibrazione in corso: si disegna un telefono che si muove su e giù
    @Volatile var calibrating: Boolean = false
    // Puntini del pavimento rilevato (x,y a coppie), per la calibrazione
    @Volatile var floorDots: FloatArray = FloatArray(0)
    // Griglia del pavimento (segmenti già proiettati: x1,y1,x2,y2,...)
    @Volatile var grid: FloatArray = FloatArray(0)
    // 0 = nessuna superficie (rosso), 1 = ripiego con precisione ridotta (arancione), 2 = piano valido (verde)
    @Volatile var targetLevel: Int = 0

    private val gridPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = 1.5f * resources.displayMetrics.density; color = Color.argb(150, 0, 230, 118) }

    private val phoneFill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = Color.argb(90, 0, 0, 0) }

    private val d = resources.displayMetrics.density
    private val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2 * d; color = Color.WHITE }
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = 3 * d; color = Color.parseColor("#FFEB3B") }
    private val planeFill = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val planeEdge = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2 * d }
    private val cloudDot = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = Color.argb(200, 255, 255, 255) }
    private val lostPt = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 3 * d; color = Color.parseColor("#BDBDBD") }
    private val pt = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = Color.parseColor("#FFEB3B") }
    private val ptRing = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2 * d; color = Color.BLACK }

    override fun onDraw(canvas: Canvas) {
        val fd = floorDots
        var fi = 0
        while (fi + 1 < fd.size) { canvas.drawCircle(fd[fi], fd[fi + 1], 2.5f * d, cloudDot); fi += 2 }
        // griglia del pavimento
        val g = grid
        var gi = 0
        while (gi + 3 < g.size) { canvas.drawLine(g[gi], g[gi + 1], g[gi + 2], g[gi + 3], gridPaint); gi += 4 }
        // piani rilevati: il pavimento "riconosciuto" si vede colorato
        planes.forEachIndexed { k, poly ->
            if (poly.size < 6) return@forEachIndexed
            val path = Path()
            path.moveTo(poly[0], poly[1])
            var i = 2
            while (i + 1 < poly.size) { path.lineTo(poly[i], poly[i + 1]); i += 2 }
            path.close()
            val hot = k == hotPlane
            planeFill.color = if (hot) Color.argb(90, 0, 230, 118) else Color.argb(40, 100, 181, 246)
            planeEdge.color = if (hot) Color.argb(220, 0, 230, 118) else Color.argb(120, 100, 181, 246)
            canvas.drawPath(path, planeFill)
            canvas.drawPath(path, planeEdge)
        }
        // nuvola di punti bianchi
        val c = cloud
        var j = 0
        while (j + 1 < c.size) { canvas.drawCircle(c[j], c[j + 1], 1.8f * d, cloudDot); j += 2 }

        val pts = points
        val oks = pointsOk
        // linea che collega i punti nell'ordine in cui sono stati fissati
        for (i in 1 until pts.size) {
            val a = pts[i - 1]; val b = pts[i]
            if (a != null && b != null) canvas.drawLine(a[0], a[1], b[0], b[1], line)
        }
        pts.forEachIndexed { i, p ->
            if (p == null) return@forEachIndexed
            if (oks.getOrNull(i) == false) {
                canvas.drawCircle(p[0], p[1], 9 * d, lostPt) // tracciamento perso: punto vuoto
            } else {
                canvas.drawCircle(p[0], p[1], 7 * d, pt)
                canvas.drawCircle(p[0], p[1], 7 * d, ptRing)
            }
        }
        if (calibrating) {
            // telefono stilizzato che oscilla su e giù (come nell'altra app): invita a muovere il telefono
            val t = (System.currentTimeMillis() % 1600L) / 1600.0
            val off = (Math.sin(t * 2 * Math.PI) * 38 * d).toFloat()
            val px = width / 2f
            val py = height * 0.32f + off
            val w = 34 * d; val h = 62 * d
            canvas.drawRoundRect(px - w / 2, py - h / 2, px + w / 2, py + h / 2, 7 * d, 7 * d, phoneFill)
            canvas.drawRoundRect(px - w / 2, py - h / 2, px + w / 2, py + h / 2, 7 * d, 7 * d, ring)
            canvas.drawCircle(px, py + h / 2 - 7 * d, 2.5f * d, cloudDot)
        }
        // Puntino centrale: verde = piano valido, arancione = precisione ridotta, rosso = niente superficie
        val cx = width / 2f
        val cy = height / 2f
        dot.color = when (targetLevel) {
            2 -> Color.parseColor("#00E676")
            1 -> Color.parseColor("#FFA726")
            else -> Color.parseColor("#FF5252")
        }
        canvas.drawCircle(cx, cy, 14 * d, ring)
        canvas.drawCircle(cx, cy, 4 * d, dot)
    }
}
