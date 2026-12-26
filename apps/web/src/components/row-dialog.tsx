"use client";

import { type ReactNode, useEffect } from "react";

export function RowDialog({ title, children, onClose }: { title: string; children: ReactNode; onClose: () => void }) {
  useEffect(() => { const close = (event: KeyboardEvent) => { if (event.key === "Escape") onClose(); }; window.addEventListener("keydown", close); return () => window.removeEventListener("keydown", close); }, [onClose]);
  return <div className="row-dialog" role="dialog" aria-modal="true" aria-label={title} onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="row-dialog__panel"><header><h2>{title}</h2><button type="button" aria-label="بستن" onClick={onClose}>×</button></header>{children}</section></div>;
}

export function DialogActions({ children }: { children: ReactNode }) {
  return <div className="row-dialog__actions">{children}</div>;
}
