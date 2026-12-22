"use client";

import { createContext, type ReactNode, useContext } from "react";
import type { ProfileFacts } from "@/components/shell/profile-summary";

const ProfileContext = createContext<ProfileFacts | null>(null);

export function ProfileProvider({
  profile,
  children,
}: {
  profile: ProfileFacts;
  children: ReactNode;
}) {
  return <ProfileContext value={profile}>{children}</ProfileContext>;
}

export function useProfile(): ProfileFacts {
  const profile = useContext(ProfileContext);
  if (!profile) throw new Error("useProfile needs a ProfileProvider");
  return profile;
}
