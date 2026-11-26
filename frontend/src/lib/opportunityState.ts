import type { SubscriptionCardItem } from "@/hooks/useSubscriptionCards";
import type { TalentCardOffer } from "@/hooks/useAssignmentOffers";
export type OpportunityStage = "pending" | "bidding" | "responded" | "closed";
export function opportunityStage(
  item: SubscriptionCardItem,
  offer?: Pick<TalentCardOffer, "status">,
  now = Date.now(),
): OpportunityStage {
  if (item.cancelled_at || item.passed_over_at || item.status === "rejected")
    return "closed";
  if (offer && ["declined", "withdrawn", "expired"].includes(offer.status))
    return "closed";
  if (offer?.status === "accepted" || item.selected_at) return "responded";
  if (
    item.card.status === "archived" ||
    (item.card.expires_at && new Date(item.card.expires_at).getTime() <= now)
  )
    return item.status === "accepted" ? "responded" : "closed";
  if (offer && ["pending_business", "pending_talent"].includes(offer.status))
    return "bidding";
  return item.status === "accepted" ? "responded" : "pending";
}
