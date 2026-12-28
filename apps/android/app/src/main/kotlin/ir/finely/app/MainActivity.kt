package ir.finely.app

import android.Manifest
import android.annotation.SuppressLint
import android.app.Activity
import android.content.ActivityNotFoundException
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.drawable.ColorDrawable
import android.hardware.biometrics.BiometricManager
import android.hardware.biometrics.BiometricPrompt
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.os.CancellationSignal
import android.util.Base64
import android.view.Gravity
import android.view.View
import android.view.WindowInsets
import android.view.WindowInsetsController
import android.webkit.CookieManager
import android.webkit.ValueCallback
import android.webkit.WebChromeClient
import android.webkit.WebResourceError
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import android.widget.Button
import android.widget.FrameLayout
import android.widget.LinearLayout
import android.widget.TextView
import android.window.OnBackInvokedDispatcher
import androidx.webkit.JavaScriptReplyProxy
import androidx.webkit.WebViewCompat
import androidx.webkit.WebViewFeature
import org.json.JSONObject

/** The site, in a window of its own, with the three things a browser cannot do: bank messages, the phone's fingerprint question and saving files. */
class MainActivity : Activity() {
    private lateinit var web: WebView
    private lateinit var trouble: View
    private var chosen: ValueCallback<Array<Uri>>? = null
    private var shared: String? = null
    private var file: Pair<ByteArray, (Any?) -> Unit>? = null
    private var permission: (() -> Unit)? = null

    override fun onCreate(state: Bundle?) {
        super.onCreate(state)
        web = WebView(this).apply {
            setBackgroundColor(getColor(R.color.page))
            settings.javaScriptEnabled = true; settings.domStorageEnabled = true
            settings.allowFileAccess = false; settings.allowContentAccess = false
            settings.userAgentString += " FinelyApp/${BuildConfig.VERSION_NAME}"
            webViewClient = Client(); webChromeClient = Chrome()
        }
        WebView.setWebContentsDebuggingEnabled(BuildConfig.DEBUG)
        // Only pages of this site get to talk to the app, and only the page itself, not a frame inside it.
        if (WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)) WebViewCompat.addWebMessageListener(web, "FinelyApp", setOf(BuildConfig.SITE)) { _, message, _, main, reply -> if (main) message.data?.let { answer(it, reply) } }
        trouble = troubleView().apply { visibility = View.GONE }
        setContentView(FrameLayout(this).apply {
            setBackgroundColor(getColor(R.color.page)); addView(web); addView(trouble)
            if (Build.VERSION.SDK_INT >= 30) {
                window.setDecorFitsSystemWindows(false)
                setOnApplyWindowInsetsListener { view, insets -> val edge = insets.getInsets(WindowInsets.Type.systemBars() or WindowInsets.Type.displayCutout() or WindowInsets.Type.ime()); view.setPadding(edge.left, edge.top, edge.right, edge.bottom); WindowInsets.CONSUMED }
            }
        })
        if (Build.VERSION.SDK_INT >= 33) onBackInvokedDispatcher.registerOnBackInvokedCallback(OnBackInvokedDispatcher.PRIORITY_DEFAULT) { back() }
        Outbox(this).resume()
        if (state == null || web.restoreState(state) == null) web.loadUrl(BuildConfig.SITE + pathOf(intent))
    }

    override fun onNewIntent(intent: Intent) { super.onNewIntent(intent); setIntent(intent); if (intent.action != Intent.ACTION_MAIN) web.loadUrl(BuildConfig.SITE + pathOf(intent)) }
    override fun onSaveInstanceState(state: Bundle) { super.onSaveInstanceState(state); web.saveState(state) }
    override fun onPause() { super.onPause(); CookieManager.getInstance().flush() }
    override fun onDestroy() { web.destroy(); super.onDestroy() }

    private fun pathOf(intent: Intent): String = when (intent.action) {
        ADD -> "/app?new=1"
        Intent.ACTION_SEND -> { shared = intent.getStringExtra(Intent.EXTRA_TEXT)?.take(2000); "/app?shared=1" }
        // Another app can also start this screen, so only plain paths inside the app are taken.
        OPEN -> intent.getStringExtra("path")?.takeIf { Regex("/app(/[a-z]+)?").matches(it) } ?: "/app"
        else -> "/app"
    }

    /** Closes an open window of the page first, then goes back, then leaves. The lock is not a window that can be closed. */
    private fun back() {
        web.evaluateJavascript("(()=>{if(document.documentElement.hasAttribute('data-locked'))return 'lock';if(document.querySelector('.select__list,.calendar')){window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',cancelable:true}));return 'closed'}const d=[...document.querySelectorAll('dialog[open]')].pop();if(!d)return '';d.dispatchEvent(new Event('cancel',{cancelable:true}));return 'closed'})()") { result ->
            if (result == "\"closed\"") return@evaluateJavascript
            if (result != "\"lock\"" && web.canGoBack()) web.goBack() else moveTaskToBack(true)
        }
    }
    @SuppressLint("GestureBackNavigation") @Deprecated("Used before Android 13") override fun onBackPressed() = back()

    /** Each question carries an id, and the answer goes back with it. */
    private fun answer(text: String, proxy: JavaScriptReplyProxy) {
        val question = runCatching { JSONObject(text) }.getOrNull() ?: return; val id = question.optInt("id")
        val reply: (Any?) -> Unit = { value -> runOnUiThread { runCatching { proxy.postMessage(JSONObject().put("id", id).put("value", value ?: JSONObject.NULL).toString()) } } }
        when (question.optString("do")) {
            "sms.state" -> reply(Outbox(this).key != null && has(Manifest.permission.RECEIVE_SMS))
            "sms.connect" -> question.optString("key").takeIf { Regex("[0-9a-f]{64}").matches(it) }?.let { key -> askForSms { granted -> if (granted) Outbox(this).connect(key); reply(granted) } } ?: reply(false)
            "sms.ask" -> askForSms { reply(it) }
            "sms.off" -> { Outbox(this).off(); reply(true) }
            "shared" -> { reply(shared); shared = null }
            "save" -> save(question, reply)
            "finger.has" -> reply(Build.VERSION.SDK_INT >= 30 && getSystemService(BiometricManager::class.java).canAuthenticate(BiometricManager.Authenticators.BIOMETRIC_WEAK) == BiometricManager.BIOMETRIC_SUCCESS)
            "finger.ask" -> askFinger(reply)
            "look" -> runOnUiThread { reply(runCatching { look(Color.parseColor(question.getString("top")), Color.parseColor(question.getString("bottom"))) }.isSuccess) }
            else -> reply(null)
        }
    }

    /** The page can have another theme than the phone, so the strips above and below it follow the page. */
    private fun look(top: Int, bottom: Int) {
        val paint = Paint().apply { color = bottom }
        (web.parent as View).background = object : ColorDrawable(top) { override fun draw(canvas: Canvas) { super.draw(canvas); canvas.drawRect(0f, bounds.height() / 2f, bounds.width().toFloat(), bounds.height().toFloat(), paint) } }
        if (Build.VERSION.SDK_INT < 30) return
        val both = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS or WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS
        window.insetsController?.setSystemBarsAppearance(if (Color.luminance(top) > .5f) both else 0, both)
    }

    private fun has(name: String) = checkSelfPermission(name) == PackageManager.PERMISSION_GRANTED
    private fun askForSms(done: (Boolean) -> Unit) {
        val finish = { done(has(Manifest.permission.RECEIVE_SMS)) }; if (has(Manifest.permission.RECEIVE_SMS)) return finish()
        permission = finish; requestPermissions(if (Build.VERSION.SDK_INT >= 33) arrayOf(Manifest.permission.RECEIVE_SMS, Manifest.permission.POST_NOTIFICATIONS) else arrayOf(Manifest.permission.RECEIVE_SMS), PERMISSION)
    }
    override fun onRequestPermissionsResult(code: Int, names: Array<String>, results: IntArray) { if (code == PERMISSION) { permission?.invoke(); permission = null } }

    private fun askFinger(reply: (Any?) -> Unit) {
        if (Build.VERSION.SDK_INT < 30) return reply(false)
        BiometricPrompt.Builder(this).setTitle(getString(R.string.unlock)).setAllowedAuthenticators(BiometricManager.Authenticators.BIOMETRIC_WEAK).setNegativeButton(getString(R.string.use_pin), mainExecutor) { _, _ -> reply(false) }.build()
            .authenticate(CancellationSignal(), mainExecutor, object : BiometricPrompt.AuthenticationCallback() {
                override fun onAuthenticationSucceeded(result: BiometricPrompt.AuthenticationResult) = reply(true)
                override fun onAuthenticationError(code: Int, text: CharSequence) = reply(false)
            })
    }

    private fun save(question: JSONObject, reply: (Any?) -> Unit) {
        val bytes = runCatching { Base64.decode(question.getString("data"), Base64.DEFAULT) }.getOrNull() ?: return reply(false); file = bytes to reply
        val pick = Intent(Intent.ACTION_CREATE_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).setType(question.optString("type", "application/octet-stream").substringBefore(';')).putExtra(Intent.EXTRA_TITLE, question.optString("name", "finely"))
        try { startActivityForResult(pick, SAVE) } catch (_: ActivityNotFoundException) { file = null; reply(false) }
    }

    @Deprecated("The plain Activity has no other way") override fun onActivityResult(request: Int, result: Int, data: Intent?) {
        super.onActivityResult(request, result, data)
        if (request == CHOOSE) { chosen?.onReceiveValue(WebChromeClient.FileChooserParams.parseResult(result, data)); chosen = null }
        if (request == SAVE) { val (bytes, reply) = file ?: return; file = null; val target = data?.data; reply(result == RESULT_OK && target != null && runCatching { contentResolver.openOutputStream(target, "wt")!!.use { it.write(bytes) } }.isSuccess) }
    }

    private fun troubleView(): View = LinearLayout(this).apply {
        orientation = LinearLayout.VERTICAL; gravity = Gravity.CENTER; setPadding(80, 0, 80, 0); setBackgroundColor(getColor(R.color.page)); layoutDirection = View.LAYOUT_DIRECTION_RTL; textDirection = View.TEXT_DIRECTION_RTL
        addView(TextView(context).apply { setText(R.string.offline); textSize = 21f; gravity = Gravity.CENTER; setTextColor(getColor(R.color.ink)) })
        addView(TextView(context).apply { setText(R.string.offline_text); textSize = 15f; gravity = Gravity.CENTER; setPadding(0, 24, 0, 40); setTextColor(getColor(R.color.ink)) })
        addView(Button(context).apply { setText(R.string.again); setTextColor(Color.WHITE); backgroundTintList = getColorStateList(R.color.brand); setOnClickListener { trouble.visibility = View.GONE; web.reload() } }, LinearLayout.LayoutParams(LinearLayout.LayoutParams.WRAP_CONTENT, LinearLayout.LayoutParams.WRAP_CONTENT))
    }

    private inner class Client : WebViewClient() {
        override fun shouldOverrideUrlLoading(view: WebView, request: WebResourceRequest): Boolean {
            val site = Uri.parse(BuildConfig.SITE); val to = request.url
            if (!request.isForMainFrame || to.scheme == site.scheme && to.authority == site.authority) return false
            // Everything else belongs in the browser.
            if (to.scheme in setOf("https", "http", "mailto", "tel")) runCatching { startActivity(Intent(Intent.ACTION_VIEW, to)) }
            return true
        }
        override fun onReceivedError(view: WebView, request: WebResourceRequest, error: WebResourceError) { if (request.isForMainFrame) view.postDelayed({ look(view) }, 600) }
        override fun onPageFinished(view: WebView, url: String) { if (trouble.visibility == View.VISIBLE) look(view) }
        /** Without a network the site's own worker tries it first, and that failure is reported here too, just before the worker opens the kept page. So what counts is what is open, not the report. */
        private fun look(view: WebView) = view.evaluateJavascript("location.protocol.startsWith('http')") { open -> trouble.visibility = if (open == "true") View.GONE else View.VISIBLE }
    }

    private inner class Chrome : WebChromeClient() {
        override fun onShowFileChooser(view: WebView, callback: ValueCallback<Array<Uri>>, params: FileChooserParams): Boolean {
            chosen?.onReceiveValue(null); chosen = callback
            // Android names the types of spreadsheets in so many ways that a filter would hide the right file.
            val pick = Intent(Intent.ACTION_GET_CONTENT).addCategory(Intent.CATEGORY_OPENABLE).setType(if (params.acceptTypes.all { it.startsWith("image/") }) "image/*" else "*/*")
            return try { startActivityForResult(pick, CHOOSE); true } catch (_: ActivityNotFoundException) { chosen = null; false }
        }
    }

    companion object { const val ADD = "ir.finely.app.ADD"; const val OPEN = "ir.finely.app.OPEN"; private const val CHOOSE = 1; private const val SAVE = 2; private const val PERMISSION = 3 }
}
