"use client";

import { useState, useSyncExternalStore } from "react";
import { useCurrency } from "@/components/currency-provider";
import { Card } from "@/components/panel";
import { AppButton, DeleteButton, Segmented } from "@/components/ui-controls";
import { UserError } from "@/lib/errors";
import { currentUserId } from "@/lib/finance";
import { dataChanged, useAction, useQuery } from "@/lib/hooks";
import { dropInboxKey, newInboxKey, type InboxKey } from "@/lib/inbox";
import { askApp, useInApp } from "@/lib/native";

const loadPhone = () => askApp("sms.state");
const subscribe = () => () => { /* the address of the page does not change */ };
export function SmsLink({ active }: { active: InboxKey | null }) { return useInApp() ? <PhoneLink active={active} /> : <ShortcutLink active={active} />; }

/** Inside the Android app: one button, because the app does the rest. */
function PhoneLink({ active }: { active: InboxKey | null }) {
  const { formatDate } = useCurrency(); const { busy, error, run } = useAction(); const { data: on, reload } = useQuery(loadPhone); const works = Boolean(on && active);
  const connect = () => void run(async () => {
    // The key is made only after the phone said yes: a new one ends the old one, perhaps on another phone.
    if (!await askApp("sms.ask")) throw new UserError("اجازهٔ پیامک داده نشد. از تنظیمات گوشی، در بخش برنامه‌ها، Finely را باز کن و اجازهٔ پیامک را روشن کن.");
    if (!await askApp("sms.connect", { key: await newInboxKey() })) throw new UserError("گوشی وصل نشد. دوباره امتحان کن."); reload(); dataChanged();
  });
  return <Card title="پیامک‌های بانک" fold="receipt">
    <p className="hint">اپ همین‌جا روی گوشی تشخیص می‌دهد کدام پیامک از بانک است و فقط همان را می‌فرستد. رمز پویا و پیامک‌های دیگرت از گوشی بیرون نمی‌روند، متن هم ذخیره نمی‌شود و تا تأیید نکنی چیزی ثبت نمی‌شود.</p>
    {error && <p className="message is-error" role="alert">{error}</p>}
    {works && <p className="message" role="status">روشن است. {active?.used_at ? `آخرین پیام: ${formatDate(active.used_at.slice(0, 10))}` : "با پیامک بعدی بانک، مبلغش در «نمای کلی» منتظر توست."}</p>}
    {!works && active && <p className="hint">الان گوشی دیگری وصل است. با وصل کردن این یکی، آن قطع می‌شود.</p>}
    <div className="backup__actions">{works ? <DeleteButton label="خاموش کن" confirmLabel="مطمئنی؟ خاموش کن" disabled={busy} onDelete={() => void run(async () => { await askApp("sms.off"); await dropInboxKey(await currentUserId()); reload(); dataChanged(); })} /> : <AppButton type="button" icon="link" disabled={busy || on === undefined} onClick={connect}>خواندن خودکار پیامک بانک</AppButton>}</div>
  </Card>;
}

/** An iPhone hands over bank messages by itself, with an automation the user makes once in Apple's Shortcuts app. */
function ShortcutLink({ active }: { active: InboxKey | null }) {
  const { formatDate } = useCurrency(); const { busy, error, run } = useAction(); const [key, setKey] = useState<string | null>(null); const [answer, setAnswer] = useState(""); const [copied, setCopied] = useState(""); const [ios, setIos] = useState<"27" | "26">("27");
  const origin = useSyncExternalStore(subscribe, () => location.origin, () => ""); const address = `${origin}/api/sms`; const local = /\/\/(localhost|127\.|192\.168\.)/.test(origin);
  const copy = (name: string, text: string) => void run(async () => { await navigator.clipboard.writeText(text).catch(() => { throw new UserError("مرورگر اجازهٔ کپی نداد. متن را انتخاب و کپی کن."); }); setCopied(name); });
  const create = () => void run(async () => { setAnswer(""); setCopied(""); setKey(await newInboxKey()); dataChanged(); });
  const test = () => void run(async () => { const response = await fetch(address, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, text: "" }) }); setAnswer(((await response.json().catch(() => null)) as { message?: string } | null)?.message ?? "سرور جواب نداد."); });
  const line = (name: string, label: string, text: string) => <div className="copy"><span>{label}</span><code dir="ltr">{text}</code><AppButton type="button" variant="soft" onClick={() => copy(name, text)}>{copied === name ? "کپی شد" : "کپی"}</AppButton></div>;
  return <Card title="پیامک بانک از آیفون" fold="receipt">
    <p className="hint">آیفون می‌تواند هر پیامک بانک را خودش برای Finely بفرستد. مبلغ، تاریخ، مانده و چهار رقم آخر حساب را می‌خوانیم، متن پیامک را نگه نمی‌داریم، و تا تو تأیید نکنی چیزی ثبت نمی‌شود.</p>
    {error && <p className="message is-error" role="alert">{error}</p>}
    {active && !key && <p className="message" role="status">روشن است. {active.used_at ? `آخرین پیام: ${formatDate(active.used_at.slice(0, 10))}` : "هنوز پیامی نرسیده."}</p>}
    {key && <><div className="copies">{line("address", "نشانی", address)}{line("key", "کلید", key)}</div><p className="message is-warning">این کلید فقط همین یک بار دیده می‌شود. به کسی نده؛ هر کس داشته باشدش می‌تواند برایت پیام بفرستد، ولی چیزی از حسابت نمی‌بیند.</p>
      {local && <p className="message is-warning">این نشانی فقط روی همین کامپیوتر باز می‌شود. برای وصل کردن گوشی، سایت باید روی اینترنت باشد.</p>}
      <Segmented label="نسخهٔ iOS" value={ios} onChange={setIos} options={[["27", "iOS 27"], ["26", "iOS 26 و قبل‌تر"]]} />
      <ol className="steps">
        {ios === "27" ? <>
          <li>در آیفون برنامهٔ <b dir="ltr">Shortcuts</b> را باز کن و + را بزن. <b dir="ltr">Automation</b> و بعد <b dir="ltr">Message</b> را انتخاب کن.</li>
          <li>شرط را از <b dir="ltr">Sender</b> به <b dir="ltr">Message</b> تغییر بده و بنویس «مانده». <b dir="ltr">Confirm Before Run</b> را خاموش کن.</li>
          <li>کار <b dir="ltr">Get Contents of URL</b> را اضافه کن و «نشانی» بالا را در جای URL بچسبان.</li>
        </> : <>
          <li>در آیفون برنامهٔ <b dir="ltr">Shortcuts</b> را باز کن و از پایین <b dir="ltr">Automation</b> را بزن، بعد +. <b dir="ltr">Message</b> را انتخاب کن.</li>
          <li>در <b dir="ltr">Message Contains</b> بنویس «مانده»، بعد <b dir="ltr">Run Immediately</b> را بزن و <b dir="ltr">Next</b>.</li>
          <li><b dir="ltr">New Blank Automation</b> را بزن و کار <b dir="ltr">Get Contents of URL</b> را اضافه کن. «نشانی» بالا را در جای URL بچسبان.</li>
        </>}
        <li>فلش کنارش را باز کن: <b dir="ltr">Method</b> را <b dir="ltr">POST</b> و <b dir="ltr">Request Body</b> را <b dir="ltr">JSON</b> بگذار.</li>
        <li>دو فیلد از نوع <b dir="ltr">Text</b> اضافه کن: یکی به نام <code dir="ltr">key</code> که «کلید» بالا در آن است، یکی به نام <code dir="ltr">text</code> که در آن متغیر <b dir="ltr">{ios === "27" ? "Message" : "Shortcut Input"}</b> را می‌گذاری.</li>
        {ios === "27" && <li>از ⓘ وارد <b dir="ltr">Privacy</b> شو و <b dir="ltr">Allow Running When Locked</b> را روشن کن تا با گوشی قفل هم کار کند.</li>}
        <li>ذخیره کن. با پیامک بعدی بانک، مبلغ در «نمای کلی» منتظر تأیید توست.</li>
      </ol><p className="hint">اگر بانکت به‌جای «مانده» می‌نویسد «موجودی»، یک خودکارسازی دیگر با همان کلمه بساز.</p></>}
    {answer && <p className="message" role="status">{answer}</p>}
    <div className="backup__actions">{key && <AppButton type="button" variant="soft" icon="check" disabled={busy} onClick={test}>امتحان کلید</AppButton>}{active ? <><AppButton type="button" variant="soft" disabled={busy} onClick={create}>کلید تازه</AppButton><DeleteButton label="خاموش کن" confirmLabel="مطمئنی؟ خاموش کن" disabled={busy} onDelete={() => void run(async () => { await dropInboxKey(await currentUserId()); setKey(null); setAnswer(""); dataChanged(); })} /></> : <AppButton type="button" icon="link" disabled={busy} onClick={create}>وصل کردن آیفون</AppButton>}</div>
  </Card>;
}
