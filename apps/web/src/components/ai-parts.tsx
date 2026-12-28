"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { BrandMark } from "@/components/brand-logo";
import { useCurrency } from "@/components/currency-provider";
import { Dialog } from "@/components/panel";
import { AppButton } from "@/components/ui-controls";
import { askAi, loadAiConfig, type AiConfig } from "@/lib/ai";
import { errorMessage } from "@/lib/errors";
import { useQuery } from "@/lib/hooks";

export const useAiConfig = () => useQuery(loadAiConfig).data;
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

export type AiQuestion = { purpose: string; title: string; system: (config: AiConfig) => string; input: string };
/** Shows exactly what will be sent before anything leaves the browser, then streams the answer. */
export function AskAiDialog({ question, onClose }: { question: AiQuestion; onClose: () => void }) {
  const config = useAiConfig(); const [text, setText] = useState(""); const [state, setState] = useState<"ready" | "busy" | "done">("ready"); const [error, setError] = useState(""); const abort = useRef<AbortController | null>(null);
  useEffect(() => () => abort.current?.abort(), []);
  async function ask() {
    const control = abort.current = new AbortController(); setState("busy"); setError(""); setText("");
    try { setText(await askAi(question.purpose, question.system(config!), question.input, setText, control.signal)); setState("done"); }
    catch (reason) { if (!control.signal.aborted) { setError(errorMessage(reason)); setState("ready"); } }
  }
  return <Dialog title={question.title} onClose={onClose}>
    {config === null ? <ConnectHint /> : <>
      {state === "ready" && <><p className="hint">فقط متن زیر برای سرویس خودت فرستاده می‌شود.</p><pre className="sent" dir="auto" tabIndex={0}>{question.input}</pre></>}
      {state === "busy" && !text && <Thinking />}{text && <Markdown text={text} />}
      {error && <p className="message is-error" role="alert">{error}</p>}
      {state !== "busy" && <footer className="form__footer"><AppButton icon="sparkle" variant={state === "done" ? "soft" : "primary"} disabled={!config} onClick={() => void ask()}>{state === "done" ? "دوباره بپرس" : "بپرس"}</AppButton></footer>}</>}
  </Dialog>;
}
export function ConnectHint() { return <div className="empty"><BrandMark size={56} /><h3>اول یک سرویس هوش مصنوعی وصل کن</h3><p>با کلید خودت کار می‌کند و کلید فقط در همین مرورگر می‌ماند.</p><Link className="button button--primary" href="/app/insights">وصل کردن</Link></div>; }

/** A card button that opens the dialog; the input is only built when asked for. */
export function AskAiButton({ label, build, variant = "soft" }: { label: string; build: () => AiQuestion; variant?: "soft" | "ghost" }) {
  const [question, setQuestion] = useState<AiQuestion | null>(null);
  return <><AppButton type="button" variant={variant} icon="sparkle" onClick={() => setQuestion(build())}>{label}</AppButton>{question && <AskAiDialog question={question} onClose={() => setQuestion(null)} />}</>;
}
