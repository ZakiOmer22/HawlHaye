import React from "react";
import { View } from "react-native";
import { Field, Txt } from "../../components/ui";
import { usePrefs } from "../../prefs";
import type { SystemSettings } from "../../api/settings";
import { Divider, FormGroup, SectionHeader, ToggleGroup } from "./shared";

export function SecurityTab({
  data,
  setData,
}: {
  data: SystemSettings;
  setData: (d: SystemSettings) => void;
}) {
  // Keep what the user types while editing; the web falls back to a default only when the box is empty.
  const [attempts, setAttempts] = React.useState(String(data.maxLoginAttempts));
  const { palette: c } = usePrefs();
  return (
    <View>
      <SectionHeader
        title="Authentication & Access"
        desc="Configure security policies and session management."
      />
      <ToggleGroup
        title="Enforce Two-Factor Authentication"
        desc="Require all users to set up 2FA before accessing the system."
        icon="lock-closed-outline"
        checked={data.enforce2FA}
        onChange={(v) => setData({ ...data, enforce2FA: v })}
      />
      <ToggleGroup
        title="Allow Public Registration"
        desc="If disabled, users can only join via email invitations."
        icon="person-remove-outline"
        checked={data.allowRegistration}
        onChange={(v) => setData({ ...data, allowRegistration: v })}
      />
      <Divider />
      <FormGroup label="Max Login Attempts" icon="person-remove-outline">
        <Field
          keyboardType="number-pad"
          value={attempts}
          onChangeText={(v) => {
            const clean = v.replace(/[^0-9]/g, "");
            setAttempts(clean);
            setData({ ...data, maxLoginAttempts: parseInt(clean, 10) || 5 });
          }}
          hint="1 - 20"
        />
      </FormGroup>
      <FormGroup label="Session Length" icon="time-outline">
        <Txt color={c.secondary}>Fixed by the platform (8 hours). Not configurable.</Txt>
      </FormGroup>
    </View>
  );
}
