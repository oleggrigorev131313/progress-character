import assert from "node:assert/strict";
import test from "node:test";
import { addDaysISO, isSamaraStamp, samaraMonth, samaraStamp, samaraToday, shiftMonth, weekStartISO } from "./time.js";

test("Самара UTC+4: граница суток", () => {
  assert.equal(samaraToday(new Date("2026-11-18T19:59:00Z")), "2026-11-18");
  assert.equal(samaraToday(new Date("2026-11-18T20:00:00Z")), "2026-11-19");
  assert.equal(samaraMonth(new Date("2026-11-18T20:30:00Z")), "2026-11");
  assert.equal(samaraMonth(new Date("2026-11-30T20:30:00Z")), "2026-12");
});

test("метка Самары содержит секунды и смещение +04:00", () => {
  const stamp = samaraStamp(new Date("2026-11-30T16:07:08Z"));
  assert.equal(stamp, "2026-11-30T20:07:08+04:00");
  assert.equal(isSamaraStamp(stamp), true);
  assert.equal(weekStartISO("2026-11-19"), "2026-11-16");
});

test("сдвиг дат и месяцев", () => {
  assert.equal(addDaysISO("2026-11-18", -1), "2026-11-17");
  assert.equal(addDaysISO("2026-03-01", -1), "2026-02-28");
  assert.equal(shiftMonth("2026-12", 1), "2027-01");
  assert.equal(shiftMonth("2026-01", -1), "2025-12");
});
