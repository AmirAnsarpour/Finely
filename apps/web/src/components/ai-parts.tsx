"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { BrandMark } from "@/components/brand-logo";
import { useCurrency } from "@/components/currency-provider";
import { Dialog } from "@/components/panel";
import { AppButton } from "@/components/ui-controls";
import { askAi, loadAiState } from "@/lib/ai";
import { errorMessage } from "@/lib/errors";
import { useQuery } from "@/lib/hooks";

export const useAiState = () => useQuery(loadAiState).data;
/** Whether to offer the helpers: the admin has connected a service, and this person has not turned them off. */
export function useAi() { const state = useAiState(); const { ai } = useCurrency(); return Boolean(state?.on && ai); }
export function useUnits() { const { label, toInput, calendar } = useCurrency(); return { label, toInput, calendar }; }

const inline = (text: string): ReactNode[] => text.split(/\*\*(.+?)\*\*/g).map((part, index) => index % 2 ? <strong key={index}>{part}</strong> : part);
/** Renders only headings, bullets and bold as React text, so a model's reply can never inject markup. */
export function Markdown({ text }: { text: string }) {
  const blocks: ReactNode[] = []; let bullets: ReactNode[] = [];
  const flush = () => { if (bullets.length) { blocks.push(<ul key={blocks.length}>{bullets}</ul>); bullets = []; } };
  text.split("\n").forEach((raw, index) => {
    const line = raw.trim(); const bullet = /^[-*•]\s+(.*)/.exec(line); const heading = /^#{1,6}\s+(.*)/.exec(line);
    if (bullet) { bullets.push(<li key={index}>{inline(bullet[1])}</li>); return; }
    flush(); if (heading) blocks.push(<h3 key={blocks.length}>{inline(heading[1])}</h3>); else if (line) blocks.push(<p key={blocks.length}>{inline(line)}</p>);
  });
  flush();
  return <div className="markdown" dir="auto">{blocks}</div>;
}
export function Thinking({ label = "در حال فکر کردن…" }: { label?: string }) { return <p className="thinking" role="status"><BrandMark size={28} thinking />{label}</p>; }

export type AiQuestion = { task: "category" | "debts" | "goals"; id?: string; title: string; /** What will be sent, in words. */ sends: string };
/** Says what will be sent before anything is, then shows the answer. */
export function AskAiDialog({ question, onClose }: { question: AiQuestion; onClose: () => void }) {
  const [text, setText] = useState(""); const [state, setState] = useState<"ready" | "busy" | "done">("ready"); const [error, setError] = useState(""); const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  async function ask() {
    const control = abort.current = new AbortController(); setState("busy"); setError("");
    try { const answer = await askAi(question.task, question.id ? { id: question.id } : {}, control.signal); if (control.signal.aborted) return; setText(answer.text); setState("done"); }
    catch (reason) { if (!control.signal.aborted) { setError(errorMessage(reason)); setState("ready"); } }
  }
  return <Dialog title={question.title} onClose={onClose}>
    {state === "ready" && <p className="hint">برای هوش مصنوعی فقط این فرستاده می‌شود: {question.sends}</p>}
    {state === "busy" && <Thinking />}{state === "done" && <Markdown text={text} />}
    {error && <p className="message is-error" role="alert">{error}</p>}
    {state !== "busy" && <footer className="form__footer"><AppButton icon="sparkle" variant={state === "done" ? "soft" : "primary"} onClick={() => void ask()}>{state === "done" ? "دوباره بپرس" : "بپرس"}</AppButton></footer>}
  </Dialog>;
}

/** Opens the dialog. Not there at all while the helpers are off. */
export function AskAiButton({ label, question, variant = "soft" }: { label: string; question: AiQuestion; variant?: "soft" | "ghost" }) {
  const [open, setOpen] = useState(false); const on = useAi(); if (!on) return null;
  return <><AppButton type="button" variant={variant} icon="sparkle" onClick={() => setOpen(true)}>{label}</AppButton>{open && <AskAiDialog question={question} onClose={() => setOpen(false)} />}</>;
}
