import React, { useEffect } from "react";
import * as SplashScreen from "expo-splash-screen";
import { View, StatusBar } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import {
  useFonts,
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
} from "@expo-google-fonts/plus-jakarta-sans";
import { AuthProvider, useAuth } from "./src/auth/AuthContext";
import { PrefsProvider, usePrefs } from "./src/prefs";
import { RootNavigator } from "./src/navigation/RootNavigator";
// IMPORT THE PROVIDER
import { MaintenanceProvider } from "./src/components/MaintenanceProvider";

void SplashScreen.preventAutoHideAsync().catch(() => undefined);

function SplashGate() {
  const { status } = useAuth();
  useEffect(() => {
    if (status !== "loading") void SplashScreen.hideAsync().catch(() => undefined);
  }, [status]);
  return null;
}

function Root() {
  const { isRtl, palette } = usePrefs();
  return (
    <AuthProvider>
      {/* WRAP EVERYTHING IN THE MAINTENANCE PROVIDER */}
      <MaintenanceProvider>
        <View style={{ flex: 1, backgroundColor: palette.app, direction: isRtl ? "rtl" : "ltr" }}>
          <StatusBar barStyle="light-content" />
          <SplashGate />
          <RootNavigator />
        </View>
      </MaintenanceProvider>
    </AuthProvider>
  );
}

export default function App() {
  const [loaded] = useFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  if (!loaded) return null;
  return (
    <SafeAreaProvider>
      <PrefsProvider>
        <Root />
      </PrefsProvider>
    </SafeAreaProvider>
  );
}
