import "server-only";

import { cache } from "react";
import { createClient } from "@/utils/supabase/server";
import type { MemberType, UserRole, UserStatus } from "@/types/db";

export interface UserProfile {
  id: number;
  class_id: number | null;
  username: string;
  role: UserRole;
  member_type: MemberType;
  status: UserStatus;
  mattermost_username: string | null;
}

export const getCurrentUser = cache(async () => {
  const supabase = await createClient();
  const {
    data: { user },
    error: authError,
  } = await supabase.auth.getUser();

  if (authError && authError.name !== "AuthSessionMissingError") {
    throw new Error(`Failed to verify Supabase session: ${authError.message}`);
  }

  if (!user) {
    return { user: null, profile: null };
  }

  const { data: profiles, error: profileError } =
    await supabase.rpc("current_profile");

  if (profileError) {
    throw new Error(`Failed to fetch user profile: ${profileError.message}`);
  }

  const profile = profiles?.[0] ?? null;
  return {
    user,
    profile,
  };
});

export const requireAuth = cache(async () => {
  const { user, profile } = await getCurrentUser();

  if (!user) {
    return { status: "UNAUTHENTICATED" as const, user: null, profile: null };
  }

  if (!profile || profile.status !== "ACTIVE") {
    return { status: "FORBIDDEN" as const, user, profile: null };
  }

  return { status: "AUTHORIZED" as const, user, profile };
});
