import { test } from "node:test";
import assert from "node:assert/strict";
import { bookingsOn, checkBooking, cityOn, cityRoute, cityStays, nightsWithoutHotel, sortBookings } from "../src/lib/bookings.ts";
import type { Booking } from "../src/types/budget.ts";

const b = (x: Partial<Booking> & Pick<Booking, "kind" | "city" | "startDate">): Booking => ({ id: Math.random().toString(36).slice(2), title: x.kind, ...x });
const trip = [
  b({ kind: "flight", fromCity: "الرياض", city: "أبها", startDate: "2027-01-10", startTime: "08:00" }),
  b({ kind: "hotel", city: "أبها", startDate: "2027-01-10", endDate: "2027-01-13", confirmation: "X1", attachment: "data:x" }),
  b({ kind: "ticket", city: "أبها", startDate: "2027-01-11", startTime: "16:00" }),
  b({ kind: "hotel", city: "الباحة", startDate: "2027-01-14", endDate: "2027-01-16" }),
  b({ kind: "flight", fromCity: "الباحة", city: "الرياض", startDate: "2027-01-16", startTime: "20:00" }),
];

test("التحقق: الاسم والمدينة والتواريخ", () => {
  assert.equal(checkBooking(b({ kind: "hotel", city: "أبها", startDate: "2027-01-10", title: "" }))?.field, "title");
  assert.equal(checkBooking(b({ kind: "flight", city: " ", startDate: "2027-01-10" }))?.error, "اكتب مدينة الوصول");
  assert.equal(checkBooking(b({ kind: "hotel", city: "أبها", startDate: "2027-01-10" }))?.field, "endDate");
  assert.equal(checkBooking(b({ kind: "hotel", city: "أبها", startDate: "2027-01-10", endDate: "2027-01-10" }))?.field, "endDate");
  assert.equal(checkBooking(b({ kind: "ticket", city: "أبها", startDate: "2027-01-10", endDate: "2027-01-09" }))?.field, "endDate");
  assert.equal(checkBooking(b({ kind: "ticket", city: "أبها", startDate: "2027-01-10", startTime: "25:00" }))?.field, "startTime");
  assert.equal(checkBooking(trip[1]), null);
});

test("الترتيب الزمني بالوقت", () => {
  assert.deepEqual(sortBookings([trip[2], trip[0], trip[1]]).map((x) => x.kind), ["flight", "hotel", "ticket"]);
});

test("الإقامات حسب المدينة والليالي، والمسار", () => {
  assert.deepEqual(cityStays(trip), [
    { city: "أبها", from: "2027-01-10", to: "2027-01-13", nights: 3 },
    { city: "الباحة", from: "2027-01-14", to: "2027-01-16", nights: 2 },
  ]);
  assert.deepEqual(cityRoute(trip), ["الرياض", "أبها", "الباحة", "الرياض"]);
});

test("المدينة لكل يوم والحجوزات في اليوم", () => {
  assert.equal(cityOn(trip, "2027-01-11"), "أبها");
  assert.equal(cityOn(trip, "2027-01-13"), "أبها");
  assert.equal(cityOn(trip, "2027-01-15"), "الباحة");
  assert.equal(cityOn(trip, "2027-01-09"), null);
  assert.deepEqual(bookingsOn(trip, "2027-01-13").map((x) => x.edge), ["end"]);
  assert.equal(bookingsOn(trip, "2027-01-16").length, 2);
});

test("ليالٍ بلا فندق", () => {
  assert.deepEqual(nightsWithoutHotel(trip, "2027-01-10", "2027-01-16"), ["2027-01-13"]);
  assert.deepEqual(nightsWithoutHotel([], "2027-01-10", "2027-01-16"), []);
});
