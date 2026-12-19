export interface UserProfileRecord {
  id: string;
  email: string;
  display_name: string;
  is_active: boolean;
  deactivated_at: string | null;
}

export interface SchoolSummary {
  id: string;
  code: string;
  name: string;
  school_type: 'public' | 'private' | 'suc_lab';
  status: 'active' | 'inactive' | 'archived';
  require_dual_approval: boolean;
  timezone: string;
}

export interface RoleSummary {
  id: string;
  role_key: string;
  label: string;
  is_platform_role: boolean;
  permissions: string[];
}

export interface SchoolMembershipRecord {
  id: string;
  school_id: string;
  status: 'active' | 'suspended' | 'ended';
  effective_from: string;
  effective_to: string | null;
  school: SchoolSummary;
  roles: RoleSummary[];
}

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  message?: string;
}
