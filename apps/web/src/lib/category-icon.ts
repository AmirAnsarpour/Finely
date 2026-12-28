import { isIcon, type IconName } from "@/components/icons";

// Used when nobody chose an icon: it is guessed from the name. First match wins.
const rules: [RegExp, IconName][] = [
  [/خوراک|رستوران|غذا|کافه|قهوه|ناهار|شام|صبحانه/, "food"], [/خرید|سوپر|بقالی|مارکت|میوه/, "cart"],
  [/حمل|تاکسی|ماشین|خودرو|بنزین|مترو|اتوبوس|پارکینگ/, "car"], [/سفر|بلیت|بلیط|هواپیما|هتل/, "plane"],
  [/خانه|اجاره|رهن|مسکن|منزل/, "home"], [/قبض|اشتراک|شارژ|اینترنت|برق|آب|گاز|موبایل/, "receipt"],
  [/سلامت|درمان|دکتر|دارو|پزشک|بیمه|دندان/, "heart"], [/تفریح|سرگرمی|بازی|سینما|فیلم/, "smile"],
  [/آموزش|کتاب|دانشگاه|کلاس|مدرسه|شهریه/, "book"], [/ورزش|باشگاه/, "gym"], [/پوشاک|لباس|کفش/, "shirt"],
  [/هدیه|عیدی|کادو/, "gift"], [/حقوق|دستمزد|کار/, "briefcase"], [/آزاد|پروژه|فریلنس|لپ|کامپیوتر/, "laptop"],
  [/سود|سرمایه|سهام/, "trend"], [/پس.?انداز|اضطراری|طلا/, "coins"], [/وام|قسط|بدهی/, "calendar"],
];
export const iconFor = (name: string, fallback: IconName = "tag") => rules.find(([pattern]) => pattern.test(name))?.[1] ?? fallback;
/** The icons offered for categories and goals. */
export const PICKABLE: IconName[] = ["food", "cart", "car", "plane", "home", "receipt", "heart", "smile", "book", "gym", "shirt", "gift", "briefcase", "laptop", "coins", "cash", "card", "wallet", "trend", "calendar", "target", "tag"];
const chosen = (icon?: string | null) => icon && isIcon(icon) ? icon : null;
export const categoryIcon = (category?: { name: string; icon: string | null }): IconName => chosen(category?.icon) ?? iconFor(category?.name ?? "");
export const goalIcon = (goal: { name: string; icon: string | null }): IconName => chosen(goal.icon) ?? iconFor(goal.name, "target");
export const accountIcon = (type: string): IconName => type === "cash" ? "cash" : type === "wallet" || type === "other" ? "wallet" : "card";
