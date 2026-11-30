import { prisma } from "../lib/prisma";

type SettingsCache = {
  data: Awaited<ReturnType<typeof prisma.systemSettings.findUnique>>;
  expiresAt: number;
};

let cache: SettingsCache | null = null;

export async function getSystemSettings() {
  const now = Date.now();
  if (cache && cache.expiresAt > now) {
    return cache.data;
  }

  let settings = await prisma.systemSettings.findUnique({
    where: { id: "global" },
  });

  if (!settings) {
    settings = await prisma.systemSettings.create({
      data: { id: "global" },
    });
  }

  cache = { data: settings, expiresAt: now + 10_000 }; // 10 second cache
  return settings;
}

export function invalidateSettingsCache() {
  cache = null;
}

// ── MAINTENANCE MODE ENFORCEMENT ──────────────────────────────
