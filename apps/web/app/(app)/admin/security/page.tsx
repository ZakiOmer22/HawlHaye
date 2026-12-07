import { redirect } from "next/navigation";

// This page now lives inside Settings.
export default function Page() {
  redirect("/admin/settings?tab=security_check");
}
