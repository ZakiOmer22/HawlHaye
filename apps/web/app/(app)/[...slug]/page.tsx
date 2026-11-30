import { NotFoundContent } from "@/components/layout/NotFoundContent";

// Unmatched URLs inside the signed-in area render the 404 INSIDE the app shell (sidebar + header).
export const metadata = { title: "Page not found" };

export default function AppNotFound() {
  return <NotFoundContent />;
}
