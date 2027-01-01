import { Icon, type IconName } from "@/components/icons";

const WAVE = "M0 6 Q 15 0 30 6 T 60 6 T 90 6 T 120 6 V 12 H 0 Z";
/** A jar that fills up with what was saved. `value` is a percentage. */
export function Vessel({ value, color, icon, size = "normal" }: { value: number; color: string; icon: IconName; size?: "small" | "normal" | "large" }) {
  const level = Math.max(0, Math.min(100, value));
  return <span className={`vessel is-${size}${level >= 100 ? " is-full" : ""}`} style={{ "--tone": color, "--level": `${level}%` } as React.CSSProperties} aria-hidden><span>
    {level > 0 && <i className="vessel__water">{level < 100 && size !== "small" && <><svg viewBox="0 0 120 12" preserveAspectRatio="none"><path d={WAVE} /></svg><svg viewBox="0 0 120 12" preserveAspectRatio="none"><path d={WAVE} /></svg></>}</i>}
    <Icon name={icon} size={{ small: 18, normal: 30, large: 54 }[size]} /></span></span>;
}

const COLORS = ["#ffd166", "#4b93ff", "#ff7a8a", "#4cc38a", "#b58cff"];
/** Paper falling down once. The places are fixed, so that drawing it twice gives the same. */
export function Confetti() {
  return <span className="confetti" aria-hidden>{Array.from({ length: 36 }, (_, index) => <i key={index} style={{ left: `${index * 37 % 100}%`, background: COLORS[index % 5], animationDelay: `${index * 53 % 70 / 100}s`, "--drift": `${index * 29 % 90 - 45}px`, "--turn": `${(index % 2 ? -1 : 1) * (300 + index * 47 % 400)}deg` } as React.CSSProperties} />)}</span>;
}
