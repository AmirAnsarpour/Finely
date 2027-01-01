import { iconPath, type IconName } from "@/components/icons";

/** What the picture of a month tells. Amounts are words already, and only there when the person wants them on it. */
export type MonthCard = {
  title: string; /** "12٪ less than Azar", when there is a month to compare with. */ change?: string;
  top: { name: string; icon: IconName; color: string; share: number; amount?: string }[];
  facts: { label: string; value: string }[];
};
export const CARD_SIZE = { width: 1080, height: 1920 };
const percent = new Intl.NumberFormat("fa-IR", { maximumFractionDigits: 0 });

/** Draws the picture, in the size of a story. */
export async function drawMonth(canvas: HTMLCanvasElement, card: MonthCard) {
  const family = getComputedStyle(document.body).fontFamily; await Promise.all([500, 700, 800].map((weight) => document.fonts.load(`${weight} 60px ${family}`, "دی ۱۴۰۵").catch(() => [])));
  const { width, height } = CARD_SIZE; canvas.width = width; canvas.height = height; const ctx = canvas.getContext("2d")!; const right = width - 90; ctx.direction = "rtl";
  const text = (value: string, x: number, y: number, size: number, { weight = 700, color = "#fff", align = "right" as CanvasTextAlign, room = width - 180 } = {}) => {
    ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "alphabetic"; ctx.font = `${weight} ${size}px ${family}`; const wide = ctx.measureText(value).width; if (wide > room) ctx.font = `${weight} ${Math.floor(size * room / wide)}px ${family}`; ctx.fillText(value, x, y);
  };
  const panel = (x: number, y: number, w: number, h: number, r: number, fill: string) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fill(); };
  const sky = ctx.createLinearGradient(width, 0, 0, height); sky.addColorStop(0, "#2f6be8"); sky.addColorStop(.5, "#1d3f9c"); sky.addColorStop(1, "#151d4a"); ctx.fillStyle = sky; ctx.fillRect(0, 0, width, height);
  for (const [x, y, r] of [[100, 210, 420], [1010, 1030, 360], [180, 1800, 480]]) { ctx.fillStyle = "rgb(255 255 255 / .05)"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.fill(); }

  text("ماهی که گذشت", right, 190, 44, { weight: 500, color: "#c9d9ff" }); text(card.title, right, 310, 104, { weight: 800 }); if (card.change) text(card.change, right, 390, 42, { weight: 500, color: "#c9d9ff" });

  const [x, y, r] = [width / 2, 740, 230]; ctx.lineWidth = 62; ctx.lineCap = "butt"; ctx.strokeStyle = "rgb(255 255 255 / .13)"; ctx.beginPath(); ctx.arc(x, y, r, 0, 7); ctx.stroke();
  let from = -Math.PI / 2; for (const item of card.top) { const to = from + item.share / 100 * Math.PI * 2; ctx.strokeStyle = item.color; ctx.beginPath(); ctx.arc(x, y, r, from, Math.max(from + .01, to - .035)); ctx.stroke(); from = to; }
  const sign = (name: IconName, cx: number, cy: number, size: number, color: string) => { ctx.save(); ctx.translate(cx - size / 2, cy - size / 2); ctx.scale(size / 24, size / 24); ctx.strokeStyle = color; ctx.lineWidth = 1.8; ctx.lineCap = ctx.lineJoin = "round"; ctx.stroke(new Path2D(iconPath(name))); ctx.restore(); };
  if (card.top[0]) { sign(card.top[0].icon, x, y - 58, 92, "#fff"); text(card.top[0].name, x, y + 62, 46, { align: "center", room: 330 }); text(`${percent.format(card.top[0].share)}٪ خرج`, x, y + 124, 38, { align: "center", weight: 500, color: "#c9d9ff" }); } else text("بدون خرج", x, y + 18, 52, { align: "center" });

  card.top.forEach((item, index) => {
    const top = 1070 + index * 138; panel(90, top, width - 180, 116, 36, "rgb(8 18 56 / .34)"); ctx.fillStyle = "#fff"; ctx.beginPath(); ctx.arc(right - 64, top + 58, 37, 0, 7); ctx.fill(); sign(item.icon, right - 64, top + 58, 44, item.color);
    text(item.name, right - 124, top + 74, 42, { room: 400 }); text(item.amount ?? `${percent.format(item.share)}٪`, 130, top + 74, 42, { align: "left", room: 330 });
  });
  const wide = (width - 180 - 24 * (card.facts.length - 1)) / (card.facts.length || 1);
  card.facts.forEach((fact, index) => { const left = right - wide - index * (wide + 24); panel(left, 1514, wide, 190, 36, "rgb(255 255 255 / .12)"); text(fact.value, left + wide / 2, 1612, 62, { align: "center", weight: 800, room: wide - 40 }); text(fact.label, left + wide / 2, 1668, 34, { align: "center", weight: 500, color: "#c9d9ff", room: wide - 30 }); });
  ctx.direction = "ltr"; text("Finely", width / 2, 1828, 48, { align: "center", weight: 800, color: "rgb(255 255 255 / .85)" });
}
