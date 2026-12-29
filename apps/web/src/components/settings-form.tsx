"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { useAiState } from "@/components/ai-parts";
import { Backup } from "@/components/backup-card";
import { CURRENCY_OPTIONS, toCurrencyCode, useCurrency, type Settings } from "@/components/currency-provider";
import { Card, Loading, PageHeader } from "@/components/panel";
import { DeleteAccount } from "@/components/delete-account";
import { LockCard } from "@/components/lock-card";
import { ProfileForm } from "@/components/profile-form";
import { SheetImport } from "@/components/sheet-import";
import { SmsLink } from "@/components/sms-link";
import { AppButton, AppSelect, Field, Segmented } from "@/components/ui-controls";
import { currentDeviceId } from "@/components/session-heartbeat";
import { createClient } from "@/lib/supabase/client";
import { must } from "@/lib/errors";
import { currentUserId } from "@/lib/finance";
import { useAction, useQuery } from "@/lib/hooks";
import { loadInboxKey } from "@/lib/inbox";
import { rememberCalendar } from "@/lib/start";
import { saveSettings } from "@/lib/settings";
import { currentTheme, switchTheme, watchTheme, type ThemeChoice } from "@/lib/theme";

type Device = { device_id: string; device_label: string; last_seen_at: string };
async function loadDevices() {
  const devices = must(await createClient().from("user_sessions").select("device_id,device_label,last_seen_at").order("last_seen_at", { ascending: false }));
  return { devices: (devices ?? []) as Device[], thisDevice: currentDeviceId() };
}

export function SettingsForm() {
  const { data, error, reload } = useQuery(loadDevices); const inbox = useQuery(loadInboxKey); const { ready } = useCurrency();
  return <><PageHeader title="تنظیمات" description="حساب کاربری، ظاهر، پشتیبان و دستگاه‌های متصل" /><ProfileForm />{data && ready && (inbox.data !== undefined || inbox.error) ? <><Preferences /><LockCard />{inbox.data && <SmsLink active={inbox.data.key} />}<SheetImport /><Backup /><Devices devices={data.devices} thisDevice={data.thisDevice} reload={reload} /><DeleteAccount /></> : <Loading shape="settings" error={error} retry={reload} />}</>;
}

/** Every choice applies and is saved at once. */
function Preferences() {
  const { code, calendar, week, ai, update } = useCurrency(); const state = useAiState(); const { error, run } = useAction(); const theme = useSyncExternalStore(watchTheme, currentTheme, () => "system" as const);
  const change = (next: Partial<Settings>) => {
    const old = { code, calendar, week, ai }; const all = { ...old, ...next }; update(all); rememberCalendar(all.calendar);
    void run(async () => { try { await saveSettings({ currency_code: all.code, calendar_type: all.calendar, week_start_day: all.week, ...(next.ai === undefined ? {} : { ai: next.ai }) }); } catch (reason) { update(old); rememberCalendar(old.calendar); throw reason; } });
  };
  return <Card title="نمایش"><div className="form">
    <div className="field field--wide"><span>تم</span><Segmented<ThemeChoice> label="تم" value={theme} onChange={(value) => { if (value !== theme) void run(() => switchTheme(value)); }} options={[["light", "روشن"], ["dark", "تیره"], ["black", "سیاه"], ["system", "مثل سیستم"]]} /></div>
    <div className="form__thirds">
    <Field label="واحد پول"><AppSelect value={code} onValueChange={(value) => change({ code: toCurrencyCode(value) })} options={CURRENCY_OPTIONS} /></Field>
    <Field label="تقویم"><AppSelect value={calendar} onValueChange={(value) => change({ calendar: value === "gregorian" ? "gregorian" : "jalali" })} options={[{ value: "jalali", label: "شمسی" }, { value: "gregorian", label: "میلادی" }]} /></Field>
    <Field label="شروع هفته"><AppSelect value={String(week)} onValueChange={(value) => change({ week: Number(value) })} options={[{ value: "6", label: "شنبه" }, { value: "0", label: "یکشنبه" }, { value: "1", label: "دوشنبه" }]} /></Field></div>
    {state?.on && <label className="check"><input type="checkbox" checked={ai} onChange={(event) => change({ ai: event.target.checked })} />کمک هوش مصنوعی</label>}
    {state?.on && <p className="hint field--wide">حدس دسته، ثبت با یک جمله، و پیشنهاد بودجه و هدف. <Link href="/privacy">چه چیزی فرستاده می‌شود؟</Link></p>}
    {error && <p className="message is-error" role="alert">{error}</p>}
  </div></Card>;
}

function Devices({ devices, thisDevice, reload }: { devices: Device[]; thisDevice: string; reload: () => void }) {
  const { busy, error, run } = useAction(); const others = devices.some((item) => item.device_id !== thisDevice);
  const remove = (id: string) => void run(async () => {
    const db = createClient(); const user_id = await currentUserId();
    // In the database this also ends that device's login session.
    must(await db.from("revoked_device_sessions").upsert({ user_id, device_id: id }, { onConflict: "user_id,device_id", ignoreDuplicates: true }));
    must(await db.from("user_sessions").delete().eq("device_id", id)); reload();
  });
  const removeOthers = () => void run(async () => { const db = createClient(); must({ data: null, ...await db.auth.signOut({ scope: "others" }) }); must(await db.from("user_sessions").delete().neq("device_id", thisDevice)); reload(); });
  return <Card title="دستگاه‌های متصل" fold="laptop" className="card--list" aside={others && <AppButton variant="ghost" disabled={busy} onClick={removeOthers}>خروج از بقیه</AppButton>}>
    {error && <p className="message is-error" role="alert">{error}</p>}
    {devices.map((item) => <div className="row" key={item.device_id}><span className="row__text"><strong>{item.device_label}</strong><small>{item.device_id === thisDevice ? "همین دستگاه" : `آخرین فعالیت: ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.last_seen_at))}`}</small></span>{item.device_id !== thisDevice && <DeviceButton disabled={busy} onClick={() => remove(item.device_id)} />}</div>)}
    {!devices.length && <p className="hint">هنوز دستگاهی ثبت نشده است.</p>}
  </Card>;
}
function DeviceButton(props: { disabled: boolean; onClick: () => void }) { return <AppButton variant="ghost" {...props}>خروج</AppButton>; }
