import { test } from "node:test";
import assert from "node:assert/strict";
import { COUNTRY_OPTIONS, MORE_COUNTRIES, countryCodeOf, formatPhoneDisplay, homeCountry, isValidPhone, moreCountryOptions, normalizePhone, setHomeCountry } from "../src/lib/phone.ts";
import { budgetParts, computeTotals, money, plannerRoom } from "../src/lib/accounting.ts";
import { homeCurrency } from "../src/lib/homeCurrency.ts";
import { createEventBundle, createItem } from "../src/lib/factory.ts";
import type { ExpenseItem, Profile } from "../src/types/budget.ts";

test("كل دولة برمز واحد غير مكرر", () => {
  const codes = [...COUNTRY_OPTIONS, ...MORE_COUNTRIES].map((c) => c.code);
  assert.equal(new Set(codes).size, codes.length);
  assert.ok(codes.length > 180);
  assert.ok(MORE_COUNTRIES.every((c) => /^[A-Z]{2}$/.test(c.iso) && /^\d{1,3}$/.test(c.code)));
  assert.ok(moreCountryOptions("ar").some((c) => c.name === "البرازيل" && c.flag === "🇧🇷"));
});

test("أرقام دول العالم تُقبل وتُعرض برمزها الصحيح", () => {
  assert.equal(normalizePhone("0911234567", "251"), "+251911234567");
  assert.equal(normalizePhone("0664 1234567", "43"), "+436641234567");
  assert.ok(isValidPhone("+436641234567"));
  assert.ok(isValidPhone("+5511912345678"));
  assert.equal(countryCodeOf("+251911234567"), "251");
  assert.equal(countryCodeOf("+201001234567"), "20");
  assert.equal(formatPhoneDisplay("+6591234567"), "+65 912 34567");
  assert.equal(isValidPhone("+966412345678"), false);
});

test("رقم صديق بصيغة محلية يُقرأ بدولة صاحب الحساب", () => {
  setHomeCountry("+971501234567");
  assert.equal(homeCountry(), "971");
  assert.equal(normalizePhone("0551234567"), "+971551234567");
  assert.equal(normalizePhone("+966551234567"), "+966551234567");
  setHomeCountry(null);
  assert.equal(normalizePhone("0551234567"), "+966551234567");
});

test("أجزاء الميزانية مجموعها الإجمالي في كل الحالات", () => {
  const me = { id: "u", displayName: "أ", phoneNormalized: "+966500000000" } as Profile;
  const make = (over: object, items: Partial<ExpenseItem>[]) => {
    const b = createEventBundle(me, { name: "ر", type: "trip", baseCurrency: "SAR", budgetMode: "top_down", totalBudget: 1000, contingencyPercent: 10, ...over } as Parameters<typeof createEventBundle>[1]);
    return { ...b, items: items.map((i) => createItem(b.event, { title: "ب", categoryKey: "food", ...i })) };
  };
  const cases = [
    make({}, []),
    make({}, [{ plannedAmount: 300, actualAmount: 200, status: "paid" }, { plannedAmount: 100, status: "booked" }, { plannedAmount: 50.55 }]),
    make({}, [{ plannedAmount: 300, actualAmount: 1500, status: "paid" }]),
    make({}, [{ plannedAmount: 400, actualAmount: 150, status: "booked" }]),
    make({ budgetMode: "bottom_up", totalBudget: 0 }, [{ plannedAmount: 300, actualAmount: 250, status: "paid" }, { plannedAmount: 80 }]),
  ];
  for (const b of cases) {
    const p = budgetParts(b);
    assert.equal(money("SAR").sum([p.paid, p.booked, p.planned, p.free, p.rest, p.reserve]), p.total);
    assert.equal(p.total, computeTotals(b).plannedWithContingency);
    assert.equal(p.free, plannerRoom(b));
  }
  assert.equal(budgetParts(cases[1]).rest, 100);
  assert.equal(budgetParts(cases[2]).rest, -500);
  assert.equal(budgetParts(cases[3]).booked, 250);
});

test("العملة المقترحة من دولة الحساب، والسعودية تبقى بالريال", () => {
  assert.equal(homeCurrency("966"), "SAR");
  assert.equal(homeCurrency("43"), "EUR");
  assert.equal(homeCurrency("971"), "AED");
  assert.equal(homeCurrency("251"), "SAR");
});
