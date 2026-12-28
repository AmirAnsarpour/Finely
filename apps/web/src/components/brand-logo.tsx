"use client";

import { useId, type PointerEvent } from "react";

/** The mark from icon.svg drawn inline, so its three bars can grow in one after another. */
export function BrandMark({ size = 34, thinking }: { size?: number; thinking?: boolean }) {
  const fill = useId();
  return <svg className={`mark${thinking ? " is-thinking" : ""}`} width={size} height={size} viewBox="0 0 64 64" aria-hidden>
    <defs><linearGradient id={fill} x1="0" y1="0" x2="1" y2="1"><stop stopColor="#4c93fb" /><stop offset="1" stopColor="#1a48a8" /></linearGradient></defs>
    <rect width="64" height="64" rx="20" fill={`url(#${fill})`} />
    <path d="M18 25a12 12 0 0 1 12-12h16a2 2 0 0 1 2 2 12 12 0 0 1-12 12H20a2 2 0 0 1-2-2z" fill="#fff" />
    <path d="M20 30h18a2 2 0 0 1 2 2 11 11 0 0 1-11 11h-9a2 2 0 0 1-2-2v-9a2 2 0 0 1 2-2z" fill="#dce8ff" />
    <path d="M20 46h8a2 2 0 0 1 2 2 6 6 0 0 1-6 6h-4a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2z" fill="#ffb27a" />
  </svg>;
}
/** Played from script, not from a :hover rule: a rule stops half way and restarts the entrance when the pointer leaves. This always runs to its end. */
function replay({ currentTarget }: PointerEvent<HTMLElement>) {
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const bars = [...currentTarget.querySelectorAll(".mark path")];
  if (bars.some((bar) => bar.getAnimations().some((item) => item.playState === "running"))) return;
  bars.forEach((bar, index) => bar.animate([{ transform: "none" }, { transform: "scaleX(.35)", offset: .35 }, { transform: "scaleX(1.05)", offset: .75 }, { transform: "none" }], { duration: 700, delay: index * 80, easing: "cubic-bezier(.4, 0, .3, 1)" }));
}
export function BrandLogo() { return <span className="brand" onPointerEnter={replay}><BrandMark /><span>Finely</span></span>; }
