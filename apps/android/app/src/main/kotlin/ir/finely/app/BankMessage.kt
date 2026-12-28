package ir.finely.app

/**
 * Decides on the phone which messages may leave it. Everything else, above all one-time passwords, is never sent.
 * The amount is read on the server, by the same code that reads a pasted message (apps/web/src/lib/sms.ts).
 */
object BankMessage {
    private val code = Regex("رمز|پویا|پسورد|گذرواژه|محرمانه|یک\\s*بار|کد\\s*(?:شما|تایید|تأیید|تائید|فعال|ورود|امنیتی|[:：]?\\s*\\d)|(?i:otp|cvv|password|passcode|\\bpin\\b|\\bcode\\b)")
    private val balance = Regex("مانده|موجودی")
    private val move = Regex("برداشت|واریز|خرید|انتقال|کارت\\s*[:*\\d]|حساب\\s*[:*\\d]")
    private val sum = Regex("\\d(?:[,٬،]?\\d){3,}")

    fun clean(text: String) = buildString {
        // Letters that are not seen could split a word such as «رمز» and hide it from the check.
        for (char in text) if (char != '\u0640' && char !in '\u200d'..'\u200f' && char !in '\u202a'..'\u202e' && char !in '\u064b'..'\u0652' && char != '\u200b' && char != '\ufeff') append(when (char) { in '۰'..'۹' -> '0' + (char - '۰'); in '٠'..'٩' -> '0' + (char - '٠'); 'ي' -> 'ی'; 'ك' -> 'ک'; '\u200c', '\u00a0' -> ' '; else -> char })
    }

    fun mayLeave(message: String): Boolean {
        val text = clean(message)
        return text.length <= 1000 && !code.containsMatchIn(text) && sum.containsMatchIn(text) && (balance.containsMatchIn(text) || move.findAll(text).map { it.value.take(4) }.distinct().count() > 1)
    }
}
