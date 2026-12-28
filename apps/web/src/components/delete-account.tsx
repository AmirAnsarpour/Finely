"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { Captcha, needToken } from "@/components/captcha";
import { Card, Dialog } from "@/components/panel";
import { AppButton, AppInput, Field } from "@/components/ui-controls";
import { createBackup } from "@/lib/backup";
import { saveFile } from "@/lib/csv";
import { today } from "@/lib/dates";
import { must, UserError } from "@/lib/errors";
import { useAction } from "@/lib/hooks";
import { endLogin, forgetDevice } from "@/lib/leave";
import { createClient } from "@/lib/supabase/client";

export function DeleteAccount() {
  const [open, setOpen] = useState(false);
  return <Card title="حریم خصوصی و حذف حساب" fold="eye"><p className="hint">چه چیزی نگه می‌داریم و چه کسی می‌بیند، در <Link href="/privacy">صفحهٔ حریم خصوصی</Link> نوشته‌ایم. حذف حساب همهٔ داده‌هایت را برای همیشه پاک می‌کند.</p><AppButton variant="ghost" className="button--delete" onClick={() => setOpen(true)}>حذف حساب</AppButton>{open && <DeleteDialog onClose={() => setOpen(false)} />}</Card>;
}

function DeleteDialog({ onClose }: { onClose: () => void }) {
  const { busy, error, run } = useAction(); const [password, setPassword] = useState(""); const [token, setToken] = useState("");
  const remove = (event: FormEvent) => { event.preventDefault(); void run(async () => {
    const db = createClient(); const { data: { session } } = await db.auth.getSession(); const email = session?.user.email; if (!email) throw new UserError("نشستت منقضی شده است. دوباره وارد شو.");
    // A fresh login is what the database asks for.
    const signed = await db.auth.signInWithPassword({ email, password, options: { captchaToken: needToken(token) } });
    if (signed.error) { if (signed.error.code === "invalid_credentials") throw new UserError("رمز درست نیست."); throw signed.error; }
    const gone = must(await db.rpc("finely_delete_account")) as boolean;
    await forgetDevice(true); await endLogin();
    window.location.replace(`/login?notice=${gone ? "deleted" : "deleted-data"}`);
  }); };
  return <Dialog title="حذف حساب" onClose={() => { if (!busy) onClose(); }}><form className="form" onSubmit={remove}>
    <p className="field--wide">حساب‌ها، تراکنش‌ها، قسط‌ها، هدف‌ها و همهٔ چیزهای دیگرت پاک می‌شود و <b>راه برگشتی ندارد</b>. در فضاهای مشترک، نامت کنار خرج‌های گذشته می‌ماند تا حساب بقیه به هم نریزد.</p>
    <div className="field--wide"><AppButton type="button" variant="soft" icon="download" disabled={busy} onClick={() => void run(async () => saveFile(`finely-backup-${today()}.json`, JSON.stringify(await createBackup()), "application/json"))}>اول یک پشتیبان بگیر</AppButton></div>
    <Field label="رمز عبور" wide><AppInput type="password" dir="ltr" autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} /></Field>
    <Captcha onToken={setToken} />
    {error && <p className="message is-error" role="alert">{error}</p>}
    <footer className="form__footer"><AppButton type="button" variant="ghost" disabled={busy} onClick={onClose}>نه، بماند</AppButton><AppButton variant="danger" disabled={busy || !password}>{busy ? "در حال پاک کردن…" : "برای همیشه پاک کن"}</AppButton></footer>
  </form></Dialog>;
}
