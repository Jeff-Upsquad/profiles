"use client";
import { useState } from "react";
import DashboardLayout from "@/components/layout/DashboardLayout";
import Badge from "@/components/ui/Badge";
import Button from "@/components/ui/Button";
import Modal from "@/components/ui/Modal";
import Input from "@/components/ui/Input";
import Textarea from "@/components/ui/Textarea";
import Card from "@/components/ui/Card";
import { WhatsAppUpdatesControl } from "@/components/subscriptions/TalentOffersView";
import { OpportunitiesList } from "@/components/subscriptions/TalentOpportunities";
import SubscriptionCardContent from "@/components/subscriptions/SubscriptionCardContent";
import CreatorAssignmentBrief from "@/components/subscriptions/CreatorAssignmentBrief";
import type {
  SubscriptionCardContentShape,
  SubscriptionCardItem,
} from "@/hooks/useSubscriptionCards";
import type { TalentCardOffer } from "@/hooks/useAssignmentOffers";
const accounts = [
  { platform: "Instagram", followers: 18400 },
  { platform: "YouTube", followers: 4200 },
];
const date = (days: number) =>
  new Date(Date.now() + days * 86400000).toISOString();
const creatorBrief = {
  brand_name: "Cocoa Tree Chocolates",
  subscription_name: "Social Media Creator",
  business_nature: "Food & beverages",
  customer_location: "Kochi, Kerala",
  notes:
    "Small-batch chocolate makers using Idukki cocoa. We sell online and through cafés across Kerala, mostly to people aged 20 to 35 who buy gifts.",
  requirement_note:
    "We’re launching a new dark chocolate range for Christmas. Show an unboxing and an honest first-taste reaction, and tag our page in every post. Mention that it’s made with Idukki cocoa.",
  target_languages: ["English", "Malayalam"],
  assignment_details: {
    start_date: date(3).slice(0, 10),
    deadline: date(14).slice(0, 10),
    duration: "2-week campaign",
  },
  additional_requirements: {
    channels: ["Instagram", "YouTube"],
    service_count: ["Brand promotion × 3"],
    creator_formats: ["Reels / Shorts", "Stories"],
    creator_levels: [
      "Below 5,000 (INR 3,000)",
      "5,000 to 10,000 (INR 6,000)",
      "10,000 to 25,000 (INR 15,000)",
      "25,000 to 50,000 (INR 25,000)",
    ],
    creator_niches: ["Food", "Lifestyle"],
    audience_location: ["Kerala"],
    desired_age: ["20–35"],
    usage_rights: [
      "Reuse on brand channels: 12 months.",
      "Paid advertising: 6 months.",
      "No exclusivity.",
      "Approval required before posting.",
    ],
    reference_links: ["https://www.instagram.com/"],
  },
};
function item(
  id: string,
  brand: string,
  type: "subscription" | "assignment",
  status: SubscriptionCardItem["status"] = "pending",
  price?: number,
  creator = false,
): SubscriptionCardItem {
  return {
    id,
    status,
    responded_at: status === "pending" ? null : date(-2),
    cancelled_at: null,
    passed_over_at: null,
    selected_at: null,
    card: {
      id: "card-" + id,
      external_id: id,
      status: "active",
      published_at: date(-3),
      expires_at: date(6),
      card_type: type,
      content: creator
        ? { ...creatorBrief, brand_name: brand }
        : {
            brand_name: brand,
            subscription_name:
              type === "subscription"
                ? "Social Media Management"
                : "Product photoshoot",
            plan_name: type === "subscription" ? "Growth plan" : "1 day",
            monthly_price: price,
            price_label: price
              ? `₹${price.toLocaleString("en-IN")}${type === "subscription" ? " / month" : ""}`
              : undefined,
          },
    },
  };
}
type ExampleRole = "all" | "designer" | "video" | "accountant" | "creator";
const exampleRoles: { key: ExampleRole; label: string }[] = [
  { key: "all", label: "All examples" },
  { key: "designer", label: "Designers" },
  { key: "video", label: "Video editors" },
  { key: "accountant", label: "Accountants" },
  { key: "creator", label: "Social media creators" },
];
function example(
  id: string,
  brand: string,
  role: Exclude<ExampleRole, "all">,
  type: "subscription" | "assignment",
  title: string,
  summary: string,
  price: number | undefined,
  details: SubscriptionCardContentShape = {},
  status: SubscriptionCardItem["status"] = "pending",
): SubscriptionCardItem {
  const base = item(id, brand, type, status, price);
  return {
    ...base,
    card: {
      ...base.card,
      content: {
        ...base.card.content,
        demo_role: role,
        subscription_name: title,
        plan_name: summary,
        requirement_note: summary,
        currency: "INR",
        target_languages: ["English", "Malayalam"],
        business_nature: "Local business",
        customer_location: "Kochi, Kerala",
        ...details,
      },
    },
  };
}
const initial = [
  example(
    "d-sub",
    "Malabar Bakes",
    "designer",
    "subscription",
    "Graphic Designer",
    "Growth plan · 20 social posts + 4 ad creatives / month",
    18000,
    {
      requirement_note:
        "Create a consistent visual identity for our bakery’s social channels, with weekly batches of posts and seasonal promotional creatives.",
      working_days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
      hours_label: "2 hours / day",
      custom_deliverables: [
        "20 social media posts per month",
        "4 advertising creatives per month",
        "Editable Figma or Adobe source files",
        "Two rounds of revisions",
      ],
      additional_requirements: {
        categories: ["Social media design", "Advertising design"],
        tools: ["Figma", "Adobe Photoshop"],
      },
    },
  ),
  example(
    "d-assignment",
    "Urban Thread",
    "designer",
    "assignment",
    "Brand Identity Designer",
    "Logo + brand guidelines · one-time project",
    15000,
    {
      requirement_note:
        "Build a fresh identity for our clothing label, including a versatile logo and a practical guide for packaging and digital use.",
      custom_deliverables: [
        "Primary logo and alternate lockup",
        "Colour palette and typography",
        "12-page brand guidelines",
        "Print-ready and editable source files",
      ],
      assignment_details: {
        deadline: date(12).slice(0, 10),
        duration: "2 weeks",
      },
      additional_requirements: {
        categories: ["Brand identity", "Logo design"],
        tools: ["Adobe Illustrator"],
      },
    },
  ),
  example(
    "ui-assignment",
    "Lagoon Interiors",
    "designer",
    "assignment",
    "UI / UX Designer",
    "5-page website redesign · one-time project",
    undefined,
    {
      requirement_note:
        "Redesign our interior design studio’s website in Figma. Please propose a quote covering desktop and mobile layouts.",
      custom_deliverables: [
        "Homepage and four inner pages",
        "Desktop and mobile layouts",
        "Clickable Figma prototype",
        "Developer handoff",
      ],
      pricing_mode: "unpriced",
      assignment_details: {
        deadline: date(18).slice(0, 10),
        duration: "3 weeks",
      },
      additional_requirements: {
        categories: ["UI design", "UX design"],
        tools: ["Figma"],
      },
    },
  ),
  example(
    "v-sub",
    "Kochi Fitness Studio",
    "video",
    "subscription",
    "Video Editor",
    "Monthly plan · 12 reels + 2 long-form videos",
    24000,
    {
      requirement_note:
        "Turn our weekly workout footage into engaging social videos with captions, music and a consistent look.",
      custom_deliverables: [
        "12 vertical reels per month",
        "2 YouTube videos up to 8 minutes",
        "Captions, sound mix and colour correction",
        "Two revisions per video",
      ],
      working_days: ["Mon", "Tue", "Wed", "Thu", "Fri"],
      additional_requirements: {
        tools: ["Adobe Premiere Pro", "DaVinci Resolve"],
        categories: ["Reel editing", "YouTube editing"],
      },
    },
  ),
  example(
    "v-assignment",
    "Backwater Stays",
    "video",
    "assignment",
    "Video Editor",
    "Property launch film · 1 video + 3 cutdowns",
    12000,
    {
      requirement_note:
        "Edit our property footage into a cinematic launch video and short versions for Instagram. Footage and brand assets will be supplied.",
      custom_deliverables: [
        "One 90-second property film",
        "Three 15-second social cutdowns",
        "Colour grade and licensed music",
        "1080p and 4K exports",
      ],
      assignment_details: {
        deadline: date(8).slice(0, 10),
        duration: "1 week",
      },
      additional_requirements: {
        tools: ["DaVinci Resolve"],
        categories: ["Travel video editing", "Colour grading"],
      },
    },
  ),
  example(
    "a-sub",
    "Spice Route Foods",
    "accountant",
    "subscription",
    "Accountant",
    "Monthly bookkeeping · up to 200 transactions",
    10000,
    {
      requirement_note:
        "Maintain accurate monthly books for our food business and provide a clear view of cash flow and outstanding payments.",
      custom_deliverables: [
        "Up to 200 transactions per month",
        "Bank reconciliation",
        "Accounts payable and receivable report",
        "Monthly profit and loss statement",
      ],
      working_days: ["Mon", "Wed", "Fri"],
      additional_requirements: {
        accounting_software: ["Tally Prime", "Zoho Books"],
        skills: ["Bookkeeping", "Bank reconciliation"],
      },
    },
  ),
  example(
    "a-assignment",
    "Coastal Crafts",
    "accountant",
    "assignment",
    "Accountant",
    "Quarter-end reconciliation · one-time project",
    6500,
    {
      requirement_note:
        "Reconcile the previous quarter’s sales, purchase and bank records, and prepare a clean summary of differences.",
      custom_deliverables: [
        "Reconcile three months of transactions",
        "Identify missing entries and duplicates",
        "Outstanding balances report",
        "Final reconciliation summary",
      ],
      assignment_details: {
        deadline: date(10).slice(0, 10),
        duration: "10 days",
      },
      additional_requirements: {
        accounting_software: ["Tally Prime"],
        skills: ["Reconciliation", "Financial reporting"],
      },
    },
  ),
  example(
    "c1",
    "Cocoa Tree Chocolates",
    "creator",
    "assignment",
    "Social Media Creator",
    "Brand promotion × 3 · Reels and Stories",
    undefined,
    { ...creatorBrief, demo_role: "creator" },
  ),
  example(
    "c-sub",
    "Nila Organics",
    "creator",
    "subscription",
    "Social Media Creator",
    "Monthly collaboration · 4 reels + 8 stories",
    22000,
    {
      requirement_note:
        "Create a recurring series featuring our skincare range. Share honest product experiences and respond to audience questions.",
      custom_deliverables: [
        "4 Instagram reels per month",
        "8 Instagram stories per month",
        "Brand tags and required disclosures",
        "Draft approval before publishing",
      ],
      additional_requirements: {
        channels: ["Instagram"],
        creator_formats: ["Reels", "Stories"],
        service_count: ["4 reels + 8 stories per month"],
        usage_rights: [
          "Organic reposting on brand channels for 3 months. No paid ads.",
        ],
      },
    },
  ),
  example(
    "c8",
    "Green Leaf Ayurveda",
    "designer",
    "assignment",
    "Packaging Designer",
    "3 product labels · quote awaiting brand",
    18000,
    {},
    "accepted",
  ),
  example(
    "accepted-video",
    "Kochi Coffee House",
    "video",
    "assignment",
    "Video Editor",
    "6 product reels · accepted",
    9500,
    {},
    "accepted",
  ),
  example(
    "declined-accountant",
    "Fresh Catch Seafood",
    "accountant",
    "assignment",
    "Accountant",
    "Annual account cleanup · declined",
    8000,
    {},
    "rejected",
  ),
  {
    ...example(
      "closed-creator",
      "Thrissur Silks",
      "creator",
      "subscription",
      "Social Media Creator",
      "Monthly festival campaign · cancelled",
      16000,
    ),
    cancelled_at: date(-2),
  },
];
export default function OpportunitiesPreview() {
  const [items, setItems] = useState(initial);
  const [selected, setSelected] = useState<SubscriptionCardItem | null>(null);
  const [exampleRole, setExampleRole] = useState<ExampleRole>("all");
  const creator = exampleRole === "creator";
  const visibleItems =
    exampleRole === "all"
      ? items
      : items.filter((item) => item.card.content.demo_role === exampleRole);
  const [whatsapp, setWhatsapp] = useState(true);
  const [action, setAction] = useState<"accept" | "counter" | "decline" | null>(
    null,
  );
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [result, setResult] = useState("");
  const [offers, setOffers] = useState<TalentCardOffer[]>([
    {
      recipient_id: "c8",
      status: "pending_business",
      current_amount: { amount: 18000, currency: "INR", period: "project" },
    } as TalentCardOffer,
  ]);
  const finish = () => {
    if (!selected || !action) return;
    const status = action === "decline" ? "rejected" : "accepted";
    setItems((old) =>
      old.map((i) =>
        i.id === selected.id ? { ...i, status, responded_at: date(0) } : i,
      ),
    );
    if (action === "counter")
      setOffers((old) => [
        ...old.filter((o) => o.recipient_id !== selected.id),
        {
          recipient_id: selected.id,
          status: "pending_business",
          current_amount: {
            amount: Number(amount),
            currency: "INR",
            period:
              selected.card.card_type === "subscription"
                ? "per_month"
                : "project",
          },
        } as TalentCardOffer,
      ]);
    setResult(
      action === "counter"
        ? `Counter-offer of ₹${Number(amount).toLocaleString("en-IN")} moved to Bidding.`
        : action === "accept"
          ? "Offer accepted. You can find it in Responded."
          : "Offer declined. You can find it in Closed.",
    );
    setAction(null);
    setSelected(null);
  };

  const navigation = [
    { label: "Dashboard", path: "M3 12l9-9 9 9M5 10v10h14V10M9 20v-6h6v6" },
    {
      label: "Opportunities",
      path: "M4 6h16v14H4V6Zm0 8h4l2 3h4l2-3h4M8 6V3h8v3",
    },
    { label: "Job Openings", path: "M3 7h18v13H3V7Zm5 0V3h8v4M3 12l9 3 9-3" },
    {
      label: "Basic Profile",
      path: "M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a8 8 0 0 1 16 0v2",
    },
    { label: "Job Profiles", path: "M5 3h14v18H5V3Zm4 5h6m-6 4h6m-6 4h4" },
    {
      label: "My Clients",
      path: "M3 21h18M5 21V7h14v14M9 7V3h6v4M9 11h1m4 0h1m-6 4h1m4 0h1",
    },
  ];
  const reset = () => {
    setItems(initial);
    setOffers([
      {
        recipient_id: "c8",
        status: "pending_business",
        current_amount: { amount: 18000, currency: "INR", period: "project" },
      } as TalentCardOffer,
    ]);
    setResult("");
    setSelected(null);
  };
  const sidebar = (
    <aside className="hidden w-60 flex-col border-r border-[#E7E7EA] bg-white md:flex">
      <div className="flex items-center gap-2.5 border-b border-[#E7E7EA] px-5 py-4">
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-[#0a0a0a] text-[11px] font-bold text-white">
          SH
        </span>
        <div>
          <p className="font-[family-name:var(--font-jakarta)] text-[14px] font-semibold tracking-[-0.02em] text-[#0a0a0a]">
            SquadHire
          </p>
          <p className="text-[10px] text-[#a3a3a3]">Powered by UpSquad</p>
        </div>
      </div>
      <nav
        className="flex flex-1 flex-col gap-0.5 p-3"
        aria-label="Talent navigation"
      >
        {navigation.map((n, index) => (
          <div key={n.label}>
            {(index === 1 || index === 3) && (
              <div className="my-2 h-px bg-[#E7E7EA]" />
            )}
            <button
              type="button"
              disabled={n.label !== "Opportunities"}
              onClick={() => setSelected(null)}
              aria-current={n.label === "Opportunities" ? "page" : undefined}
              className={`font-[family-name:var(--font-inter)] flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium ${n.label === "Opportunities" ? "bg-[#F5F5F6] text-[#0a0a0a] shadow-[0_1px_3px_0_rgba(0,0,0,0.1)]" : "text-[#525252]"}`}
            >
              <svg
                className="h-[18px] w-[18px] shrink-0"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={1.75}
              >
                <path strokeLinecap="round" strokeLinejoin="round" d={n.path} />
              </svg>
              <span className="flex-1">{n.label}</span>
              {n.label === "Opportunities" && (
                <Badge variant="indigo">
                  {
                    items.filter(
                      (i) => i.status === "pending" && !i.cancelled_at,
                    ).length
                  }
                </Badge>
              )}
            </button>
          </div>
        ))}
      </nav>
      <div className="border-t border-[#E7E7EA] p-4">
        <p className="text-xs font-medium text-[#525252]">Talent workspace</p>
        <p className="mt-1 text-[11px] text-[#737373]">
          Local preview · sample data
        </p>
      </div>
    </aside>
  );
  const selectedCreator =
    selected?.card.content.demo_role === "creator" &&
    selected.card.card_type === "assignment";
  const quoteMode = selected?.card.content.pricing_mode === "unpriced";
  return (
    <DashboardLayout hideNavbar hideMobileSidebar sidebarContent={sidebar}>
      <div className="space-y-6 pb-24 md:pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#E7E7EA] pb-4">
          <div className="flex items-center gap-2">
            <Badge variant="blue">Local preview</Badge>
            <span className="text-xs text-[#737373]">Sample offers</span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {exampleRoles.map((role) => (
              <Button
                key={role.key}
                size="sm"
                variant={exampleRole === role.key ? "primary" : "outline"}
                onClick={() => {
                  setExampleRole(role.key);
                  setSelected(null);
                }}
              >
                {role.label}
              </Button>
            ))}
            <Button size="sm" variant="ghost" onClick={reset}>
              Reset preview
            </Button>
          </div>
        </div>
        {result && (
          <div
            role="status"
            className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700"
          >
            {result}
          </div>
        )}
        {!selected ? (
          <OpportunitiesList
            items={visibleItems}
            offers={offers}
            accounts={accounts}
            creator={creator}
            preview
            whatsAppControl={
              <WhatsAppUpdatesControl
                enabled={whatsapp}
                onToggle={() => setWhatsapp(!whatsapp)}
              />
            }
            onSelect={(item) => {
              setSelected(item);
              setResult("");
            }}
          />
        ) : (
          <>
            <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>
              ← Back to opportunities
            </Button>
            <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
              <Card padding={false} className="overflow-hidden">
                <header className="tint-purple px-5 py-5">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge variant="blue">
                      {selected.card.card_type === "assignment"
                        ? "Assignment"
                        : "Subscription"}
                    </Badge>
                    <Badge
                      variant={
                        selected.status === "pending"
                          ? "yellow"
                          : selected.status === "accepted"
                            ? "green"
                            : "gray"
                      }
                    >
                      {selected.cancelled_at
                        ? "Closed"
                        : selected.status === "pending"
                          ? "Awaiting your response"
                          : selected.status === "accepted"
                            ? "Accepted"
                            : "Declined"}
                    </Badge>
                  </div>
                  <h1 className="mt-3 font-[family-name:var(--font-jakarta)] text-xl font-semibold tracking-[-0.02em] text-[#0a0a0a]">
                    {String(selected.card.content.brand_name)}
                  </h1>
                  <p className="mt-1 text-sm text-[#525252]">
                    {selectedCreator
                      ? "Food & beverages · Kochi, Kerala"
                      : "Review the service and terms below"}
                  </p>
                  <dl className="mt-4 grid grid-cols-2 overflow-hidden rounded-xl border border-[#E7E7EA] bg-white">
                    {[
                      [
                        "Deliverables",
                        selectedCreator
                          ? "3 brand promotions"
                          : String(
                              selected.card.content.plan_name || "As agreed",
                            ),
                      ],
                      [
                        "Respond by",
                        new Date(selected.card.expires_at!).toLocaleDateString(
                          "en-IN",
                        ),
                      ],
                    ].map(([label, value]) => (
                      <div
                        key={label}
                        className="px-3.5 py-3 last:border-l last:border-[#E7E7EA]"
                      >
                        <dt className="text-[10px] font-semibold uppercase tracking-wide text-[#737373]">
                          {label}
                        </dt>
                        <dd className="mt-1 text-sm font-semibold text-[#0a0a0a]">
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </header>
                <div className="p-4 sm:p-5">
                  {selectedCreator ? (
                    <CreatorAssignmentBrief
                      content={{
                        ...selected.card.content,
                        card_type: "assignment",
                      }}
                      previewAccounts={accounts}
                    />
                  ) : (
                    <SubscriptionCardContent
                      content={{
                        ...selected.card.content,
                        card_type: selected.card.card_type,
                        price_label:
                          selected.card.card_type === "subscription"
                            ? undefined
                            : selected.card.content.price_label,
                      }}
                      hideIdentity
                      polishedSections
                    />
                  )}
                </div>
              </Card>
              <Card className="sticky top-5">
                <p className="text-xs font-medium text-[#737373]">Your offer</p>
                <h2 className="mt-2 font-[family-name:var(--font-jakarta)] text-lg font-semibold text-[#0a0a0a]">
                  {String(selected.card.content.brand_name)}
                </h2>
                <p className="mt-2 text-sm leading-6 text-[#737373]">
                  Review the brief and confirm your response.
                </p>
                {selected.status === "pending" && !selected.cancelled_at ? (
                  <div className="mt-5 space-y-2">
                    {!quoteMode && (
                      <Button
                        className="w-full"
                        onClick={() => setAction("accept")}
                      >
                        Accept offer
                      </Button>
                    )}
                    <Button
                      className="w-full"
                      variant="outline"
                      onClick={() => setAction("counter")}
                    >
                      {quoteMode ? "Submit quote" : "Counter-offer · 3 left"}
                    </Button>
                    <Button
                      className="w-full"
                      variant="ghost"
                      onClick={() => setAction("decline")}
                    >
                      Decline
                    </Button>
                  </div>
                ) : (
                  <p className="mt-5 text-sm text-[#737373]">
                    This offer has already been responded to or closed.
                  </p>
                )}
              </Card>
            </div>
          </>
        )}
      </div>
      <Modal
        open={!!action}
        onClose={() => setAction(null)}
        title={
          action === "counter"
            ? quoteMode
              ? "Submit your quote"
              : "Propose your rate"
            : action === "accept"
              ? "Accept this offer?"
              : "Decline this offer?"
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            finish();
          }}
          className="space-y-4"
        >
          <p className="text-sm leading-6 text-[#737373]">
            This preview updates sample offers locally. It does not send a
            response to a brand.
          </p>
          {action === "counter" && (
            <>
              <Input
                id="preview-rate"
                label="Your proposed total rate (INR)"
                autoFocus
                required
                type="number"
                min="500"
                step="500"
                value={amount}
                onChange={(event) => setAmount(event.target.value)}
                placeholder="Enter amount"
              />
              <Textarea
                id="preview-note"
                label="Message to the brand"
                value={note}
                onChange={(event) => setNote(event.target.value)}
                placeholder="Tell the brand about your proposal"
              />
            </>
          )}
          <Button type="submit" className="w-full">
            {action === "counter"
              ? quoteMode
                ? "Submit quote"
                : "Send counter-offer"
              : action === "accept"
                ? "Accept offer"
                : "Decline offer"}
          </Button>
        </form>
      </Modal>
    </DashboardLayout>
  );
}
