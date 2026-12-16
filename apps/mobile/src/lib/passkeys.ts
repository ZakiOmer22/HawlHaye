/**
 * Thin wrapper over react-native-passkeys. The native module is missing in Expo Go
 * and on unsupported OS versions, so everything is guarded and degrades to "not supported".
 */
import { Platform, TurboModuleRegistry } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";

const inExpoGo =
  Constants.executionEnvironment === ExecutionEnvironment.StoreClient ||
  Constants.appOwnership === "expo" ||
  Constants.appOwnership === "guest";

type Mod = typeof import("react-native-passkeys");
let mod: Mod | null | undefined;

function nativePasskeysPresent(): boolean {
  if (Platform.OS === "web") return false;
  try {
    return TurboModuleRegistry.get("ReactNativePasskeys") != null;
  } catch {
    return false;
  }
}

function load(): Mod | null {
  if (mod !== undefined) return mod;

  if (inExpoGo || Platform.OS === "web") {
    mod = null;
    return mod;
  }

  if (!nativePasskeysPresent()) {
    mod = null;
    return mod;
  }

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    mod = require("react-native-passkeys") as Mod;
  } catch {
    mod = null;
  }
  return mod;
}

export function passkeysSupported(): boolean {
  if (Platform.OS === "web") return false;
  try {
    return load()?.isSupported() ?? false;
  } catch {
    return false;
  }
}

export async function createPasskey(options: Record<string, unknown>): Promise<unknown | null> {
  const m = load();
  if (!m) throw new Error("Passkeys are not available in this build of the app.");
  return m.create(options as unknown as Parameters<Mod["create"]>[0]);
}

export async function getPasskey(options: Record<string, unknown>): Promise<unknown | null> {
  const m = load();
  if (!m) throw new Error("Passkeys are not available in this build of the app.");
  return m.get(options as unknown as Parameters<Mod["get"]>[0]);
}
