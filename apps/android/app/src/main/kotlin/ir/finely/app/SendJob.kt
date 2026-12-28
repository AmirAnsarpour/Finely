package ir.finely.app

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.job.JobParameters
import android.app.job.JobService
import android.content.Context
import android.content.Intent
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import kotlin.concurrent.thread

/** Sends waiting messages as soon as there is a network. The server gives the same message the same id, so sending one twice adds nothing twice. */
class SendJob : JobService() {
    @Volatile private var stopped = false

    override fun onStartJob(params: JobParameters): Boolean {
        stopped = false
        thread { val again = runCatching { send() }.getOrDefault(true); if (!stopped) jobFinished(params, again) }
        return true
    }
    override fun onStopJob(params: JobParameters): Boolean { stopped = true; return true }

    /** True when something is left for later. */
    private fun send(): Boolean {
        val outbox = Outbox(this); var arrived = false
        try {
            while (!stopped) {
                val key = outbox.key ?: return false; val text = outbox.next() ?: return false
                val status = post(key, text)
                when {
                    status == 401 -> { outbox.off(); notify(this, R.string.cut, R.string.cut_text, "/app/settings"); return false }
                    status in 200..299 -> { arrived = true; outbox.done(text) }
                    status == 429 || status >= 500 -> return true
                    else -> outbox.done(text)
                }
            }
            return true
        } finally { if (arrived) notify(this, R.string.arrived, R.string.arrived_text, "/app") }
    }

    private fun post(key: String, text: String): Int {
        val line = URL("${BuildConfig.SITE}/api/sms").openConnection() as HttpURLConnection
        try {
            line.requestMethod = "POST"; line.connectTimeout = 15_000; line.readTimeout = 20_000; line.doOutput = true; line.instanceFollowRedirects = false
            line.setRequestProperty("Content-Type", "application/json")
            line.outputStream.use { it.write(JSONObject().put("key", key).put("text", text).toString().toByteArray()) }
            return line.responseCode
        } finally { line.disconnect() }
    }

    companion object {
        /** Says that something waits, never how much: a notification is also seen on a locked screen. */
        fun notify(context: Context, title: Int, text: Int, path: String) {
            val manager = context.getSystemService(NotificationManager::class.java)
            manager.createNotificationChannel(NotificationChannel("sms", context.getString(R.string.channel), NotificationManager.IMPORTANCE_DEFAULT))
            val open = PendingIntent.getActivity(context, path.hashCode(), Intent(context, MainActivity::class.java).setAction(MainActivity.OPEN).putExtra("path", path), PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
            manager.notify(title, Notification.Builder(context, "sms").setSmallIcon(R.drawable.ic_mark).setColor(context.getColor(R.color.brand)).setContentTitle(context.getString(title)).setContentText(context.getString(text)).setContentIntent(open).setAutoCancel(true).build())
        }
    }
}
