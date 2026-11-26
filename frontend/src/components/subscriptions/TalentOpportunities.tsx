"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import type { ReactNode } from "react";
import Badge from "@/components/ui/Badge";
import { useRouter } from "next/navigation";
import { isSocialMediaCreator } from "@/lib/creatorIdentity";
import { useAuth } from "@/context/AuthContext";
import { useMyProfiles } from "@/hooks/useProfiles";
import { coerceCreatorPlatforms } from "@/constants/creator-profile";
import {
  matchCreatorRates,
  type CreatorAccount,
} from "@/lib/creatorAssignmentRates";
import { isCreatorAssignment } from "./CreatorAssignmentBrief";
import {
  useMySubscriptionCards,
  type SubscriptionCardItem,
} from "@/hooks/useSubscriptionCards";
import {
  useTalentCardOffers,
  type TalentCardOffer,
  formatOfferAmount,
} from "@/hooks/useAssignmentOffers";
import { opportunityStage } from "@/lib/opportunityState";
import { WhatsAppUpdatesToggle } from "./TalentOffersView";
import BiddingListView from "./BiddingListView";

type Tab =
  | "all"
  | "subscriptions"
  | "assignments"
  | "bidding"
  | "responded"
  | "closed";
const tabs: { key: Tab; label: string }[] = [
  { key: "all", label: "All" },
  { key: "subscriptions", label: "Subscriptions" },
  { key: "assignments", label: "Assignments" },
  { key: "bidding", label: "Bidding" },
  { key: "responded", label: "Responded" },
  { key: "closed", label: "Closed" },
];
const text = (v: unknown) => (typeof v === "string" ? v : "");
const TINTS = [
  "tint-purple",
  "tint-blue",
  "tint-orange",
  "tint-green",
  "tint-pink",
  "tint-amber",
];
function tintFor(seed: string) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++)
    hash = (hash << 5) - hash + seed.charCodeAt(i);
  return TINTS[Math.abs(hash) % TINTS.length];
}
export function OpportunitiesList({
  items,
  offers = [],
  accounts = [],
  creator = false,
  initialTab = "all",
  preview = false,
  onSelect,
  whatsAppControl,
}: {
  items: SubscriptionCardItem[];
  offers?: TalentCardOffer[];
  accounts?: CreatorAccount[];
  creator?: boolean;
  initialTab?: Tab;
  preview?: boolean;
  onSelect?: (item: SubscriptionCardItem) => void;
  whatsAppControl?: ReactNode;
}) {
  const [tab, setTab] = useState<Tab>(initialTab);
  useEffect(() => {
    if (preview) return;
    const requested = new URLSearchParams(window.location.search).get("tab");
    const normalized =
      requested === "expired"
        ? "closed"
        : requested === "pending"
          ? initialTab
          : requested;
    if (tabs.some((t) => t.key === normalized)) setTab(normalized as Tab);
  }, [initialTab, preview]);
  const offerFor = (item: SubscriptionCardItem) =>
    offers.find((o) => o.recipient_id === item.id);
  const stage = (item: SubscriptionCardItem) =>
    opportunityStage(item, offerFor(item));
  const pending = items.filter((i) => stage(i) === "pending");
  const count = (key: Tab) =>
    key === "all"
      ? pending.length
      : key === "subscriptions" || key === "assignments"
        ? pending.filter(
            (i) =>
              i.card.card_type ===
              (key === "subscriptions" ? "subscription" : "assignment"),
          ).length
        : items.filter((i) => stage(i) === key).length;
  const visible = items.filter((i) =>
    tab === "all"
      ? stage(i) === "pending"
      : tab === "subscriptions" || tab === "assignments"
        ? stage(i) === "pending" &&
          i.card.card_type ===
            (tab === "subscriptions" ? "subscription" : "assignment")
        : stage(i) === tab,
  );
  return (
    <div className="space-y-6">
      <section className="hero-container hero-glow-orange relative overflow-hidden rounded-2xl border border-[#E7E7EA] bg-white px-5 py-6 sm:px-7 sm:py-7">
        <div className="hero-content">
          <div className="mb-2.5">
            <span className="eyebrow-rainbow">
              {pending.length > 0
                ? `${pending.length} pending offer${pending.length === 1 ? "" : "s"}`
                : "No pending offers"}
            </span>
          </div>
          <h1 className="font-[family-name:var(--font-jakarta)] text-[26px] font-semibold tracking-[-0.025em] leading-[1.15] text-[#0a0a0a] sm:text-[30px]">
            <span className="text-rainbow">Opportunities</span>.
          </h1>
          <p className="mt-1.5 font-[family-name:var(--font-jakarta)] text-sm leading-6 text-[#525252]">
            {creator
              ? "Brand collaborations matched to your platforms and follower range. Accept, counter or decline each one."
              : "Subscription plans and one-off assignments matched to your profile, in one place. Accept, decline or quote on each one."}
          </p>
        </div>
      </section>
      {creator && accounts.length > 0 && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[#E7E7EA] bg-[#FAFAFA] px-4 py-3 text-xs text-[#737373]">
          <span>Your rates are matched to</span>
          {accounts.map((a, i) => (
            <strong
              key={i}
              className="rounded-md bg-white px-2 py-1.5 font-medium text-[#0a0a0a]"
            >
              {a.platform} · {Number(a.followers).toLocaleString("en-IN")}{" "}
              followers
            </strong>
          ))}
          {!preview && (
            <Link
              href="/talent/profiles"
              className="ml-auto font-semibold underline underline-offset-4"
            >
              Update counts
            </Link>
          )}
        </div>
      )}
      {whatsAppControl ?? (!preview && <WhatsAppUpdatesToggle />)}
      <div
        className="flex w-full flex-nowrap items-center gap-0.5 overflow-x-auto rounded-lg border border-[#E7E7EA] bg-[#F5F5F6] p-1"
        role="tablist"
        aria-label="Opportunities"
      >
        {tabs.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            onClick={() => setTab(t.key)}
            className={`font-[family-name:var(--font-inter)] inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1 text-[12px] font-semibold transition-all duration-200 ${tab === t.key ? "bg-white text-[#0a0a0a] shadow-[0_1px_3px_0_rgba(0,0,0,0.1),0_1px_2px_-1px_rgba(0,0,0,0.1)]" : "text-[#525252] hover:bg-white/60"}`}
          >
            {t.label}
            {count(t.key) > 0 && (
              <span
                className={`rounded-full px-1.5 py-0.5 text-[10px] ${tab === t.key ? "bg-[#FFFAC2]" : "bg-[#E7E7EA]"}`}
              >
                {count(t.key)}
              </span>
            )}
          </button>
        ))}
      </div>
      {tab === "bidding" && !preview ? (
        <BiddingListView />
      ) : (
        <section>
          <h2 className="mb-4 text-[11px] font-semibold uppercase tracking-[.09em] text-[#a3a3a3]">
            {tab === "bidding"
              ? "Your bids"
              : tab === "responded"
                ? "Accepted by you"
                : tab === "closed"
                  ? "Expired, declined or cancelled"
                  : `Needs your response · ${visible.length}`}
          </h2>
          {visible.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[#E7E7EA] bg-white px-6 py-16 text-center">
              <p className="font-semibold text-[#0a0a0a]">Nothing here yet</p>
              <p className="mt-2 text-sm text-[#737373]">
                New offers and your responses will appear here.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3">
              {visible.map((item) => {
                const c = item.card.content,
                  type =
                    item.card.card_type === "assignment"
                      ? "assignment"
                      : "subscription",
                  brand = text(c.brand_name) || text(c.title) || "Opportunity",
                  isCreator = isCreatorAssignment({ ...c, card_type: type }),
                  groups = c.additional_requirements ?? {};
                const rates = isCreator
                  ? matchCreatorRates(
                      groups.channels ?? [],
                      accounts,
                      groups.creator_levels ?? [],
                    )
                  : [];
                const matched = rates
                  .filter((r) => r.rate)
                  .map((r) => `${r.rate} ${r.platform}`);
                const offer = offerFor(item),
                  price = offer
                    ? formatOfferAmount(offer.current_amount)
                    : matched.length
                      ? matched.join(" · ")
                      : text(c.price_label) ||
                        (typeof c.monthly_price === "number"
                          ? `₹${c.monthly_price.toLocaleString("en-IN")}${type === "subscription" ? " / month" : ""}`
                          : "");
                const s = stage(item),
                  badge =
                    s === "pending"
                      ? ""
                      : s === "bidding"
                        ? offer?.status === "pending_talent"
                          ? "Offer received"
                          : "Awaiting brand"
                        : s === "responded"
                          ? "Accepted"
                          : item.status === "rejected"
                            ? "Declined"
                            : item.cancelled_at
                              ? "Cancelled"
                              : "Closed";
                const body = (
                  <>
                    <div className="p-4">
                      <div className="flex items-start gap-3">
                        <span
                          className={`${tintFor(brand)} flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-xs font-semibold text-[#0a0a0a]`}
                        >
                          {brand
                            .split(" ")
                            .slice(0, 2)
                            .map((w) => w[0])
                            .join("")}
                        </span>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate font-[family-name:var(--font-jakarta)] text-[14px] font-semibold text-[#0a0a0a]">
                            {brand}
                          </h3>
                          <div className="mt-1.5 flex flex-wrap gap-1.5">
                            <Badge variant="blue">
                              {type === "assignment"
                                ? "Assignment"
                                : "Subscription"}
                            </Badge>
                            {badge && (
                              <Badge
                                variant={
                                  s === "responded"
                                    ? "green"
                                    : s === "bidding"
                                      ? "yellow"
                                      : item.status === "rejected"
                                        ? "red"
                                        : "gray"
                                }
                              >
                                {badge}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </div>
                      <p className="mt-4 text-xs leading-5 text-[#737373]">
                        {isCreator
                          ? (
                              groups.service_count ??
                              groups.creator_services ??
                              []
                            ).join(" · ")
                          : [text(c.subscription_name), text(c.plan_name)]
                              .filter(Boolean)
                              .join(" · ")}
                      </p>
                      {isCreator && (
                        <div className="mt-3 flex flex-wrap gap-1.5">
                          {(groups.channels ?? []).map((p) => (
                            <span
                              key={p}
                              className="rounded-md border border-[#E7E7EA] px-2 py-1 text-[10px] text-[#525252]"
                            >
                              {p}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                    <div className="mt-auto border-t border-[#E7E7EA] bg-[#FAFAFA] p-4">
                      <p className="text-[9px] font-semibold uppercase tracking-wider text-[#a3a3a3]">
                        {offer
                          ? "Your bid"
                          : isCreator
                            ? "Your matched rate"
                            : "Price"}
                      </p>
                      <p
                        className={`mt-1 text-xs font-semibold ${price ? "text-[#1F7E36]" : "text-[#737373]"}`}
                      >
                        {price || "Open to quotes"}
                      </p>
                      {s === "pending" && (
                        <div className="mt-3 flex items-center justify-between rounded-lg bg-[#0a0a0a] px-3 py-2 font-[family-name:var(--font-inter)] text-[11px] font-semibold text-white">
                          <span>{price ? "Review offer" : "Submit quote"}</span>
                          <span aria-hidden="true">↗</span>
                        </div>
                      )}
                    </div>
                  </>
                );
                const cls =
                  "flex min-h-52 flex-col overflow-hidden rounded-2xl border border-[#E7E7EA] bg-white text-left shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition hover:-translate-y-0.5 hover:shadow-[0_8px_20px_-6px_rgba(0,0,0,0.08)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0a0a0a] focus-visible:ring-offset-2";
                return onSelect ? (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSelect(item)}
                    className={cls}
                  >
                    {body}
                  </button>
                ) : (
                  <Link
                    key={item.id}
                    href={`/talent/opportunities/${item.id}?type=${type}`}
                    className={cls}
                  >
                    {body}
                  </Link>
                );
              })}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
export default function TalentOpportunities({
  initialTab = "all",
}: {
  initialTab?: Tab;
}) {
  const { user } = useAuth();
  const router = useRouter();
  const subscriptions = useMySubscriptionCards("all", "subscription");
  const assignments = useMySubscriptionCards("all", "assignment");
  const offers = useTalentCardOffers();
  const profiles = useMyProfiles();
  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("recipientId");
    if (!id) return;
    const item = [
      ...(subscriptions.data ?? []),
      ...(assignments.data ?? []),
    ].find((item) => item.id === id);
    if (item)
      router.replace(
        `/talent/opportunities/${encodeURIComponent(id)}?type=${item.card.card_type === "assignment" ? "assignment" : "subscription"}`,
      );
  }, [subscriptions.data, assignments.data, router]);

  const accounts = (profiles.data ?? [])
    .filter((p) => p.status === "approved")
    .flatMap((p) => coerceCreatorPlatforms(p.field_data?.creator_platforms));
  if (subscriptions.isLoading || assignments.isLoading || offers.isLoading)
    return (
      <div
        className="grid grid-cols-1 gap-4"
        aria-label="Loading opportunities"
      >
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            className="h-60 animate-pulse rounded-2xl bg-[#f0f0f0]"
          />
        ))}
      </div>
    );
  if (subscriptions.isError || assignments.isError || offers.isError)
    return (
      <div role="alert" className="rounded-2xl border bg-white p-8">
        <h1 className="font-semibold">Could not load opportunities</h1>
        <button
          onClick={() => {
            void subscriptions.refetch();
            void assignments.refetch();
            void offers.refetch();
          }}
          className="mt-3 text-sm underline"
        >
          Try again
        </button>
      </div>
    );
  return (
    <OpportunitiesList
      items={[...(subscriptions.data ?? []), ...(assignments.data ?? [])]}
      offers={offers.data ?? []}
      accounts={accounts}
      creator={isSocialMediaCreator(user) || accounts.length > 0}
      initialTab={initialTab}
    />
  );
}
