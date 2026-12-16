import React, { useCallback, useEffect, useState } from "react";
import { View } from "react-native";
import { Banner, Button } from "../../components/ui";
import { useAuth } from "../../auth/AuthContext";
import { AuthLayout } from "./shared";

/** Biometric / device-credential gate shown when the app is re-opened with a live session. */
export function LockScreen() {
  const { unlock, logout } = useAuth();
  const [failed, setFailed] = useState(false);
  const go = useCallback(async () => {
    setFailed(!(await unlock()));
  }, [unlock]);
  useEffect(() => {
    void go();
  }, [go]);
  return (
    <AuthLayout
      title="HAWLHAYE is locked."
      subtitle="Authenticate to continue to your workspace."
      icon="lock-closed-outline"
      hideFooter
    >
      <View style={{ gap: 16 }}>
        {failed ? <Banner tone="danger">Authentication failed or was cancelled.</Banner> : null}
        <Button title="Unlock" onPress={() => void go()} />
        <Button title="Sign out" variant="ghost" onPress={() => void logout()} />
      </View>
    </AuthLayout>
  );
}
