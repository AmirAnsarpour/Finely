"use client";

import { useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ChangeEvent, type InputHTMLAttributes, type KeyboardEvent, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { usePopover } from "@/lib/hooks";

/** Persian and Arabic keyboards both type non-ASCII digits. */
export const toLatinDigits = (input: string) => input.replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0)).replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660));
const MOST = 14;
const grouped = new Intl.NumberFormat("fa-IR");

export function AppInput({ className = "", autoFocus, ...props }: InputHTMLAttributes<HTMLInputElement>) {
  return <input {...props} data-autofocus={autoFocus || undefined} className={`input ${className}`.trim()} />;
}

const DIGIT = /[0-9۰-۹٠-٩]/g; const ANY = /[^]/g;
/** What is typed gets rewritten (grouped, in Persian digits), which would throw the caret to the end. It goes back to where it was, counted from the end in the characters that stay. */
function useCaret(shown: string, stays: RegExp) {
  const ref = useRef<HTMLInputElement>(null); const after = useRef<number | null>(null); const [, redraw] = useState(0);
  useLayoutEffect(() => {
    const input = ref.current!; const left = after.current; after.current = null; if (left === null || document.activeElement !== input) return;
    let at = shown.length; for (let passed = 0; at > 0 && passed < left; at--) if (shown[at - 1].match(stays)) passed++;
    input.setSelectionRange(at, at);
  });
  /** How many of those characters are behind the caret now. Draws again even when the value stays the same, because the browser has already changed the text. */
  const hold = (input: HTMLInputElement, less = 0) => { const count = (input.value.slice(input.selectionEnd ?? input.value.length).match(stays)?.length ?? 0) - less; after.current = count; redraw((times) => times + 1); return count; };
  return { ref, hold };
}

/** Shows Persian grouped digits; reports plain Latin digits. */
export function AppAmountInput({ value, onValueChange, className = "", autoFocus, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onValueChange: (value: string) => void }) {
  const shown = value ? grouped.format(Number(value)) : ""; const { ref, hold } = useCaret(shown, DIGIT);
  function change(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget; const after = hold(input); const next = toLatinDigits(input.value).replace(/[^0-9]/g, ""); const kind = (event.nativeEvent as InputEvent).inputType; const at = next.length - after;
    // Only a separator was deleted, so the digit beside it goes instead.
    if (next === value && kind === "deleteContentBackward") return onValueChange(value.slice(0, Math.max(0, at - 1)) + value.slice(at));
    if (next === value && kind === "deleteContentForward") { hold(input, 1); return onValueChange(value.slice(0, at) + value.slice(at + 1)); }
    // When it is full, a digit in the middle must not push out the last one.
    onValueChange(next.length > MOST && after ? value : next.slice(0, MOST));
  }
  return <input {...props} ref={ref} data-autofocus={autoFocus || undefined} dir="ltr" inputMode="numeric" value={shown} onChange={change} className={`input input--number ${className}`.trim()} />;
}

/** Decimal quantity such as 0.0125; shows Persian digits, reports Latin ones. */
export function AppQuantityInput({ value, onValueChange, ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "value" | "onChange"> & { value: string; onValueChange: (value: string) => void }) {
  const shown = value.replace(/\d/g, (digit) => String.fromCharCode(0x6f0 + Number(digit))); const { ref, hold } = useCaret(shown, ANY);
  return <input {...props} ref={ref} dir="ltr" inputMode="decimal" className="input input--number" value={shown} onChange={(event) => { hold(event.currentTarget); const next = toLatinDigits(event.currentTarget.value).replace(/[٫,/]/g, "."); if (/^\d{0,12}(\.\d{0,8})?$/.test(next)) onValueChange(next); }} />;
}

export function AppButton({ variant = "primary", icon, className = "", children, ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "soft" | "ghost" | "danger"; icon?: IconName }) {
  return <button {...props} className={`button button--${variant} ${className}`.trim()}>{icon && <Icon name={icon} size={18} />}{children}</button>;
}

export type SelectOption = { value: string; label: string };
/** Our own list instead of the system menu, so it looks the same in every theme and browser. Focus stays on the button; the list is a popover, so no dialog or card can cut it off. */
export function AppSelect({ value, onValueChange, options, placeholder = "انتخاب کن", name, disabled, "aria-label": ariaLabel }: { value: string; onValueChange: (value: string) => void; options: SelectOption[]; placeholder?: string; name?: string; disabled?: boolean; "aria-label"?: string }) {
  const id = useId(); const button = useRef<HTMLButtonElement>(null); const list = useRef<HTMLDivElement>(null); const typed = useRef({ text: "", at: 0 });
  const [open, setOpen] = useState(false); const chosen = options.findIndex((option) => option.value === value); const [active, setActive] = useState(0);
  const show = () => { setActive(Math.max(0, chosen)); setOpen(true); };
  const pick = (index: number) => { setOpen(false); if (options[index] && options[index].value !== value) onValueChange(options[index].value); };

  usePopover(open, button, list, () => setOpen(false), true);
  useLayoutEffect(() => { if (open) list.current?.children[active]?.scrollIntoView({ block: "nearest" }); }, [open, active]);

  function press(event: KeyboardEvent) {
    const { key } = event; if (event.nativeEvent.isComposing || event.metaKey || event.ctrlKey || event.altKey) return;
    const last = options.length - 1; const move = { ArrowDown: Math.min(last, active + 1), ArrowUp: Math.max(0, active - 1), Home: 0, End: last }[key];
    if (move !== undefined) { event.preventDefault(); if (open) setActive(move); else show(); }
    else if (key === "Enter" || (key === " " && event.timeStamp - typed.current.at > 700)) { event.preventDefault(); if (open) pick(active); else show(); }
    else if (key.length === 1) {
      event.preventDefault(); typed.current = { text: event.timeStamp - typed.current.at > 700 ? key : typed.current.text + key, at: event.timeStamp };
      const found = options.findIndex((option) => option.label.toLocaleLowerCase("fa").startsWith(typed.current.text.toLocaleLowerCase("fa"))); if (!open) show(); if (found >= 0) setActive(found);
    }
  }
  return <span className="select">
    <button ref={button} type="button" role="combobox" className="input" disabled={disabled} aria-label={ariaLabel} aria-haspopup="listbox" aria-expanded={open} aria-controls={open ? id : undefined} aria-activedescendant={open ? `${id}-${active}` : undefined} onKeyDown={press} onBlur={() => setOpen(false)} onClick={(event) => { event.currentTarget.focus(); if (open) setOpen(false); else show(); }}><span className={chosen < 0 ? "is-muted" : undefined}>{options[chosen]?.label ?? placeholder}</span><Icon name="chevron" size={16} /></button>
    {name && <input type="hidden" name={name} value={value} />}
    {/* Preventing the default keeps focus on the button, and stops a surrounding label from pressing it again. */}
    {open && <div ref={list} id={id} popover="manual" role="listbox" className="select__list" onMouseDown={(event) => event.preventDefault()} onClick={(event) => event.preventDefault()}>{options.map((option, index) => <div key={option.value} id={`${id}-${index}`} role="option" aria-selected={index === chosen} className={index === active ? "is-active" : undefined} onPointerMove={() => setActive(index)} onClick={() => pick(index)}><span>{option.label}</span>{index === chosen && <Icon name="check" size={16} />}</div>)}</div>}
  </span>;
}

export function Segmented<T extends string>({ value, onChange, options, label }: { value: T; onChange: (value: T) => void; options: readonly (readonly [T, string])[]; label: string }) {
  const box = useRef<HTMLDivElement>(null); const thumb = useRef<HTMLElement>(null);
  // The light patch slides from one choice to the other. It is put in place without moving on the first sight and when the width changes.
  useLayoutEffect(() => {
    const place = (still: boolean) => {
      const group = box.current; const chosen = group?.querySelector<HTMLElement>("[aria-pressed=true]"); if (!group || !chosen?.offsetWidth) return;
      if (still) delete group.dataset.placed; Object.assign(thumb.current!.style, { width: `${chosen.offsetWidth}px`, height: `${chosen.offsetHeight}px`, translate: `${chosen.offsetLeft}px ${chosen.offsetTop}px` });
      if (still) { void group.offsetWidth; group.dataset.placed = ""; }
    };
    place(box.current!.dataset.placed === undefined); let first = true; const size = new ResizeObserver(() => { if (!first) place(true); first = false; }); size.observe(box.current!); return () => size.disconnect();
  }, [value, options.length]);
  return <div ref={box} className="segmented" role="group" aria-label={label} /* An open keyboard stays, instead of closing under the finger and moving everything. */ onMouseDown={(event) => { if (document.activeElement?.matches("input, textarea")) event.preventDefault(); }}><i ref={thumb} aria-hidden />{options.map(([key, text]) => <button type="button" key={key} aria-pressed={key === value} onClick={() => onChange(key)}>{text}</button>)}</div>;
}

const COLORS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647", "#8a93a3"];
export function AppColorPicker({ value, onValueChange }: { value: string; onValueChange: (value: string) => void }) {
  return <div className="colors" role="group" aria-label="رنگ">
    {COLORS.map((color) => <button key={color} type="button" aria-label={`رنگ ${color}`} aria-pressed={color === value} style={{ backgroundColor: color }} onClick={() => onValueChange(color)} />)}
    <input type="color" aria-label="رنگ دلخواه" title="رنگ دلخواه" value={value} onChange={(event) => onValueChange(event.target.value)} />
  </div>;
}

export function AppIconPicker({ value, onValueChange, options, color }: { value: IconName; onValueChange: (value: IconName) => void; options: IconName[]; color: string }) {
  return <div className="icon-grid" role="group" aria-label="آیکون" style={{ "--badge": color } as React.CSSProperties}>{options.map((name) => <button key={name} type="button" aria-label={`آیکون ${name}`} aria-pressed={name === value} onClick={() => onValueChange(name)}><Icon name={name} size={19} /></button>)}</div>;
}

/** Free tags: Enter or a comma adds one, and tags used before are offered. */
export function TagInput({ value, onChange, known }: { value: string[]; onChange: (tags: string[]) => void; known: string[] }) {
  const [draft, setDraft] = useState(""); const list = useId();
  const add = (text: string) => { const names = text.split(/[,،]/).map((item) => item.trim().replace(/^#/, "").slice(0, 40)).filter(Boolean); if (names.length) onChange([...new Set([...value, ...names])].slice(0, 20)); setDraft(""); };
  return <div className="tag-input">
    {value.map((tag) => <button type="button" className="chip" key={tag} aria-label={`برداشتن برچسب ${tag}`} onClick={() => onChange(value.filter((item) => item !== tag))}>{tag}<Icon name="close" size={12} /></button>)}
    <input aria-label="برچسب‌ها" list={list} value={draft} placeholder={value.length ? "" : "مثلاً سفر، کار"} onChange={(event) => { const text = event.target.value; if (/[,،]/.test(text)) add(text); else setDraft(text); }} onKeyDown={(event) => { if (event.nativeEvent.isComposing) return; if (event.key === "Enter" && draft.trim()) { event.preventDefault(); add(draft); } else if (event.key === "Backspace" && !draft && value.length) onChange(value.slice(0, -1)); }} onBlur={() => add(draft)} />
    <datalist id={list}>{known.filter((tag) => !value.includes(tag)).map((tag) => <option key={tag} value={tag} />)}</datalist>
  </div>;
}

export function Field({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return <label className={`field${wide ? " field--wide" : ""}`}><span>{label}</span>{children}</label>;
}

/** Asks once more in place, instead of a browser confirm box. */
export function DeleteButton({ onDelete, disabled, label = "حذف", confirmLabel = "مطمئنی؟ حذف کن", undoable }: { /** The deletion can be taken back, so nothing is asked. */ undoable?: boolean; onDelete: () => void; disabled?: boolean; label?: string; confirmLabel?: string }) {
  const [armed, setArmed] = useState(false);
  return <AppButton type="button" variant={armed ? "danger" : "ghost"} className="button--delete" disabled={disabled} onBlur={() => setArmed(false)} onClick={() => { if (armed || undoable) onDelete(); else setArmed(true); }}>{armed ? confirmLabel : label}</AppButton>;
}
