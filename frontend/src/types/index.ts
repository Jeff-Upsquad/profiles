export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export interface User {
  id: string;
  email: string;
  role: 'talent' | 'business' | 'admin' | 'agency' | 'squad_member' | 'squad_manager';
  full_name?: string;
  agency_name?: string;
  company_name?: string;
  industry?: string;
  business_note?: string;
  business_location?: string;
  default_currency?: string | null;
  approval_status?: ApprovalStatus;
  wants_jobs?: boolean;
  partner_approval_status?: ApprovalStatus | null;
  must_reset_password?: boolean;
  must_change_password?: boolean;
  auto_approve_signups?: boolean;
  onboarding_completed?: boolean;
  is_active?: boolean;
  /** Set when the application was cancelled (unanswered change requests). */
  application_cancelled_at?: string | null;
  application_cancelled_reason?: string | null;
  /** Programs locked because a stage time limit ran out (empty when active). */
  stage_inactivity?: StageInactivity[];
  skip_onboarding?: boolean;
  signup_form_type?: string | null;
  signup_categories?: string[];
  contact_person_name?: string;
  contact_email?: string;
  contact_phone?: string;
}

export interface StageInactivity {
  track: 'partner' | 'jobs';
  program: string;
  stage: string;
  stage_label: string;
  /** "complete your basic profile" — what they have to do next. */
  task: string | null;
  /** "2 days" — time they get once reactivated; null when the stage isn't timed. */
  deadline: string | null;
  inactive_at: string;
  days_inactive: number;
  cancel_at: string;
  cancels_in: string;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Category {
  id: string;
  name: string;
  slug: string;
  description?: string;
  icon?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FieldOption {
  id: string;
  label: string;
  value: string;
  sort_order: number;
}

export interface ValidationRules {
  min?: number;
  max?: number;
  min_length?: number;
  max_length?: number;
  pattern?: string;
  allowed_types?: string[];
  max_file_size?: number;
}

export interface CategoryField {
  id: string;
  category_id: string;
  field_key: string;
  field_label: string;
  field_type: 'text' | 'textarea' | 'number' | 'currency' | 'email' | 'phone' | 'select' | 'multi_select' | 'file_upload' | 'date' | 'experience';
  is_required: boolean;
  is_active: boolean;
  sort_order: number;
  placeholder?: string;
  helper_text?: string;
  validation_rules?: ValidationRules;
  options?: FieldOption[];
}

export interface CategoryWithFields extends Category {
  fields: CategoryField[];
}

export type ProfileStatus = 'draft' | 'pending_review' | 'changes_requested' | 'approved' | 'rejected' | 'inactive';

/** One item the reviewer asked the talent to fix (status = changes_requested). */
export interface RequestedChange {
  key: string;
  section: string;
  label: string;
  message: string;
  note?: string | null;
}

export interface GhostSourceProfile {
  id: string;
  category_id: string;
  category: Category;
  status: ProfileStatus;
  field_data: Record<string, any>;
  created_at: string;
  updated_at: string;
  portfolio_items: PortfolioItem[];
}

export interface Profile {
  id: string;
  user_id: string;
  category_id: string;
  category?: Category;
  status: ProfileStatus;
  is_active?: boolean;
  field_data: Record<string, any>;
  rejection_reason?: string;
  requested_changes?: RequestedChange[] | null;
  changes_requested_at?: string | null;
  resubmitted_at?: string | null;
  /** Approved profile edited by the talent — stays live while the update is reviewed. */
  live_changes_pending?: boolean;
  submitted_at?: string;
  reviewed_at?: string | null;
  created_at: string;
  updated_at: string;
  is_ghost?: boolean;
  source_designer_profile_id?: string | null;
  source_editor_profile_id?: string | null;
  source_profiles?: GhostSourceProfile[];
  tier?: 'junior' | 'pro' | 'Top Talents' | 'custom' | null;
  tier_custom?: string | null;
  /** Only on the talent's own profile list (GET /talent/profiles). */
  portfolio_count?: number;
}

export interface TalentSignupData {
  signup_categories?: string[];
  signup_role?: string;
  signup_ref?: string;
  email: string;
  password: string;
  full_name: string;
  phone: string;
  otp: { challenge_id: string; code: string };
  country?: string;
  state?: string;
  current_district?: string;
  age?: number;
  gender?: string;
  native_place?: string;
  current_location?: string;
  languages_spoken?: { language: string; proficiency: string }[];
}

export interface BusinessSignupData {
  email: string;
  password: string;
  company_name: string;
  company_website?: string;
  industry?: string;
  company_size?: string;
  contact_person_name: string;
  contact_email: string;
  contact_phone?: string;
}

export interface AgencySignupData {
  email: string;
  password: string;
  agency_name: string;
  contact_person?: string;
  phone?: string;
  website?: string;
  location?: string;
}

export interface PresignedUrlResponse {
  uploadUrl: string;
  fileUrl: string;
}

// Providers we currently accept new pastes from — currently scoped to
// YouTube only. Historical rows in the database may carry other provider
// values (the DB CHECK constraint still permits 'youtube' | 'vimeo' |
// 'loom' | 'gdrive' | 'dropbox'); display components fall back via
// `legacyProviderDisplayName` from @/lib/videoEmbed.
export type PortfolioVideoProvider = 'youtube';

export type PortfolioSourceType = 'upload' | 'link';

/** One media file inside a portfolio post (ordered in `PortfolioItem.media`). */
export interface PortfolioMedia {
  url: string;
  file_type: 'image' | 'pdf' | 'video';
  file_name: string;
  source_type?: PortfolioSourceType;
  provider?: string | null;
  external_url?: string | null;
  embed_url?: string | null;
  thumbnail_url?: string | null;
}

export interface PortfolioItem {
  id: string;
  profile_id: string;
  skill_name: string;
  file_url: string;
  /** 'text' = a text-only post; its body is in `caption` and file_url is empty. */
  file_type: 'image' | 'pdf' | 'video' | 'text';
  file_name: string;
  sort_order: number;
  /** Optional caption shown with the work in the profile feed. */
  caption?: string | null;
  /** Ordered media for the post (image/video/PDF carousel). Empty for text posts. */
  media?: PortfolioMedia[];
  /** New axis: which genre (template_categories.name) the item was uploaded under. */
  category_name?: string | null;
  /** Skills demonstrated in this video (from portfolio_item_skills). */
  skills?: string[];
  // External-link video fields (present when source_type === 'link').
  source_type?: PortfolioSourceType;
  // String (not the union) so legacy 'gdrive' rows still type-check.
  provider?: string | null;
  external_url?: string | null;
  embed_url?: string | null;
  thumbnail_url?: string | null;
  admin_is_active?: boolean;
  admin_comment?: string | null;
}
