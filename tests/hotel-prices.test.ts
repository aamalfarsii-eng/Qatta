import test from "node:test";
import assert from "node:assert/strict";
import { applyHotel, chosenHotels, readHotels, readOffer, searchHotels, validStay } from "../src/lib/hotelPrices.ts";
import { itemNote, normalizeTravelPlan } from "../src/lib/travelPlan.ts";

const stay = { checkIn: "2027-02-10", checkOut: "2027-02-13", travelers: 3, currency: "SAR" };
const rate = (before: number, after?: number) => ({ total_rate: { extracted_lowest: before, ...(after ? { extracted_after_taxes_fees: after } : {}) } });
// نفس شكل رد SerpApi في توثيقه
const listing = {
  properties: [
    { name: "No price", property_token: "x" },
    { name: "Blue Hotel", property_token: "tok", extracted_hotel_class: 4, overall_rating: 4.5, reviews: 900, ...rate(900, 1000) },
    { name: "Plain Inn", property_token: "tok2", ...rate(400) },
  ],
};

test("قائمة الفنادق: السعر مع الضريبة، مضروبًا في عدد الغرف", () => {
  const h = readHotels(listing, stay, "h1-");
  assert.deepEqual(h.map((x) => [x.id, x.name, x.roomTotal, x.groupTotal]), [["h1-1", "Blue Hotel", 1000, 2000], ["h1-2", "Plain Inn", 400, 800]]);
  assert.deepEqual(readHotels({ error: "no results" }, stay, "h1-"), []);
});

test("العرض: الأرخص الذي يتسع للنزلاء وله رابط، والسعر من نفس العرض", () => {
  const json = {
    featured_prices: [{ source: "Hotel site", link: "https://hotel.com/b", num_guests: 2, ...rate(980, 1100) }],
    prices: [
      { source: "One guest", link: "https://a.com", num_guests: 1, ...rate(500) },
      { source: "No link", ...rate(300) },
      { source: "Bad link", link: "javascript:alert(1)", ...rate(200) },
      { source: "Agoda", link: "https://agoda.com/x", num_guests: 2, ...rate(950, 1020) },
    ],
  };
  assert.deepEqual(readOffer(json, 3), { source: "Agoda", link: "https://agoda.com/x", roomTotal: 1020 });
  assert.equal(readOffer({}, 2), null);
});

test("تواريخ البحث: لا ماضي ولا معكوسة ولا أطول من 30 ليلة", () => {
  const ok = (a: unknown, b: unknown) => validStay(a, b, "2027-01-01");
  assert.equal(ok("2027-02-10", "2027-02-13"), true);
  for (const [a, b] of [["2026-12-30", "2027-01-03"], ["2027-02-13", "2027-02-10"], ["2027-02-10", "2027-02-10"], ["2027-02-01", "2027-04-01"], [null, "2027-02-10"]]) assert.equal(ok(a, b), false);
});

test("الخطة: السعر والرابط من موقع الحجز لا من النموذج، والفندق لا يتكرر", () => {
  const item = { title: "فندق", categoryKey: "lodging", amount: 1, place: "x", hotelId: "h1-1", priceKind: "estimate" };
  const raw = { summary: "", tips: [], fixed: [{ ...item, title: "" }, item, item, { ...item, categoryKey: "food" }, { ...item, hotelId: "h9-9" }], days: [] };
  const plan = normalizeTravelPlan(raw, { currency: "SAR", today: "2027-01-01" });
  const found = new Map(readHotels(listing, stay, "h1-").map((h) => [h.id, h]));
  const picked = chosenHotels(raw, plan, found);
  assert.deepEqual([...picked.keys()], ["f1"]);
  const h = picked.get("f1")!;
  const live = applyHotel(plan.fixed[0], h, { source: "Agoda", link: "https://agoda.com/x", roomTotal: 1020 });
  assert.deepEqual([live.amount, live.priceKind, live.sourceUrl, live.place?.name], [2040, "live", "https://agoda.com/x", "Blue Hotel"]);
  assert.match(live.note!, /الليالي: 3 .*1,020 SAR × الغرف: 2/);
  assert.doesNotMatch(itemNote(live, plan), /agoda\.com/);
  const noOffer = applyHotel(plan.fixed[0], h, null);
  assert.deepEqual([noOffer.amount, noOffer.priceKind], [2000, "dated"]);
});

test("إذا خلصت الباقة أو انقطع الاتصال يرجع null بلا كشف المفتاح، ولا يُرسل إلا بيانات البحث", async (t) => {
  const logs: unknown[] = [];
  t.mock.method(console, "error", (...a: unknown[]) => logs.push(...a));
  const urls: URL[] = [];
  const reply = t.mock.method(globalThis, "fetch", async (u: URL) => (urls.push(u), new Response('{"error":"run out of searches"}', { status: 429 })));
  assert.equal(await searchHotels("Hotels in Istanbul", true, stay, "SECRET", "h1-"), null);
  reply.mock.mockImplementation(async () => { throw new TypeError("failed SECRET"); });
  assert.equal(await searchHotels("Hotels in Istanbul", false, stay, "SECRET", "h1-"), null);
  assert.doesNotMatch(JSON.stringify(logs), /SECRET/);
  assert.deepEqual([...urls[0].searchParams.keys()].sort(), ["adults", "api_key", "check_in_date", "check_out_date", "currency", "engine", "gl", "hl", "q", "sort_by"]);
  assert.equal(urls[0].searchParams.get("adults"), "2");
});
