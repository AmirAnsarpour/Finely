import Link from "next/link";
import type { ReactNode } from "react";
import blue from "@/assets/banks/blue.svg";
import dey from "@/assets/banks/dey.svg";
import eghtesadnovin from "@/assets/banks/eghtesadnovin.svg";
import gardeshgari from "@/assets/banks/gardeshgari.svg";
import iranvenezuela from "@/assets/banks/iranvenezuela.svg";
import iranzamin from "@/assets/banks/iranzamin.svg";
import karafarin from "@/assets/banks/karafarin.svg";
import keshavarzi from "@/assets/banks/keshavarzi.svg";
import khavarmianeh from "@/assets/banks/khavarmianeh.svg";
import markazi from "@/assets/banks/markazi.svg";
import maskan from "@/assets/banks/maskan.svg";
import mehriran from "@/assets/banks/mehriran.svg";
import melal from "@/assets/banks/melal.svg";
import mellat from "@/assets/banks/mellat.svg";
import melli from "@/assets/banks/melli.svg";
import parsian from "@/assets/banks/parsian.svg";
import pasargad from "@/assets/banks/pasargad.svg";
import post from "@/assets/banks/post.svg";
import refah from "@/assets/banks/refah.svg";
import resalat from "@/assets/banks/resalat.svg";
import saderat from "@/assets/banks/saderat.svg";
import saman from "@/assets/banks/saman.svg";
import sanatmadan from "@/assets/banks/sanatmadan.svg";
import sarmayeh from "@/assets/banks/sarmayeh.svg";
import sepah from "@/assets/banks/sepah.svg";
import shahr from "@/assets/banks/shahr.svg";
import sina from "@/assets/banks/sina.svg";
import tejarat from "@/assets/banks/tejarat.svg";
import toseesaderat from "@/assets/banks/toseesaderat.svg";
import toseetaavon from "@/assets/banks/toseetaavon.svg";
import { Icon } from "@/components/icons";
import { Money } from "@/components/panel";
import { bankOf, lookOf, type Bank } from "@/lib/banks";
import { accountIcon } from "@/lib/category-icon";
import { ACCOUNT_TYPES, swatch, type Account } from "@/lib/finance";

const signs: Record<Bank, { src: string }> = { blue, dey, eghtesadnovin, gardeshgari, iranvenezuela, iranzamin, karafarin, keshavarzi, khavarmianeh, markazi, maskan, mehriran, melal, mellat, melli, parsian, pasargad, post, refah, resalat, saderat, saman, sanatmadan, sarmayeh, sepah, shahr, sina, tejarat, toseesaderat, toseetaavon };

/** The sign of a bank, to be used as a mask over any colour. */
export const signOf = (bank: Bank) => `url("${signs[bank].src}")`;

/** How the card of an account looks: in the colour of its bank, or in the one the user chose where the name says no bank. */
export function faceOf(account: Account) {
  const bank = bankOf(account); const look = bank && lookOf(bank);
  return { "data-bank": bank ?? undefined, style: { "--bank": look?.color ?? `color-mix(in oklab, ${swatch(account.color)} 72%, #0a1020)`, "--ink-sign": look?.ink ?? "#fff", ...(bank && { "--sign": signOf(bank) }) } as React.CSSProperties };
}
/** The sign twice: small beside the name, and large and faint, running off the edge of the card. */
export function CardSign({ account, large }: { account: Account; large?: boolean }) {
  return <span className={large ? "bank-card__mark" : "bank-card__sign"} aria-hidden>{bankOf(account) ? <i /> : <Icon name={accountIcon(account.account_type)} size={large ? 150 : 24} />}</span>;
}

/** The accounts as cards in a wallet: each one shows its name and balance above the next. */
export function Wallet({ accounts, balance }: { accounts: Account[]; balance: (id: string) => number }): ReactNode {
  return <div className="wallet">{accounts.map((account) => <Link href="/app/accounts" className="bank-card" key={account.id} {...faceOf(account)}>
    <CardSign account={account} large /><span className="bank-card__head"><CardSign account={account} /><strong>{account.name}</strong><b><Money amount={balance(account.id)} /></b></span><small>{ACCOUNT_TYPES[account.account_type]}</small>
  </Link>)}</div>;
}
