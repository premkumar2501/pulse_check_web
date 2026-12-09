import assert from "node:assert/strict";
import { test } from "node:test";
import { createMaintenanceWindowSchema } from "./maintenanceWindow.schema.js";

const monitorId = "64f123456789012345678901";

function createInput(startsAt: Date, endsAt: Date) {
  return {
    title: "Database maintenance",
    monitors: [monitorId],
    startsAt: startsAt.toISOString(),
    endsAt: endsAt.toISOString(),
  };
}

test("creation validation accepts a valid duration and rejects durations over seven days", () => {
  const now = Date.now();
  const start = new Date(now - 60 * 60 * 1000);
  const exactlySevenDays = new Date(start.getTime() + 7 * 24 * 60 * 60 * 1000);
  const overSevenDays = new Date(exactlySevenDays.getTime() + 1);

  assert.equal(
    createMaintenanceWindowSchema.safeParse(
      createInput(start, exactlySevenDays),
    ).success,
    true,
  );
  assert.equal(
    createMaintenanceWindowSchema.safeParse(
      createInput(start, overSevenDays),
    ).success,
    false,
  );
});

test("creation validation rejects past end times and starts more than one year ahead", () => {
  const now = new Date();
  const pastStart = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const pastEnd = new Date(now.getTime() - 60 * 1000);
  const tooFarStart = new Date(now);
  tooFarStart.setUTCFullYear(tooFarStart.getUTCFullYear() + 2);

  assert.equal(
    createMaintenanceWindowSchema.safeParse(
      createInput(pastStart, pastEnd),
    ).success,
    false,
  );
  assert.equal(
    createMaintenanceWindowSchema.safeParse(
      createInput(
        tooFarStart,
        new Date(tooFarStart.getTime() + 60 * 60 * 1000),
      ),
    ).success,
    false,
  );
});

test("creation validation accepts ISO timestamps with explicit offsets", () => {
  const startsAt = new Date(Date.now() + 60 * 60 * 1000);
  const endsAt = new Date(startsAt.getTime() + 60 * 60 * 1000);
  const offsetTimestamp = (value: Date) =>
    new Date(value.getTime() + 330 * 60 * 1000)
      .toISOString()
      .replace("Z", "+05:30");
  const input = {
    ...createInput(startsAt, endsAt),
    startsAt: offsetTimestamp(startsAt),
    endsAt: offsetTimestamp(endsAt),
  };
  assert.equal(createMaintenanceWindowSchema.safeParse(input).success, true);
});
