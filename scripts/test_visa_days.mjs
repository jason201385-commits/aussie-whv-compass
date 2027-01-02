import test from "node:test";
import assert from "node:assert/strict";
import calculator from "../assets/visa-days.js";
const { calculate, countdown } = calculator;
const date = d => "2027-01-" + String(d).padStart(2, "0");
const full = (a, b) => ({ start: date(a), end: date(b), mode: "full", days: 5 });
const actual = (a, b, days) => ({ ...full(a, b), mode: "actual", days });

for (const target of [88, 120, 179]) {
  test("target " + target, () => {
    const result = calculate([full(1, 7)], target);
    assert.equal(result.total, 7);
    assert.equal(result.remaining, target - 7);
  });
}
test("continuous full time includes both endpoints and the partial final week", () => {
  const p = { ...full(1, 1), start: "2026-12-01", end: "2027-02-26" };
  assert.equal(calculate([p], 88).total, 88);
  assert.equal(calculate([{ ...p, end: "2027-02-27" }], 88).remaining, 0);
});
test("casual shifts capped to calendar span", () => {
  assert.equal(calculate([actual(1, 14, 4)], 88).total, 4);
  assert.equal(calculate([actual(1, 2, 9)], 88).total, 2);
});
test("gaps, multiple employers, duplicate shifts and shared endpoints", () => {
  const result = calculate([full(1, 7), full(7, 13), actual(16, 19, 2), full(1, 7)], 88);
  assert.equal(result.total, 15);
  assert.deepEqual(result.rows.map(r => r.added), [7, 6, 2, 0]);
});
test("unknown dates use minimum distinct days, independent of entry order", () => {
  const list = [actual(1, 7, 4), actual(6, 10, 3), full(9, 12)];
  assert.equal(calculate(list, 120).total, 8);
  assert.equal(calculate(list.reverse(), 120).total, 8);
});
test("reject invalid dates, weekly count, fractional shifts and reverse ranges", () => {
  for (const p of [full(5, 4), full(1, 32), { ...full(1, 7), days: 8 }, actual(1, 7, 1.5)])
    assert.throws(() => calculate([p], 88));
});
test("AEDT deadline is 20:59 in Perth, including the final minute", () => {
  const at = t => countdown(Date.parse(t + "+08:00"));
  assert.match(at("2027-02-27T20:00"), /1 天 1 小時 0 分鐘/);
  assert.match(at("2027-02-28T20:59:59"), /0 天 0 小時 1 分鐘/);
  assert.match(at("2027-02-28T21:00"), /已結束.*120/);
});
