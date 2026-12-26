"use client";

import { FormEvent, useState } from "react";
import { CURRENCY_OPTIONS, toCurrencyCode, useCurrency, type Settings } from "@/components/currency-provider";
import { Card, Loading, PageHeader } from "@/components/panel";
import { AppButton, AppSelect, Field, Segmented } from "@/components/ui-controls";
import { currentDeviceId } from "@/components/session-heartbeat";
import { createClient } from "@/lib/supabase/client";
import { must } from "@/lib/errors";
import { currentUserId } from "@/lib/finance";
import { useAction, useQuery } from "@/lib/hooks";
import { applyTheme, type Theme } from "@/lib/theme";

type Device = { device_id: string; device_label: string; last_seen_at: string };
async function loadSettings() {
  const db = createClient(); const id = await currentUserId();
  const [settings, devices] = await Promise.all([db.from("user_settings").select("theme").eq("user_id", id).maybeSingle(), db.from("user_sessions").select("device_id,device_label,last_seen_at").order("last_seen_at", { ascending: false })]);
  return { theme: (must(settings)?.theme ?? "system") as Theme, devices: (must(devices) ?? []) as Device[], thisDevice: currentDeviceId() };
}

export function SettingsForm() {
  const { data, error, reload } = useQuery(loadSettings); const { ready } = useCurrency();
  return <><PageHeader title="تنظیمات" description="ظاهر، واحد پول، تقویم و دستگاه‌های متصل" />{data && ready ? <><Preferences initialTheme={data.theme} /><Devices devices={data.devices} thisDevice={data.thisDevice} reload={reload} /></> : <Loading error={error} retry={reload} />}</>;
}

function Preferences({ initialTheme }: { initialTheme: Theme }) {
  const { code, calendar, week, update } = useCurrency(); const { busy, error, run } = useAction(); const [saved, setSaved] = useState(false);
  const [draft, setDraft] = useState<Settings>({ code, calendar, week }); const [theme, setTheme] = useState<Theme>(initialTheme);
  const change = (next: Partial<Settings>) => { setSaved(false); setDraft((old) => ({ ...old, ...next })); };
  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      must(await createClient().from("user_settings").upsert({ user_id: await currentUserId(), currency_code: draft.code, calendar_type: draft.calendar, week_start_day: draft.week, theme }, { onConflict: "user_id" }));
      update(draft); applyTheme(theme); setSaved(true);
    });
  }
  return <Card title="نمایش"><form className="form" onSubmit={submit}>
    <div className="field field--wide"><span>تم</span><Segmented<Theme> label="تم" value={theme} onChange={(value) => { setTheme(value); setSaved(false); }} options={[["light", "روشن"], ["dark", "تیره"], ["system", "مثل سیستم"]]} /></div>
    <Field label="واحد پول"><AppSelect value={draft.code} onValueChange={(value) => change({ code: toCurrencyCode(value) })} options={CURRENCY_OPTIONS} /></Field>
    <Field label="تقویم"><AppSelect value={draft.calendar} onValueChange={(value) => change({ calendar: value === "gregorian" ? "gregorian" : "jalali" })} options={[{ value: "jalali", label: "شمسی" }, { value: "gregorian", label: "میلادی" }]} /></Field>
    <Field label="شروع هفته"><AppSelect value={String(draft.week)} onValueChange={(value) => change({ week: Number(value) })} options={[{ value: "6", label: "شنبه" }, { value: "0", label: "یکشنبه" }, { value: "1", label: "دوشنبه" }]} /></Field>
    {error && <p className="message is-error" role="alert">{error}</p>}{saved && <p className="message" role="status">تنظیمات ذخیره شد.</p>}
    <footer className="form__footer"><AppButton disabled={busy}>{busy ? "در حال ذخیره…" : "ذخیره"}</AppButton></footer>
  </form></Card>;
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
  return <Card title="دستگاه‌های متصل" className="card--list" aside={others && <AppButton variant="ghost" disabled={busy} onClick={removeOthers}>خروج از بقیه</AppButton>}>
    {error && <p className="message is-error" role="alert">{error}</p>}
    {devices.map((item) => <div className="row" key={item.device_id}><span className="row__text"><strong>{item.device_label}</strong><small>{item.device_id === thisDevice ? "همین دستگاه" : `آخرین فعالیت: ${new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" }).format(new Date(item.last_seen_at))}`}</small></span>{item.device_id !== thisDevice && <DeviceButton disabled={busy} onClick={() => remove(item.device_id)} />}</div>)}
    {!devices.length && <p className="hint">هنوز دستگاهی ثبت نشده است.</p>}
  </Card>;
}
function DeviceButton(props: { disabled: boolean; onClick: () => void }) { return <AppButton variant="ghost" {...props}>خروج</AppButton>; }
