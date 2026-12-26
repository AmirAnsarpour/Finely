"use client";
/* eslint-disable jsx-a11y/role-has-required-aria-props */

import { useEffect, useId, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type PointerEvent } from "react";

export function AppInput({ className = "", inputMode, onChange, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  const numeric = inputMode === "numeric";
  return <input {...props} inputMode={inputMode} onChange={(event) => { if (numeric) { const digits = event.currentTarget.value.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))).replace(/[^0-9]/g, ""); event.currentTarget.value = digits; } onChange?.(event); }} className={`app-input ${className}`.trim()} />;
}

export function AppAmountInput({ className = "", value, onValueChange, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onValueChange: (value: string) => void }) {
  const digits = (input: string) => input.replace(/[۰-۹]/g, (digit) => String("۰۱۲۳۴۵۶۷۸۹".indexOf(digit))).replace(/[^0-9]/g, "");
  const display = value ? new Intl.NumberFormat("en-US").format(Number(digits(value))) : "";
  return <input {...props} value={display} inputMode="numeric" onChange={(event) => onValueChange(digits(event.currentTarget.value))} className={`app-input ${className}`.trim()} />;
}

export function AppButton({ className = "", ...props }: ButtonHTMLAttributes<HTMLButtonElement>) {
  return <button {...props} className={`app-button ${className}`.trim()} />;
}

export type SelectOption = { value: string; label: string; disabled?: boolean };

export function AppSelect({ value, onValueChange, options, name, placeholder = "انتخاب کن", disabled = false }: { value: string; onValueChange: (value: string) => void; options: SelectOption[]; name?: string; placeholder?: string; disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const listboxId = useId();
  useEffect(() => { const close = (event: Event) => { if ((event as CustomEvent<string>).detail !== listboxId) setOpen(false); }; window.addEventListener("finely:control-open", close); return () => window.removeEventListener("finely:control-open", close); }, [listboxId]);
  const selected = options.find((option) => option.value === value);
  return <div className="app-select">
    {name && <input type="hidden" name={name} value={value} />}
    <button type="button" className="app-select__trigger" disabled={disabled} aria-haspopup="listbox" aria-expanded={open} aria-controls={listboxId} onClick={() => setOpen((state) => { if (!state) window.dispatchEvent(new CustomEvent("finely:control-open", { detail: listboxId })); return !state; })}>
      <span>{selected?.label ?? placeholder}</span><span className="app-select__chevron" aria-hidden>⌄</span>
    </button>
    {open && <div id={listboxId} className="app-select__options" role="listbox" aria-label={placeholder}>
      {options.map((option) => <button type="button" role="option" aria-selected={option.value === value} disabled={option.disabled} className={option.value === value ? "is-selected" : ""} key={option.value} onClick={() => { onValueChange(option.value); setOpen(false); }}>{option.label}</button>)}
    </div>}
  </div>;
}

const colors = ["#002bff", "#14804a", "#b42318", "#a15c00", "#6d28d9", "#db2777", "#1c1917"];

function hexToHsl(hex: string) {
  const value = hex.replace("#", "");
  if (!/^[0-9a-fA-F]{6}$/.test(value)) return { h: 225, s: 100, l: 50 };
  const [r, g, b] = [0, 2, 4].map((index) => Number.parseInt(value.slice(index, index + 2), 16) / 255);
  const max = Math.max(r, g, b); const min = Math.min(r, g, b); const delta = max - min;
  let h = 0; if (delta) h = max === r ? 60 * (((g - b) / delta) % 6) : max === g ? 60 * ((b - r) / delta + 2) : 60 * ((r - g) / delta + 4);
  const l = (max + min) / 2; const s = delta ? delta / (1 - Math.abs(2 * l - 1)) : 0;
  return { h: Math.round((h + 360) % 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}
function hslToHex(h: number, s: number, l: number) {
  const saturation = s / 100; const lightness = l / 100; const c = (1 - Math.abs(2 * lightness - 1)) * saturation; const x = c * (1 - Math.abs((h / 60) % 2 - 1)); const m = lightness - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return `#${[r, g, b].map((channel) => Math.round((channel + m) * 255).toString(16).padStart(2, "0")).join("")}`;
}
export function AppColorPicker({ value, onValueChange }: { value: string; onValueChange: (value: string) => void }) {
  const [open, setOpen] = useState(false);
  const pickerId = useId();
  const hsl = hexToHsl(value);
  const setHsl = (next: Partial<typeof hsl>) => onValueChange(hslToHex(next.h ?? hsl.h, next.s ?? hsl.s, next.l ?? hsl.l));
  const chooseColor = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); const clamp = (number: number) => Math.min(100, Math.max(0, number)); setHsl({ s: Math.round(clamp(((event.clientX - box.left) / box.width) * 100)), l: Math.round(clamp((1 - (event.clientY - box.top) / box.height) * 100)) }); };
  const chooseHue = (event: PointerEvent<HTMLDivElement>) => { const box = event.currentTarget.getBoundingClientRect(); setHsl({ h: Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * 360) }); };
  useEffect(() => { const close = (event: Event) => { if ((event as CustomEvent<string>).detail !== pickerId) setOpen(false); }; window.addEventListener("finely:control-open", close); return () => window.removeEventListener("finely:control-open", close); }, [pickerId]);
  return <div className="app-color-picker"><button className="app-color-picker__trigger" type="button" aria-label="انتخاب رنگ" aria-expanded={open} onClick={() => setOpen((state) => { if (!state) window.dispatchEvent(new CustomEvent("finely:control-open", { detail: pickerId })); return !state; })}><span style={{ backgroundColor: value }} /><b>انتخاب رنگ</b><i aria-hidden>⌄</i></button>{open && <div className="app-color-picker__palette" role="dialog" aria-label="انتخاب رنگ"><div className="app-color-picker__field" role="slider" aria-label="انتخاب رنگ" aria-valuetext={value} tabIndex={0} style={{ background: `linear-gradient(to top, #000, transparent), linear-gradient(to right, #fff, hsl(${hsl.h} 100% 50%))` }} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); chooseColor(event); }} onPointerMove={(event) => { if (event.buttons) chooseColor(event); }}><span style={{ left: `${hsl.s}%`, top: `${100 - hsl.l}%` }} /></div><div className="app-color-picker__hue" role="slider" aria-label="طیف رنگ" tabIndex={0} onPointerDown={(event) => { event.currentTarget.setPointerCapture(event.pointerId); chooseHue(event); }} onPointerMove={(event) => { if (event.buttons) chooseHue(event); }}><span style={{ left: `${hsl.h / 3.6}%` }} /></div><div className="app-color-picker__swatches" role="listbox">{colors.map((color) => <button key={color} type="button" role="option" aria-label={color} aria-selected={color === value} className={color === value ? "is-selected" : ""} style={{ backgroundColor: color }} onClick={() => onValueChange(color)} />)}</div><div className="app-color-picker__footer"><span style={{ backgroundColor: value }} /><AppButton type="button" onClick={() => setOpen(false)}>تأیید</AppButton></div></div>}</div>;
}
