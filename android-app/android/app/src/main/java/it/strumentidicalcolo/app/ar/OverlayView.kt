package it.strumentidicalcolo.app.ar

import android.content.Context
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.view.View

/** Disegna sopra la fotocamera: il puntino centrale, i punti fissati e la linea tra loro. */
class OverlayView(context: Context) : View(context) {
    // Punti fissati già proiettati sullo schermo (null = fuori inquadratura)
    @Volatile var points: List<FloatArray?> = emptyList()
    // 0 = nessuna superficie (rosso), 1 = ripiego con precisione ridotta (arancione), 2 = piano valido (verde)
    @Volatile var targetLevel: Int = 0

    private val d = resources.displayMetrics.density
    private val dot = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL }
    private val ring = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2 * d; color = Color.WHITE }
    private val line = Paint(Paint.ANTI_ALIAS_FLAG).apply { strokeWidth = 3 * d; color = Color.parseColor("#FFEB3B") }
    private val pt = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = Color.parseColor("#FFEB3B") }
    private val ptRing = Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.STROKE; strokeWidth = 2 * d; color = Color.BLACK }

    override fun onDraw(canvas: Canvas) {
        val pts = points
        // linea che collega i punti nell'ordine in cui sono stati fissati
        for (i in 1 until pts.size) {
            val a = pts[i - 1]; val b = pts[i]
            if (a != null && b != null) canvas.drawLine(a[0], a[1], b[0], b[1], line)
        }
        for (p in pts) if (p != null) {
            canvas.drawCircle(p[0], p[1], 7 * d, pt)
            canvas.drawCircle(p[0], p[1], 7 * d, ptRing)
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
