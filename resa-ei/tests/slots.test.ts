import { test } from "node:test";
import assert from "node:assert/strict";
import { computeSlots, weekdayOf, addDays, dayDiff, nowIn, isValidDate, type SlotInput } from "../src/lib/slots";

const base: SlotInput = {
  date: "2026-12-10", // jeudi
  durationMin: 60,
  ranges: [{ start: 9 * 60, end: 12 * 60 }, { start: 14 * 60, end: 18 * 60 }],
  busy: [],
  closed: false,
  stepMin: 30,
  bufferMin: 0,
  minNoticeHours: 0,
  maxAdvanceDays: 60,
  now: { date: "2026-12-06", minutes: 10 * 60 },
};

test("weekdayOf : lundi = 0, dimanche = 6", () => {
  assert.equal(weekdayOf("2026-12-07"), 0);
  assert.equal(weekdayOf("2026-12-10"), 3);
  assert.equal(weekdayOf("2026-12-13"), 6);
});

test("dates : validation et arithmétique", () => {
  assert.equal(isValidDate("2026-02-30"), false);
  assert.equal(isValidDate("2026-12-06"), true);
  assert.equal(addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(dayDiff("2026-12-06", "2026-12-10"), 4);
});

test("créneaux d'une journée libre : respecte plages et durée", () => {
  const s = computeSlots(base);
  assert.equal(s[0], 9 * 60);
  assert.ok(s.includes(11 * 60));          // 11h-12h tient
  assert.ok(!s.includes(11 * 60 + 30));    // 11h30-12h30 déborde
  assert.ok(!s.includes(12 * 60));         // pause déjeuner
  assert.ok(s.includes(17 * 60));
  assert.ok(!s.includes(17 * 60 + 30));
});

test("une réservation bloque les créneaux qui la chevauchent", () => {
  const s = computeSlots({ ...base, busy: [{ start: 10 * 60, duration: 60 }] });
  assert.ok(s.includes(9 * 60));           // 9h-10h : accolé, OK
  assert.ok(!s.includes(9 * 60 + 30));
  assert.ok(!s.includes(10 * 60));
  assert.ok(!s.includes(10 * 60 + 30));
  assert.ok(s.includes(11 * 60));          // 11h : accolé après, OK
});

test("le temps de battement élargit le blocage", () => {
  // prestations de 30 min, battement 15 min, rdv existant 10h00-10h30
  const s = computeSlots({ ...base, durationMin: 30, bufferMin: 15, busy: [{ start: 10 * 60, duration: 30 }] });
  assert.ok(s.includes(9 * 60));            // finit 9h30, 30 min avant 10h : OK
  assert.ok(!s.includes(9 * 60 + 30));      // finirait à 10h, sans battement
  assert.ok(!s.includes(10 * 60 + 30));     // démarre pendant le battement après le rdv
  assert.ok(s.includes(11 * 60));           // 30 min après la fin : OK
});

test("jour fermé, passé ou trop lointain : aucun créneau", () => {
  assert.deepEqual(computeSlots({ ...base, closed: true }), []);
  assert.deepEqual(computeSlots({ ...base, date: "2026-12-05" }), []);
  assert.deepEqual(computeSlots({ ...base, date: "2027-03-01" }), []);
});

test("préavis : aujourd'hui, pas de créneau avant maintenant + préavis", () => {
  const s = computeSlots({ ...base, date: "2026-12-06", minNoticeHours: 2, now: { date: "2026-12-06", minutes: 10 * 60 } });
  assert.equal(s[0], 14 * 60);             // 12h mini → pause déjeuner → 14h
});

test("préavis de 24h : franchit minuit", () => {
  const s = computeSlots({ ...base, date: "2026-12-07", minNoticeHours: 24, now: { date: "2026-12-06", minutes: 10 * 60 + 30 } });
  assert.equal(s[0], 10 * 60 + 30);        // demain, pas avant 10h30
});

test("nowIn : applique le fuseau (Paris = UTC+1 en hiver)", () => {
  const n = nowIn("Europe/Paris", new Date("2026-12-06T23:30:00Z"));
  assert.equal(n.date, "2026-12-07");
  assert.equal(n.minutes, 30);
});
