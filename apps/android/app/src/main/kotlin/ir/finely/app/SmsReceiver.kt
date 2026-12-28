package ir.finely.app

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.provider.Telephony

/** Android hands over each new message here, also while the app is closed. Nothing happens until the person has connected this phone in the settings. */
class SmsReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != Telephony.Sms.Intents.SMS_RECEIVED_ACTION) return
        val outbox = Outbox(context); if (outbox.key == null) return
        // A long message arrives in parts.
        val text = Telephony.Sms.Intents.getMessagesFromIntent(intent)?.joinToString("") { it.messageBody.orEmpty() }.orEmpty()
        if (!BankMessage.mayLeave(text)) return
        outbox.add(text); outbox.schedule()
    }
}
