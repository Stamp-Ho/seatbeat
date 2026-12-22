import test from "node:test";
import assert from "node:assert/strict";
import { getBusinessHoursDiff } from "../app/seats/utils/shield.ts";

const cases = [
  ["full day", "2026-12-21T08:00:00+09:00", "2026-12-21T19:00:00+09:00", 9],
  ["overnight", "2026-12-21T17:30:00+09:00", "2026-12-22T09:30:00+09:00", 1],
  ["night only", "2026-12-21T19:00:00+09:00", "2026-12-22T08:00:00+09:00", 0],
  ["weekends count", "2026-12-18T18:00:00+09:00", "2026-12-21T09:00:00+09:00", 18],
  ["reversed", "2026-12-21T10:00:00+09:00", "2026-12-21T09:00:00+09:00", 0],
  ["UTC inputs", "2026-12-21T00:00:00Z", "2026-12-21T03:00:00Z", 3],
  ["fractional time", "2026-12-21T09:15:00+09:00", "2026-12-21T10:45:00+09:00", 1.5],
];
for (const timezone of ["UTC", "Asia/Seoul", "America/New_York"]) {
  test(`KST business hours with host TZ=${timezone}`, () => {
    const previous = process.env.TZ;
    process.env.TZ = timezone;
    try {
      for (const [label, start, end, expected] of cases) {
        assert.equal(getBusinessHoursDiff(start, end), expected, label);
      }
      assert.equal(getBusinessHoursDiff(null), 0);
      assert.equal(getBusinessHoursDiff("invalid"), 0);
    } finally {
      if (previous === undefined) delete process.env.TZ;
      else process.env.TZ = previous;
    }
  });
}
