import assert from "node:assert/strict";
import { test } from "node:test";
import { shortTime } from "../../src/admin/dom.js";

// cms-ui-system R8: the end of a row in the list has room for one short time.
test("a row says the hour of today, the day of this year, and the year of an older one", () => {
  const now = new Date(2026, 11, 26, 9, 0);
  const at = (...parts) => shortTime(new Date(...parts).toISOString(), now);
  assert.deepEqual([at(2026, 11, 26, 8, 5), at(2026, 10, 3, 22, 47), at(2025, 11, 31, 10, 0), shortTime("", now)], ["08:05", "03/11", "31/12/2025", ""]);
});
