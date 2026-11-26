import assert from "node:assert/strict";
import test from "node:test";
import { opportunityStage } from "./opportunityState";
import type { SubscriptionCardItem } from "@/hooks/useSubscriptionCards";
const item: SubscriptionCardItem = {
  id: "recipient",
  status: "pending",
  responded_at: null,
  cancelled_at: null,
  passed_over_at: null,
  selected_at: null,
  card: {
    id: "card",
    external_id: "external",
    content: {},
    status: "active",
    published_at: "2026-01-01",
    expires_at: "2026-12-01",
    card_type: "assignment",
  },
};
const now = new Date("2026-11-27").getTime();
test("ongoing negotiation takes the offer out of pending", () => {
  assert.equal(opportunityStage(item, undefined, now), "pending");
  for (const status of ["pending_business", "pending_talent"] as const)
    assert.equal(opportunityStage(item, { status }, now), "bidding");
  assert.equal(
    opportunityStage(item, { status: "accepted" }, now),
    "responded",
  );
});
test("declined, cancelled, passed-over and expired offers are closed", () => {
  assert.equal(
    opportunityStage({ ...item, status: "rejected" }, undefined, now),
    "closed",
  );
  assert.equal(
    opportunityStage({ ...item, cancelled_at: "2026-11-26" }, undefined, now),
    "closed",
  );
  assert.equal(
    opportunityStage({ ...item, passed_over_at: "2026-11-26" }, undefined, now),
    "closed",
  );
  assert.equal(
    opportunityStage(item, undefined, new Date("2026-12-02").getTime()),
    "closed",
  );
});
test("accepted responses survive the response deadline", () => {
  assert.equal(
    opportunityStage(
      { ...item, status: "accepted" },
      undefined,
      new Date("2026-12-02").getTime(),
    ),
    "responded",
  );
  assert.equal(opportunityStage(item, { status: "expired" }, now), "closed");
});
