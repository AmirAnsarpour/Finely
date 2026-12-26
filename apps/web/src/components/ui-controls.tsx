"use client";

import { useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";

/** Persian and Arabic keyboards both type non-ASCII digits. */
export const toLatinDigits = (input: string) => input.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660));
const onlyDigits = (input: string) => toLatinDigits(input).replace(/[^0-9]/g, "").slice(0, 14);
const grouped = new Intl.NumberFormat("fa-IR");

export function AppInput({ className = "", autoFocus, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} data-autofocus={autoFocus || undefined} className={`input ${className}`.trim()} />;
}

/** Shows Persian grouped digits; reports plain Latin digits. */
export function AppAmountInput({ value, onValueChange, className = "", autoFocus, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onValueChange: (value: string) => void }) {
  return <input {...props} data-autofocus={autoFocus || undefined} dir="ltr" inputMode="numeric" value={value ? grouped.format(Number(value)) : ""} onChange={(event) => onValueChange(onlyDigits(event.currentTarget.value))} className={`input input--number ${className}`.trim()} />;
}

/** Decimal quantity such as 0.0125; shows Persian digits, reports Latin ones. */
export function AppQuantityInput({ value, onValueChange, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onValueChange: (value: string) => void }) {
  return <input {...props} dir="ltr" inputMode="decimal" className="input input--number" value={value.replace(/\d/g, (digit) => String.fromCharCode(0x6f0 + Number(digit)))} onChange={(event) => { const next = toLatinDigits(event.currentTarget.value).replace(/[٫,/]/g, "."); if (/^\d{0,12}(\.\d{0,8})?$/.test(next)) onValueChange(next); }} />;
}

export function AppButton({ variant = "primary", icon, className = "", children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "soft" | "ghost" | "danger"; icon?: IconName }) {
  return <button {...props} className={`button button--${variant} ${className}`.trim()}>{icon && <Icon name={icon} size={18} />}{children}</button>;
}

export type SelectOption = { value: string; label: string };
export function AppSelect({ value, onValueChange, options, placeholder = "انتخاب کن", ...props }: { value: string; onValueChange: (value: string) => void; options: SelectOption[]; placeholder?: string; name?: string; disabled?: boolean; required?: boolean; "aria-label"?: string }) {
  return <span className="select"><select {...props} className="input" value={value} onChange={(event) => onValueChange(event.target.value)}>
    {!options.some((option) => option.value === value) && <option value="" disabled>{placeholder}</option>}
    {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
  </select><Icon name="chevron" size={16} /></span>;
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: readonly (readonly [T, string])[]; label: string }) {
  return <div className="segmented" role="group" aria-label={label}>{options.map(([key, text]) => <button type="button" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}</div>;
}

const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647", "#8a93a3"];
export function AppColorPicker({ value, onValueChange }: { value: string; onValueChange: (value: string) => void }) {
  return <div className="colors" role="group" aria-label="رنگ">
    {COLORS.map((color) => <button key={color} type="button" aria-label={`رنگ ${color}`} aria-pressed={color === value} style={{ backgroundColor: color }} onClick={() => onValueChange(color)} />)}
    <input type="color" aria-label="رنگ دلخواه" title="رنگ دلخواه" value={value} onChange={(event) => onValueChange(event.target.value)} />
  </div>;
}

export function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return <label className={`field${wide ? " field--wide" : ""}`}><span>{label}</span>{children}</label>;
}

/** Asks once more in place, instead of a browser confirm box. */
export function DeleteButton({ onDelete, disabled, label = "حذف", confirmLabel = "مطمئنی؟ حذف کن" }: { onDelete: () => void; disabled?: boolean; label?: string; confirmLabel?: string }) {
  const [armed, setArmed] = useState(false);
  return <AppButton type="button" variant={armed ? "danger" : "ghost"} className="button--delete" disabled={disabled} onBlur={() => setArmed(false)} onClick={() => { if (armed) onDelete(); else setArmed(true); }}>{armed ? confirmLabel : label}</AppButton>;
}
