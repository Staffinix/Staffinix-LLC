import assert from "node:assert/strict";
import test from "node:test";

import { scheduledTaskBlocked } from "./scheduled-task-guard.server.ts";

test("scheduled tasks run locally and on Vercel only with CRON_SECRET", () => {
  assert.equal(scheduledTaskBlocked("t", {}), false);
  assert.equal(scheduledTaskBlocked("t", { VERCEL: "1", CRON_SECRET: "s3cret" }), false);
  assert.equal(scheduledTaskBlocked("t", { VERCEL: "1" }), true);
  assert.equal(scheduledTaskBlocked("t", { VERCEL: "1", CRON_SECRET: "  " }), true);
});
