// Apple app-site association: lets the iOS app use passkeys for this site's domain.
// Vercel env: APPLE_APP_IDS = "TEAMID.so.edu.cecit.hawlhaye" (comma-separated).
export const dynamic = "force-dynamic";

export function GET() {
  const ids = (process.env.APPLE_APP_IDS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  return Response.json({ webcredentials: { apps: ids } });
}
