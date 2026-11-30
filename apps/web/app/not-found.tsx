import { NotFoundContent } from "@/components/layout/NotFoundContent";

// Fallback for signed-out / outside-shell 404s.
export default function NotFound() {
  return (
    <div className="bg-app">
      <NotFoundContent />
    </div>
  );
}
