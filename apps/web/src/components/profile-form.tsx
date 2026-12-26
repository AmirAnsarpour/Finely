"use client";
/* eslint-disable @next/next/no-img-element */

import { ChangeEvent, type CSSProperties, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { AppButton, AppInput } from "@/components/ui-controls";

type Profile = { id: string; email: string; displayName: string; avatarUrl: string | null };
type Editor = "name" | "password" | null;
const allowedTypes = ["image/jpeg", "image/png", "image/webp"];
function initials(name: string) { return name.trim().split(/\s+/).slice(0, 2).map((part) => part[0]).join("") || "ف"; }

export function ProfileForm() {
  const supabase = useMemo(() => createClient(), []);
  const filePicker = useRef<HTMLInputElement>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [editor, setEditor] = useState<Editor>(null);
  const [name, setName] = useState(""); const [currentPassword, setCurrentPassword] = useState(""); const [newPassword, setNewPassword] = useState(""); const [passwordConfirmation, setPasswordConfirmation] = useState("");
  const [candidate, setCandidate] = useState<string | null>(null); const [sourceAspect, setSourceAspect] = useState(1); const [zoom, setZoom] = useState(1); const [rotation, setRotation] = useState(0); const [pan, setPan] = useState({ x: 0, y: 0 }); const dragStart = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  const [status, setStatus] = useState("loading"); const [saving, setSaving] = useState(false);

  useEffect(() => { void (async () => {
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) { setStatus("برای دیدن پروفایل وارد شو."); return; }
    const result = await supabase.from("profiles").select("display_name").eq("id", user.id).maybeSingle();
    const displayName = result.data?.display_name || String(user.user_metadata.display_name || user.email?.split("@")[0] || "کاربر Finely");
    const path = typeof user.user_metadata.avatar_path === "string" ? user.user_metadata.avatar_path : "";
    const signed = path ? await supabase.storage.from("finely-avatars").createSignedUrl(path, 3600) : null;
    const next = { id: user.id, email: user.email ?? "", displayName, avatarUrl: signed?.data?.signedUrl ?? null };
    setProfile(next); setName(displayName); setStatus("");
  })(); }, [supabase]);

  function beginEditor(next: Exclude<Editor, null>) { if (!profile) return; setStatus(""); setEditor(next); setName(profile.displayName); setCurrentPassword(""); setNewPassword(""); setPasswordConfirmation(""); }
  async function saveName() {
    if (!profile || !name.trim()) return; setSaving(true);
    const displayName = name.trim(); const result = await supabase.from("profiles").upsert({ id: profile.id, display_name: displayName }, { onConflict: "id" }); const auth = await supabase.auth.updateUser({ data: { display_name: displayName } });
    if (result.error || auth.error) setStatus(result.error?.message || auth.error?.message || "نام ذخیره نشد."); else { setProfile({ ...profile, displayName }); setEditor(null); setStatus("نام نمایشی ذخیره شد."); window.dispatchEvent(new CustomEvent("finely:profile-updated", { detail: { displayName } })); }
    setSaving(false);
  }
  async function savePassword() {
    if (!profile || !currentPassword) { setStatus("رمز عبور فعلی را وارد کن."); return; }
    if (newPassword.length < 6) { setStatus("رمز جدید باید حداقل ۶ کاراکتر باشد."); return; }
    if (newPassword !== passwordConfirmation) { setStatus("تکرار رمز جدید یکسان نیست."); return; }
    setSaving(true); const verification = await supabase.auth.signInWithPassword({ email: profile.email, password: currentPassword });
    if (verification.error) { setStatus("رمز عبور فعلی درست نیست."); setSaving(false); return; }
    const result = await supabase.auth.updateUser({ password: newPassword });
    if (result.error) setStatus(result.error.message); else { setCurrentPassword(""); setNewPassword(""); setPasswordConfirmation(""); setEditor(null); setStatus("رمز عبور تغییر کرد."); } setSaving(false);
  }
  function chooseAvatar(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]; event.target.value = "";
    if (!file) return;
    if (!allowedTypes.includes(file.type) || file.size > 2 * 1024 * 1024) { setStatus("فقط PNG، JPG یا WebP تا ۲ مگابایت مجاز است."); return; }
    const reader = new FileReader(); reader.onload = () => { const value = String(reader.result); const image = new Image(); image.onload = () => setSourceAspect(image.naturalWidth / image.naturalHeight || 1); image.src = value; setCandidate(value); setZoom(1); setRotation(0); setPan({ x: 0, y: 0 }); }; reader.readAsDataURL(file);
  }
  async function saveAvatar() {
    if (!candidate || !profile) return; setSaving(true);
    const source = new Image(); source.src = candidate; await new Promise<void>((resolve, reject) => { source.onload = () => resolve(); source.onerror = () => reject(new Error("خواندن عکس ناموفق بود.")); });
    const canvas = document.createElement("canvas"); canvas.width = 640; canvas.height = 640; const context = canvas.getContext("2d"); if (!context) { setSaving(false); setStatus("آماده‌سازی عکس ناموفق بود."); return; }
    const cover = Math.max(canvas.width / source.width, canvas.height / source.height); const rotationCover = Math.abs(Math.cos(rotation * Math.PI / 180)) + Math.abs(Math.sin(rotation * Math.PI / 180)); const scale = cover * zoom * rotationCover; const width = source.width * scale; const height = source.height * scale;
    context.translate(canvas.width / 2 + pan.x * (canvas.width / 300), canvas.height / 2 + pan.y * (canvas.width / 300)); context.rotate(rotation * Math.PI / 180); context.drawImage(source, -width / 2, -height / 2, width, height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9)); if (!blob) { setSaving(false); setStatus("آماده‌سازی عکس ناموفق بود."); return; }
    const path = `${profile.id}/avatar-${Date.now()}.jpg`; const upload = await supabase.storage.from("finely-avatars").upload(path, blob, { contentType: "image/jpeg", upsert: true });
    if (upload.error) { setStatus(upload.error.message); setSaving(false); return; }
    const auth = await supabase.auth.updateUser({ data: { avatar_path: path } }); const signed = await supabase.storage.from("finely-avatars").createSignedUrl(path, 3600); const avatarUrl = signed.data?.signedUrl ?? null;
    if (auth.error) setStatus(auth.error.message); else { setProfile({ ...profile, avatarUrl }); setCandidate(null); setStatus("عکس پروفایل ذخیره شد."); window.dispatchEvent(new CustomEvent("finely:profile-updated", { detail: { displayName: profile.displayName, avatarUrl } })); }
    setSaving(false);
  }
  if (status === "loading") return <section className="panel-skeleton" aria-busy="true"><span className="panel-skeleton__line panel-skeleton__line--wide" /><span className="panel-skeleton__line" /><span className="panel-skeleton__line" /></section>;
  if (!profile) return <p className="form-message">{status}</p>;
  const inlineEditor = editor === "name" ? <div className="profile-inline-form"><label>نام نمایشی<AppInput value={name} onChange={(event) => setName(event.target.value)} /></label><AppButton type="button" disabled={saving} onClick={() => void saveName()}>ذخیره</AppButton></div> : editor === "password" ? <div className="profile-inline-form profile-password-form"><label>رمز عبور فعلی<AppInput dir="ltr" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></label><label>رمز عبور جدید<AppInput dir="ltr" type="password" autoComplete="new-password" minLength={6} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} placeholder="حداقل ۶ کاراکتر" /></label><label>تکرار رمز عبور جدید<AppInput dir="ltr" type="password" autoComplete="new-password" minLength={6} value={passwordConfirmation} onChange={(event) => setPasswordConfirmation(event.target.value)} /></label><AppButton type="button" disabled={saving} onClick={() => void savePassword()}>تغییر رمز</AppButton></div> : null;
  const cropBounds = (nextZoom = zoom) => { const baseWidth = sourceAspect >= 1 ? 300 * sourceAspect : 300; const baseHeight = sourceAspect >= 1 ? 300 : 300 / sourceAspect; return { x: Math.max(0, (baseWidth * nextZoom - 300) / 2), y: Math.max(0, (baseHeight * nextZoom - 300) / 2) }; };
  const clampPan = (next: { x: number; y: number }, nextZoom = zoom) => { const bounds = cropBounds(nextZoom); return { x: Math.max(-bounds.x, Math.min(bounds.x, next.x)), y: Math.max(-bounds.y, Math.min(bounds.y, next.y)) }; };
  const moveCrop = (event: PointerEvent<HTMLDivElement>) => { if (!dragStart.current) return; event.preventDefault(); setPan(clampPan({ x: dragStart.current.panX + event.clientX - dragStart.current.x, y: dragStart.current.panY + event.clientY - dragStart.current.y })); };
  const rotationCover = Math.abs(Math.cos(rotation * Math.PI / 180)) + Math.abs(Math.sin(rotation * Math.PI / 180));
  const changeZoom = (delta: number) => { const value = Math.max(1, Math.min(3, Number((zoom + delta).toFixed(2)))); setZoom(value); setPan((current) => clampPan(current, value)); };
  return <div className="profile-shell"><section className="profile-card"><div className="profile-card__head"><div><h2>هویت</h2><p>اطلاعاتی که در Finely نمایش داده می‌شود.</p></div></div><div className="profile-card__body"><div className="profile-identity"><div className="profile-avatar profile-avatar--large">{profile.avatarUrl ? <img src={profile.avatarUrl} alt="عکس پروفایل" /> : initials(profile.displayName)}</div><div><strong>{profile.displayName}</strong><p>آواتار مربع با گوشه‌های نرم</p></div><button className="profile-row__action" type="button" onClick={() => filePicker.current?.click()}>تغییر عکس</button><input ref={filePicker} hidden type="file" accept="image/png,image/jpeg,image/webp" onChange={chooseAvatar} /></div><div className="profile-row"><span className="profile-row__label">نام نمایشی</span><strong className="profile-row__value">{profile.displayName}</strong><button className="profile-row__action" type="button" onClick={() => beginEditor("name")}>ویرایش</button></div>{editor === "name" && inlineEditor}</div></section><section className="profile-card"><div className="profile-card__head"><div><h2>ورود و امنیت</h2><p>روش‌های ورود به حسابت را مدیریت کن.</p></div></div><div className="profile-card__body"><div className="profile-row"><span className="profile-row__label">ایمیل</span><strong className="profile-row__value" dir="ltr">{profile.email}</strong></div><div className="profile-row"><span className="profile-row__label">رمز عبور</span><strong className="profile-row__value">••••••••</strong><button className="profile-row__action" type="button" onClick={() => beginEditor("password")}>تغییر رمز</button></div>{editor === "password" && inlineEditor}</div></section>{status && <p className="form-message">{status}</p>}{candidate && <div className="profile-modal" role="dialog" aria-modal="true" aria-label="ویرایش عکس پروفایل"><div className="profile-modal__panel"><header className="avatar-editor__head"><div><h2>ویرایش عکس</h2><p>برای جابه‌جایی، خود عکس را بکش.</p></div><button type="button" className="profile-modal__cancel" onClick={() => setCandidate(null)} aria-label="بستن">×</button></header><div className="avatar-crop" onPointerDown={(event) => { event.preventDefault(); event.currentTarget.setPointerCapture(event.pointerId); dragStart.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y }; }} onPointerMove={moveCrop} onPointerUp={() => { dragStart.current = null; }} onPointerCancel={() => { dragStart.current = null; }} style={{ "--crop-scale": zoom, "--crop-rotate": `${rotation}deg`, "--crop-x": `${pan.x}px`, "--crop-y": `${pan.y}px`, "--crop-rotation-cover": rotationCover } as CSSProperties}><img draggable={false} src={candidate} alt="پیش‌نمایش عکس پروفایل" /></div><div className="avatar-editor-toolbar"><div><button type="button" aria-label="کوچک‌نمایی" onClick={() => changeZoom(-0.15)} disabled={zoom <= 1}>−</button><span>بزرگ‌نمایی</span><button type="button" aria-label="بزرگ‌نمایی" onClick={() => changeZoom(0.15)} disabled={zoom >= 3}>+</button></div><button type="button" onClick={() => setRotation((current) => (current + 90) % 360)}>↻ چرخش</button></div><div className="profile-modal__actions"><button className="profile-modal__cancel" type="button" onClick={() => setCandidate(null)}>انصراف</button><AppButton type="button" disabled={saving} onClick={() => void saveAvatar()}>{saving ? "در حال ذخیره…" : "استفاده از این عکس"}</AppButton></div></div></div>}</div>;
}
