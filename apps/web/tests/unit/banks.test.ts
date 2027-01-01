import { expect, test } from "bun:test";
import { readdirSync } from "node:fs";
import { bankOf, BANKS } from "@/lib/banks";
import { besides } from "@/lib/daily";

const at = (name: string, account_type = "bank") => bankOf({ name, account_type });

test("a bank is known by the name of the account", () => {
  expect(["بلو", "بلوبانک", "کیوبانک", "پاسارگاد", "بانک ملّی", "كارت ملي", "بانک کارآفرین", "قرض‌الحسنه مهر ایران", "کارت ملت من"].map((name) => at(name))).toEqual(["blue", "blue", "mehriran", "pasargad", "melli", "melli", "karafarin", "mehriran", "mellat"]);
  expect([at("بانک توسعه صادرات"), at("بانک صادرات"), at("بانک دی"), at("بانک شهر")]).toEqual(["toseesaderat", "saderat", "dey", "shahr"]);
});

test("an ordinary word is not a bank", () => {
  expect(["کارت بانکی", "خرج شهر", "خرید مسکن", "قسط دی", "ملتفت", ""].map((name) => at(name))).toEqual([null, null, null, null, null, null]);
  expect([at("ملت", "cash"), at("بلو", "wallet"), at("ملت", "credit")]).toEqual([null, null, "mellat"]);
});

test("every bank has a sign", () => {
  expect(readdirSync(`${import.meta.dir}/../../src/assets/banks`).filter((file) => file.endsWith(".svg")).map((file) => file.slice(0, -4)).sort()).toEqual(Object.keys(BANKS).sort());
});

test("money kept aside is not counted, and a debt stays one", () => {
  expect([besides(231, 205), besides(100, 205), besides(-50, 205), besides(70, 0)]).toEqual([26, 0, -50, 70]);
});
