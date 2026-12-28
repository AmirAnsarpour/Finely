package ir.finely.app

import android.app.job.JobInfo
import android.app.job.JobScheduler
import android.content.ComponentName
import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** The key of this phone and the messages that still have to be sent. Private to the app and never backed up. */
class Outbox(private val context: Context) {
    private val store = context.getSharedPreferences("sms", Context.MODE_PRIVATE)

    val key: String? get() = store.getString("key", null)

    fun connect(key: String) { store.edit().clear().putString("key", key).commit() }
    fun off() { context.getSystemService(JobScheduler::class.java).cancel(JOB); store.edit().clear().commit() }

    fun add(text: String) = synchronized(lock) {
        val list = list(); if (list.any { it.getString("text") == text }) return@synchronized
        save((list + JSONObject().put("text", text).put("at", System.currentTimeMillis())).takeLast(100))
    }
    fun next(): String? = synchronized(lock) {
        // Nobody wants last week's messages all at once.
        val list = list().filter { it.getLong("at") > System.currentTimeMillis() - 3 * 86_400_000L }; save(list); list.firstOrNull()?.getString("text")
    }
    fun done(text: String) = synchronized(lock) { save(list().filter { it.getString("text") != text }) }

    /** On opening: a phone that was told to stop the app has also forgotten the job. */
    fun resume() { if (key != null && next() != null) schedule() }
    fun schedule() {
        val job = JobInfo.Builder(JOB, ComponentName(context, SendJob::class.java)).setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY).setPersisted(true).setBackoffCriteria(30_000, JobInfo.BACKOFF_POLICY_EXPONENTIAL)
        context.getSystemService(JobScheduler::class.java).schedule(job.build())
    }

    private fun list(): List<JSONObject> { val all = JSONArray(store.getString("list", "[]")); return List(all.length()) { all.getJSONObject(it) } }
    private fun save(list: List<JSONObject>) { store.edit().putString("list", JSONArray(list).toString()).commit() }

    private companion object { const val JOB = 1; val lock = Any() }
}
