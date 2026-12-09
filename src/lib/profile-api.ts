import { requestApi } from "./api-client";

export type Profile = {
  displayName: string;
  dateOfBirth: string;
};

function isProfile(value: unknown): value is Profile {
  if (!value || typeof value !== "object") return false;
  const profile = value as Partial<Profile>;
  return (
    typeof profile.displayName === "string" &&
    profile.displayName.trim().length >= 2 &&
    /^\d{4}-\d{2}-\d{2}$/.test(profile.dateOfBirth ?? "")
  );
}

export async function requestProfile(userId: string, profile?: Profile): Promise<Profile | null> {
  const value: unknown = await requestApi(userId, "/profile", {
    body: profile,
    errorMessage: profile
      ? "Unable to save your profile. Please try again."
      : "Unable to load your profile. Please try again.",
  });
  if (value === null && !profile) return null;
  if (!isProfile(value)) throw new Error("The server returned an invalid profile.");
  if (
    profile &&
    (value.displayName !== profile.displayName || value.dateOfBirth !== profile.dateOfBirth)
  ) {
    throw new Error("The server did not save your profile. Please update the API.");
  }
  return value;
}
