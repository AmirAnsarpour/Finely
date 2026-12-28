# Finely for Android

The web app in a window of its own, plus what a browser cannot do: catch new bank messages, ask for the phone's fingerprint, and save files. There are no screens to maintain here; the site shows everything.

## Run it

Needs JDK 17 or newer and the Android SDK.

```bash
cd apps/web && bun run dev -- -p 3001       # the site
adb reverse tcp:3001 tcp:3001               # "localhost" on the phone now reaches this computer
cd ../android && ./gradlew installDebug
```

If the site uses a Supabase on this computer too, reverse that port as well. Keep `localhost`: other plain `http` addresses, such as `10.0.2.2`, get no service worker and no lock. Opening without internet works only with a production build of the site.

`./gradlew testDebugUnitTest` checks which messages count as bank messages.

## Release it

1. Make a key once and keep it safe. Without it, an installed app can never be updated:
   `keytool -genkeypair -keystore finely.jks -alias finely -keyalg RSA -keysize 4096 -validity 10000`
2. Write `keystore.properties` here (git ignores it) with `file`, `password`, `alias` and `keyPassword`.
3. `./gradlew assembleRelease -Pfinely.site=https://your-address`

Raise `versionCode` in `app/build.gradle.kts` for every release. Changes to the site need no new release.

### Bazaar and Myket

Both review the SMS permission by hand and may say no. [Myket](https://myket.ir/kb/pages/privacy-security-access-info-fa/) wants an explanation inside the app, which the card in settings gives before the phone asks, and a ticket with the reason. [Bazaar](https://developers.cafebazaar.ir/fa/app-publish-guidelines/rules/security) keeps this permission for the phone's own SMS app and makes exceptions when it is the core of the app and nothing else would do. Text for the ticket and for "توضیح برای بررسی‌کننده":

> فاینلی برنامهٔ مدیریت مالی شخصی است. دسترسی RECEIVE_SMS فقط برای یک کار است: ثبت خودکار برداشت و واریز از پیامک بانک. این دسترسی اختیاری است، پیش‌فرض خاموش است و کاربر خودش از «تنظیمات» و بعد از خواندن توضیح روشنش می‌کند. تشخیص پیامک بانک روی خود گوشی انجام می‌شود؛ رمز دوم، رمز پویا، کد تأیید و پیامک‌های شخصی از گوشی خارج نمی‌شوند. پیامک‌های قبلی خوانده نمی‌شوند (READ_SMS نداریم) و برنامه پیامکی نمی‌فرستد. هیچ تراکنشی بدون تأیید کاربر ثبت نمی‌شود. بدون این دسترسی، بقیهٔ برنامه کامل کار می‌کند.

If a store refuses, remove the `RECEIVE_SMS` line and the receiver from `AndroidManifest.xml`. Pasting a message, or sharing it to Finely, still works.

Google Play asks for a declaration and a review before an app may receive SMS. Outside Play, Android may ask the person to allow restricted settings for the app before the SMS permission can be given.

## How bank messages travel

1. `SmsReceiver` gets each new message. Messages already on the phone cannot be read with this permission.
2. `BankMessage` decides on the phone. One-time passwords and anything that does not look like a bank transaction stop here.
3. `Outbox` keeps the rest until there is a network, also across a restart. `SendJob` posts them to `/api/sms` with a key that can only add messages.
4. They wait in the person's inbox on the site for a yes. The notification does not show the amount.

Signing out removes the key and anything still waiting.

## How the site talks to the app

`apps/web/src/lib/native.ts` asks and `MainActivity.answer` replies, over a message port that only pages of `finely.site` get.

The `look` message carries the page's colours, so the strips behind the status bar and the gesture bar follow the theme chosen in the site, not the one of the phone.
