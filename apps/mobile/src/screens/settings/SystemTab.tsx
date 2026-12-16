import React from "react";
import { View } from "react-native";
import { Field } from "../../components/ui";
import type { SystemSettings } from "../../api/settings";
import { Divider, FormGroup, SectionHeader, ToggleGroup } from "./shared";

export function SystemTab({
  data,
  setData,
}: {
  data: SystemSettings;
  setData: (d: SystemSettings) => void;
}) {
  const [limit, setLimit] = React.useState(String(data.storageLimitMb));
  return (
    <View>
      <SectionHeader
        title="System Controls & Limits"
        desc="Global switches affecting platform availability and storage."
      />
      <ToggleGroup
        title="Maintenance Mode"
        desc="Blocks all non-admin access to the platform. Use only during critical upgrades."
        icon="alert-circle-outline"
        checked={data.maintenanceMode}
        onChange={(v) => setData({ ...data, maintenanceMode: v })}
        danger
      />
      <ToggleGroup
        title="Email Notifications"
        desc="Send transactional emails for assignments, alerts, and security events."
        icon="mail-outline"
        checked={data.emailNotifications}
        onChange={(v) => setData({ ...data, emailNotifications: v })}
      />
      <Divider />
      <FormGroup label="Global Storage Limit (MB)" icon="server-outline">
        <Field
          keyboardType="number-pad"
          value={limit}
          onChangeText={(v) => {
            const clean = v.replace(/[^0-9]/g, "");
            setLimit(clean);
            setData({ ...data, storageLimitMb: parseInt(clean, 10) || 10240 });
          }}
          hint="Maximum total storage allowed for all task attachments."
        />
      </FormGroup>
    </View>
  );
}
