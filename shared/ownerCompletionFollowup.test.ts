import test from "node:test";
import assert from "node:assert/strict";
import {
  buildOwnerFollowupMessage,
  buildOwnerFollowupSchedule,
  defaultOwnerCompletionFollowupSettings,
  ownerCompletionKindForDay,
} from "./ownerCompletionFollowup";

test("default follow-up settings use the approved 0/2/5/8/10 schedule", () => {
  const settings = defaultOwnerCompletionFollowupSettings();
  assert.equal(settings.enabled, true);
  assert.deepEqual(settings.delaysDays, [0, 2, 5, 8, 10]);
  assert.equal(settings.enabledForOwners, true);
});

test("schedule is based on property.createdAt and is idempotently ordered", () => {
  const schedule = buildOwnerFollowupSchedule("2026-12-01T00:00:00.000Z", [
    5,
    0,
    2,
    8,
    10,
    2,
  ]);
  assert.deepEqual(
    schedule.map((entry) => entry.dayOffset),
    [0, 2, 5, 8, 10],
  );
  assert.equal(schedule[0].scheduledAt, "2026-12-01T00:00:00.000Z");
  assert.equal(schedule[4].scheduledAt, "2026-12-11T00:00:00.000Z");
  assert.equal(ownerCompletionKindForDay(0), "welcome");
  assert.equal(ownerCompletionKindForDay(10), "day_10");
});

test("messages list only the supplied missing fields and link to terms", () => {
  const message = buildOwnerFollowupMessage({
    kind: "day_2",
    propertyName: "شاليه",
    propertyNumber: "12345",
    missingFields: ["المرافق", "الصور (1/3 كحد أدنى)"],
    termsUrl: "https://rwqan.sa/terms",
  });
  assert.match(message, /المرافق/);
  assert.match(message, /الصور/);
  assert.match(message, /https:\/\/rwqan\.sa\/terms/);
  assert.doesNotMatch(message, /لا توجد نواقص/);
});

test("day 10 message explicitly does not imply approval or publication", () => {
  const message = buildOwnerFollowupMessage({
    kind: "day_10",
    propertyName: "شاليه",
    propertyNumber: "12345",
    missingFields: ["المرافق"],
    termsUrl: "https://rwqan.sa/terms",
  });
  assert.match(message, /لا يمنع الدخول/);
  assert.match(message, /لا يعني اعتماد العقار/);
});
