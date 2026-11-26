"use client";
import TalentOpportunities from "@/components/subscriptions/TalentOpportunities";
import PartnerLockedView from "@/components/partner/PartnerLockedView";
import { usePartnerAccess } from "@/hooks/usePartnerProgram";
export default function OpportunitiesPage() {
  const { locked } = usePartnerAccess();
  return locked ? (
    <PartnerLockedView variant="subscription" />
  ) : (
    <TalentOpportunities />
  );
}
