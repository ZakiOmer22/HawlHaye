"use client";

import { useEffect, useState, useCallback } from "react";
import { MaintenanceScreen } from "./MaintenanceScreen";
import { api } from "@/lib/api";

interface Branding {
  logoUrl?: string | null;
  primaryColor?: string | null;
  universityName?: string;
}

export function MaintenanceProvider({ children }: { children: React.ReactNode }) {
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [branding, setBranding] = useState<Branding | null>(null);

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/api/v1/categories`,
      );
      if (res.status !== 503) {
        setIsMaintenance(false);
      }
    } catch {
      /* ignore */
    }

    try {
      const meRes = await fetch(
        `${process.env.NEXT_PUBLIC_API_URL || "http://localhost:4000"}/api/v1/auth/me`,
      );
      if (meRes.ok) {
        const json = await meRes.json();
        if (json?.data?.branding) setBranding(json.data.branding);
      }
    } catch {
      /* ignore */
    }
  }, []);

  // THIS IS THE LOGOUT LOGIC
  const handleLogout = async () => {
    try {
      await api("/auth/logout", { method: "POST" });
    } catch {
      /* ignore */
    }
    window.location.href = "/login"; // Force full reload to clear maintenance state
  };

  useEffect(() => {
    const handleMaintenance = () => {
      setIsMaintenance(true);
      checkStatus();
    };

    window.addEventListener("maintenance_mode", handleMaintenance);

    let interval: NodeJS.Timeout;
    if (isMaintenance) {
      interval = setInterval(checkStatus, 5000);
    }

    return () => {
      window.removeEventListener("maintenance_mode", handleMaintenance);
      if (interval) clearInterval(interval);
    };
  }, [isMaintenance, checkStatus]);

  if (isMaintenance) {
    // PASSING onLogout HERE SO THE BUTTON SHOWS
    return <MaintenanceScreen branding={branding} onRetry={checkStatus} onLogout={handleLogout} />;
  }

  return <>{children}</>;
}
