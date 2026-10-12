package ai.galaxycut.app

import ai.galaxycut.app.util.Safe
import android.graphics.Color
import android.graphics.Typeface
import android.os.Bundle
import android.view.Gravity
import android.widget.Button
import android.widget.LinearLayout
import android.widget.ScrollView
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * Tela de relatório de erro (v1.6.0): em vez do app simplesmente fechar,
 * mostra o que aconteceu e deixa o usuário copiar/compartilhar o log
 * para o suporte. Também funciona como visualizador do histórico.
 */
class CrashActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val fatal = Safe.lastFatalTrace != null
        val trace = Safe.lastFatalTrace
            ?: Safe.run("read-crash") { Safe.lastCrashFile.readText() }
            ?: Safe.run("read-log") {
                val f = Safe.logFile
                if (f.exists()) f.readText().takeLast(6000) else null
            }

        val pad = (18 * resources.displayMetrics.density).toInt()
        val root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            setBackgroundColor(Color.argb(255, 13, 14, 20))
            setPadding(pad, pad, pad, pad)
        }

        root.addView(TextView(this).apply {
            text = if (fatal) "Ops! O app falhou 😖\nIsto é um erro real — mande para a gente:"
                   else "Registro de erros"
            setTextColor(Color.argb(255, 229, 72, 77))
            textSize = 20f
            gravity = Gravity.CENTER
        })

        root.addView(TextView(this).apply {
            text = "Versão ${BuildConfig.VERSION_NAME} (${BuildConfig.VERSION_CODE})"
            setTextColor(Color.argb(255, 138, 143, 153))
            textSize = 12f
            gravity = Gravity.CENTER
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = pad / 2 })

        root.addView(ScrollView(this).apply {
            addView(TextView(this@CrashActivity).apply {
                text = trace ?: "Nenhum erro registrado 🎉"
                setTextColor(Color.argb(255, 200, 205, 215))
                textSize = 11f
                typeface = Typeface.MONOSPACE
                setTextIsSelectable(true)
            })
        }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, 0, 1f).apply { topMargin = pad })

        fun btn(label: String, action: () -> Unit): Button =
            Button(this).apply { text = label; setOnClickListener { Safe.run("crash-btn") { action() } } }

        val row = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        row.addView(btn("Copiar") { Safe.copyText(this, trace ?: "") },
            LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        row.addView(btn("Compartilhar") {
            val i = android.content.Intent(android.content.Intent.ACTION_SEND).apply {
                type = "text/plain"
                putExtra(android.content.Intent.EXTRA_TEXT, "GalaxyCut AI ${BuildConfig.VERSION_NAME}:\n${trace ?: ""}")
                putExtra(android.content.Intent.EXTRA_EMAIL, arrayOf("suporte@galaxycut.app"))
            }
            runCatching { startActivity(android.content.Intent.createChooser(i, "Enviar erro")) }
                .onFailure { Safe.toast(this, "Nenhum app de e-mail encontrado — use Copiar") }
        }, LinearLayout.LayoutParams(0, LinearLayout.LayoutParams.WRAP_CONTENT, 1f))
        root.addView(row, LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT).apply { topMargin = pad })

        root.addView(btn("Reabrir o app") {
            startActivity(android.content.Intent(this, MainActivity::class.java)
                .addFlags(android.content.Intent.FLAG_ACTIVITY_NEW_TASK or android.content.Intent.FLAG_ACTIVITY_CLEAR_TASK))
            finish()
        })

        if (!fatal) {
            root.addView(btn("Limpar registro") {
                runCatching { Safe.logFile.delete(); Safe.lastCrashFile.delete() }
                finish()
            })
        } else {
            root.addView(btn("Fechar") { finishAffinity() })
        }

        setContentView(root)
    }
}
