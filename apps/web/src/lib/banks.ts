/** The bank an account is at, guessed from the name the user gave it. */
type Look = { /** The colour of its card. */ color: string; /** The colour of the sign on it, where that is not white. */ ink?: string };
// Mostly the colours of the logos in github.com/zegond/logos-per-banks. A golden logo is the sign on a dark card, not the card.
export const BANKS = {
  blue: { color: "#307fe2" }, dey: { color: "#008b9a" }, eghtesadnovin: { color: "#662892" }, gardeshgari: { color: "#b11116" }, iranvenezuela: { color: "#2e3390" }, iranzamin: { color: "#4c2a93" },
  karafarin: { color: "#0c730a" }, keshavarzi: { color: "#31451f", ink: "#ecc96f" }, khavarmianeh: { color: "#e58500" }, markazi: { color: "#00194a" }, maskan: { color: "#ec520d" }, mehriran: { color: "#209b1c" },
  melal: { color: "#37389a" }, mellat: { color: "#ba0b22" }, melli: { color: "#5b4213", ink: "#ffd271" }, parsian: { color: "#6b3c24", ink: "#f0c49c" }, pasargad: { color: "#2b261b", ink: "#fecc09" }, post: { color: "#14763e" },
  refah: { color: "#173576" }, resalat: { color: "#0099c4" }, saderat: { color: "#2d2a68" }, saman: { color: "#006fba" }, sanatmadan: { color: "#9b814c" }, sarmayeh: { color: "#1f1f48" }, sepah: { color: "#1b5fc1" },
  shahr: { color: "#d8262c" }, sina: { color: "#277eb5" }, tejarat: { color: "#2f4a98" }, toseesaderat: { color: "#006d08" }, toseetaavon: { color: "#2f94b3" },
} satisfies Record<string, Look>;
export type Bank = keyof typeof BANKS;
export const lookOf = (bank: Bank): Look => BANKS[bank];

// Found anywhere in a name. The digital banks belong to the bank whose sign they get. First match wins: «توسعه صادرات» is not «صادرات».
const sure: [string, Bank][] = [
  ["توسعه صادرات", "toseesaderat"], ["توسعه تعاون", "toseetaavon"], ["ایران زمین", "iranzamin"], ["ایران و ونزوئلا", "iranvenezuela"], ["مهر ایران", "mehriran"], ["اقتصاد نوین", "eghtesadnovin"], ["صنعت و معدن", "sanatmadan"], ["پست بانک", "post"], ["بانک مرکزی", "markazi"],
  ["بلو بانک", "blue"], ["بلوبانک", "blue"], ["بلو", "blue"], ["blu", "blue"], ["کیوبانک", "mehriran"], ["کیو بانک", "mehriran"], ["ویپاد", "pasargad"], ["پاسارگاد", "pasargad"], ["ملت", "mellat"], ["سامان", "saman"], ["پارسیان", "parsian"], ["کارافرین", "karafarin"], ["گردشگری", "gardeshgari"],
  ["خاورمیانه", "khavarmianeh"], ["خاور میانه", "khavarmianeh"], ["کشاورزی", "keshavarzi"], ["رسالت", "resalat"], ["رفاه", "refah"], ["سپه", "sepah"], ["سینا", "sina"],
];
// Ordinary words too: «خرج شهر» is not Bank Shahr. These have to be the whole name, apart from words like «کارت» and «بانک».
const whole: Record<string, Bank> = { "دی": "dey", "شهر": "shahr", "ملی": "melli", "ملی ایران": "melli", "ملل": "melal", "مسکن": "maskan", "صادرات": "saderat", "صادرات ایران": "saderat", "تجارت": "tejarat", "سرمایه": "sarmayeh", "مهر": "mehriran" };
const clean = (name: string) => name.toLowerCase().replace(/ي/g, "ی").replace(/ك/g, "ک").replace(/[آأ]/g, "ا").replace(/ۀ|هٔ/g, "ه").replace(/[\u064b-\u0652\u0654]/g, "").replace(/[^\p{L}]+/gu, " ").trim();
const plain = (name: string) => name.replace(/(^| )(بانک|کارت|حساب|موسسه|اعتباری|من|اصلی|قرض الحسنه)(?= |$)/g, " ").replace(/ +/g, " ").trim();
export function bankOf(account: { name: string; account_type: string }): Bank | null {
  if (account.account_type === "cash" || account.account_type === "wallet") return null; const name = clean(account.name);
  return sure.find(([word]) => ` ${name} `.includes(` ${word} `))?.[1] ?? whole[plain(name)] ?? null;
}
