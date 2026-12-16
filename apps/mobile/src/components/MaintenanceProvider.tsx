import React, { createContext, useContext, useEffect, useState, useCallback } from "react";
import { MaintenanceScreen } from "./MaintenanceScreen";
import { API_URL } from "../config";
import { useAuth } from "../auth/AuthContext";

// ADDED 'export' HERE
export interface Branding {
  logoUrl?: string | null;
  primaryColor?: string | null;
  universityName?: string;
}

interface MaintenanceContextType {
  triggerMaintenance: (branding?: Branding) => void;
}

const MaintenanceContext = createContext<MaintenanceContextType>({
  triggerMaintenance: () => {},
});

export const useMaintenance = () => useContext(MaintenanceContext);

// Stable event bus so the API client can trigger this without React hooks
export const maintenanceEvents = {
  trigger: (_branding?: Branding) => {},
};

export function MaintenanceProvider({ children }: { children: React.ReactNode }) {
  const [isMaintenance, setIsMaintenance] = useState(false);
  const [branding, setBranding] = useState<Branding | null>(null);
  const { logout } = useAuth();

  const checkStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/v1/categories`);
      if (res.status !== 503 && res.status !== 500) {
        setIsMaintenance(false);
      }
    } catch {
      /* ignore */
    }
  }, []);

  const triggerMaintenance = useCallback((newBranding?: Branding) => {
    if (newBranding) setBranding(newBranding);
    setIsMaintenance(true);
  }, []);

  // Bind the event bus to the React state
  useEffect(() => {
    maintenanceEvents.trigger = triggerMaintenance;
    return () => {
      maintenanceEvents.trigger = () => {};
    };
  }, [triggerMaintenance]);

  // Poll every 5 seconds if we are in maintenance
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (isMaintenance) {
      interval = setInterval(checkStatus, 5000);
    }
    return () => {
      if (interval) clearInterval(interval);
    };
  }, [isMaintenance, checkStatus]);

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      /* empty */
    }
    setIsMaintenance(false);
  };

  if (isMaintenance) {
    return <MaintenanceScreen branding={branding} onRetry={checkStatus} onLogout={handleLogout} />;
  }

  return (
    <MaintenanceContext.Provider value={{ triggerMaintenance }}>
      {children}
    </MaintenanceContext.Provider>
  );
}
