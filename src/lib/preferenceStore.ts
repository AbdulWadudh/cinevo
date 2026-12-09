"use client";

import { storageKey } from "@/config";
import {
  GLOBAL_SANDBOX_PREF_KEY,
  SANDBOX_MODES,
  type SandboxMode,
  seriesProviderPrefKey,
} from "@/lib/providers";
import { safeStorage } from "@/lib/safeStorage";

const KEY = storageKey("preferences:v1");

type PrefMap = Record<string, string>;

let map: PrefMap | null = null;

function ensure(): PrefMap {
  if (map) return map;
  try {
    const raw = safeStorage.get(KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : {};
    map =
      parsed !== null && typeof parsed === "object" && !Array.isArray(parsed)
        ? (parsed as PrefMap)
        : {};
  } catch {
    map = {};
  }
  return map;
}

function commit(): void {
  safeStorage.set(KEY, JSON.stringify(map ?? {}));
}

export function getLocalPreference(key: string): string | null {
  const value = ensure()[key];
  return typeof value === "string" && value.length > 0 ? value : null;
}

export function setLocalPreference(key: string, value: string): void {
  ensure()[key] = value;
  commit();
}

export function getLocalSeriesProvider(mediaType: "movie" | "tv", mediaId: string): string | undefined {
  return getLocalPreference(seriesProviderPrefKey(mediaType, mediaId)) ?? undefined;
}

export function setLocalSeriesProvider(mediaType: "movie" | "tv", mediaId: string, providerKey: string): void {
  setLocalPreference(seriesProviderPrefKey(mediaType, mediaId), providerKey);
}

export function getLocalGlobalSandbox(): SandboxMode | null {
  const value = getLocalPreference(GLOBAL_SANDBOX_PREF_KEY);
  return value !== null && SANDBOX_MODES.includes(value as SandboxMode)
    ? (value as SandboxMode)
    : null;
}

export function setLocalGlobalSandbox(mode: SandboxMode): void {
  setLocalPreference(GLOBAL_SANDBOX_PREF_KEY, mode);
}
