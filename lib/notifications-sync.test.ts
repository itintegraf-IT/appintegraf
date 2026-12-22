import { describe, expect, it } from "vitest";
import {
  isCalendarEventDetailPath,
  shouldReturnToApprovalsQueue,
  withFromApprovals,
  withFromNotifications,
} from "./notifications-sync";

describe("withFromNotifications / withFromApprovals", () => {
  it("přidá from=notifications", () => {
    expect(withFromNotifications("/calendar/12")).toBe(
      "/calendar/12?from=notifications"
    );
  });

  it("přidá from=approvals", () => {
    expect(withFromApprovals("/calendar/12")).toBe("/calendar/12?from=approvals");
  });
});

describe("shouldReturnToApprovalsQueue", () => {
  it("vrátí true pro notifications i approvals", () => {
    expect(shouldReturnToApprovalsQueue("notifications")).toBe(true);
    expect(shouldReturnToApprovalsQueue("approvals")).toBe(true);
  });

  it("vrátí false bez kontextu", () => {
    expect(shouldReturnToApprovalsQueue(null)).toBe(false);
    expect(shouldReturnToApprovalsQueue("calendar")).toBe(false);
  });
});

describe("isCalendarEventDetailPath", () => {
  it("pozná detail události", () => {
    expect(isCalendarEventDetailPath("/calendar/42")).toBe(true);
  });

  it("nepozná podstránky kalendáře", () => {
    expect(isCalendarEventDetailPath("/calendar/42/edit")).toBe(false);
    expect(isCalendarEventDetailPath("/calendar/resources/vehicles/1")).toBe(false);
    expect(isCalendarEventDetailPath("/calendar")).toBe(false);
  });
});
