// Digital Asset Links: lets the Android app use passkeys for this site's domain.
// Vercel env: ANDROID_PACKAGE (default so.edu.cecit.hawlhaye), ANDROID_SHA256_CERTS (comma-separated).
export const dynamic = "force-dynamic";

export function GET() {
  const pkg = process.env.ANDROID_PACKAGE || "so.edu.cecit.hawlhaye";
  const certs = (process.env.ANDROID_SHA256_CERTS || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const body = certs.length
    ? [
        {
          relation: [
            "delegate_permission/common.get_login_creds",
            "delegate_permission/common.handle_all_urls",
          ],
          target: { namespace: "android_app", package_name: pkg, sha256_cert_fingerprints: certs },
        },
      ]
    : [];
  return Response.json(body);
}
