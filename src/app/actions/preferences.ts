"use server";

import { getOrCreateProfile } from "@/lib/auth";
import { db } from "@/lib/db";
import { GLOBAL_SANDBOX_PREF_KEY, SANDBOX_MODES, type SandboxMode } from "@/lib/providers";

const SERIES_PROVIDER_KEY_PATTERN = /^provider:(movie|tv):[^:\s]{1,64}$/;
const MAX_KEY_LENGTH = 96;

function isSandboxMode(value: string): value is SandboxMode {
  return SANDBOX_MODES.includes(value as SandboxMode);
}

function isAllowedPrefKey(key: string): boolean {
  if (key.length > MAX_KEY_LENGTH) return false;
  return key === GLOBAL_SANDBOX_PREF_KEY || SERIES_PROVIDER_KEY_PATTERN.test(key);
}

export async function getPreferences(keys: string[]) {
  try {
    const profile = await getOrCreateProfile();
    if (!profile) return { success: true, data: {} as Record<string, string> };

    const wanted = [...new Set(keys.filter(isAllowedPrefKey))];
    if (wanted.length === 0) return { success: true, data: {} as Record<string, string> };

    const rows = await db.userPreference.findMany({
      where: { profileId: profile.id, key: { in: wanted } },
      select: { key: true, value: true },
    });
    const data: Record<string, string> = {};
    for (const row of rows) data[row.key] = row.value;
    return { success: true, data };
  } catch (error) {
    console.error("Failed to fetch user preferences:", error);
    return { success: false, error: "Failed to load preferences" };
  }
}

export async function setPreference(key: string, value: string) {
  try {
    const profile = await getOrCreateProfile();
    if (!profile) return { success: false, requiresAuth: true };
    if (!isAllowedPrefKey(key) || typeof value !== "string" || value.length === 0 || value.length > MAX_KEY_LENGTH) {
      return { success: false, error: "Invalid preference" };
    }

    if (key === GLOBAL_SANDBOX_PREF_KEY) {
      if (!isSandboxMode(value)) return { success: false, error: "Invalid sandbox mode" };
    } else {
      const provider = await db.provider.findUnique({
        where: { key: value },
        select: { key: true },
      });
      if (!provider) return { success: false, error: "Unknown provider" };
    }

    await db.userPreference.upsert({
      where: { profileId_key: { profileId: profile.id, key } },
      update: { value },
      create: { profileId: profile.id, key, value },
    });
    return { success: true };
  } catch (error) {
    console.error("Failed to save user preference:", error);
    return { success: false, error: "Failed to save preference" };
  }
}
