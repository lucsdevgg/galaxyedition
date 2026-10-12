package ai.galaxycut.app.util

import ai.galaxycut.app.GalaxyCutApp
import android.content.Context
import android.graphics.Color
import android.view.Gravity
import android.view.View
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import android.widget.Toast
import java.io.File
import java.io.PrintWriter
import java.io.StringWriter
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Rede de segurança global (v1.6.0 — "à prova de crash"):
 * - NENHUM erro derruba o app: tudo passa por Safe.run, é registrado em
 *   crash_log.txt e o usuário vê um aviso discreto (toast) em vez de fechar.
 * - Erros fatais (thread principal) vão para o CrashActivity com o stack
 *   completo, botão de copiar/compartilhar e reabertura do app.
 */
object Safe {

    @Volatile
    var lastFatalTrace: String? = null
        private set

    val logFile: File
        get() = File(GalaxyCutApp.instance.filesDir, "crash_log.txt")

    val lastCrashFile: File
        get() = File(GalaxyCutApp.instance.filesDir, "last_crash.txt")

    /** Registra qualquer erro em arquivo (anexo do relatório). */
    fun log(t: Throwable, tag: String = "app") {
        runCatching {
            val sw = StringWriter()
            t.printStackTrace(PrintWriter(sw))
            val stamp = SimpleDateFormat("dd/MM HH:mm:ss", Locale.getDefault()).format(Date())
            val line = "\n==== $stamp [$tag] ${t.javaClass.simpleName} ====\n$sw"
            if (logFile.length() > 512 * 1024) logFile.delete() // evita log infinito
            logFile.appendText(line)
        }
    }

    /** Executa [block] engolindo QUALQUER erro (inclui OutOfMemoryError etc.). */
    fun <T> run(tag: String = "app", block: () -> T): T? = try {
        block()
    } catch (t: Throwable) {
        log(t, tag)
        null
    }

    /** Toast à prova de contexto ausente. */
    fun toast(ctx: Context?, msg: String) {
        if (ctx == null) return
        run("toast") { Toast.makeText(ctx.applicationContext, msg, Toast.LENGTH_SHORT).show() }
    }

    /** Tela de erro embutida (usada quando um fragment não consegue inflar). */
    fun errorView(ctx: Context, title: String, t: Throwable?): View {
        val trace = t?.let { sw -> StringWriter().also { sw.printStackTrace(PrintWriter(it)) }.toString() } ?: "sem detalhes"
        val pad = (16 * ctx.resources.displayMetrics.density).toInt()
        val root = LinearLayout(ctx).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.argb(255, 13, 14, 20))
            setPadding(pad, pad, pad, pad)
        }
        root.addView(TextView(ctx).apply {
            text = title
            setTextColor(Color.argb(255, 229, 72, 77))
            textSize = 18f
            gravity = Gravity.CENTER
        })
        root.addView(ScrollView(ctx).apply {
            addView(TextView(ctx).apply {
                text = trace
                setTextColor(Color.argb(255, 200, 205, 215))
                textSize = 11f
                typeface = android.graphics.Typeface.MONOSPACE
                setTextIsSelectable(true)
            })
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f).apply {
            topMargin = pad
        })
        root.addView(Button(ctx).apply {
            text = "Copiar erro"
            setOnClickListener { copyText(ctx, trace) }
        })
        return root
    }

    fun copyText(ctx: Context, text: String) {
        run("copy") {
            val cm = ctx.getSystemService(Context.CLIPBOARD_SERVICE) as android.content.ClipboardManager
            cm.setPrimaryClip(android.content.ClipData.newPlainText("GalaxyCut AI", text))
            toast(ctx, "Copiado ✓")
        }
    }

    /** Dispara o relatório de crash visível e encerra o processo com atraso. */
    fun reportFatal(t: Throwable) {
        lastFatalTrace = t.stackTraceToString()
        run("fatal-log") {
            val sw = StringWriter()
            t.printStackTrace(PrintWriter(sw))
            val header = "GalaxyCut AI ${ai.galaxycut.app.BuildConfig.VERSION_NAME} " +
                "(thread: ${Thread.currentThread().name})\n"
            lastCrashFile.writeText(header + sw)
        }
        run("fatal-ui") {
            val i = android.content.Intent(GalaxyCutApp.instance, ai.galaxycut.app.CrashActivity::class.java)
                .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or
                          android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK or
                          android.content.Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)
            GalaxyCutApp.instance.startActivity(i)
        }
        // encerra o processo depois que o Android já registrou a CrashActivity
        Thread {
            try { Thread.sleep(600) } catch (_: InterruptedException) {}
            runCatching { android.os.Process.killProcess(android.os.Process.myPid()) }
            runCatching { Runtime.getRuntime().exit(10) }
        }.apply { isDaemon = true }.start()
    }
}

/** Clique protegido: erro any vira log + toast, nunca crash. */
fun View.safeClick(block: () -> Unit) {
    setOnClickListener { Safe.run("click@" + id.let { resources.getResourceEntryName(it) }, block) }
}
