import React, { useState } from "react";
import { View, Text, TouchableOpacity, ActivityIndicator, StyleSheet, Image } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

interface MaintenanceScreenProps {
  branding?: {
    logoUrl?: string | null;
    primaryColor?: string | null;
    universityName?: string;
  } | null;
  onRetry?: () => void;
  onLogout?: () => void;
}

export function MaintenanceScreen({ branding, onRetry, onLogout }: MaintenanceScreenProps) {
  const [isRetrying, setIsRetrying] = useState(false);

  const primaryColor = branding?.primaryColor || "#e8bc69";
  const uniName = branding?.universityName || "University of Hargeisa";

  const handleRetry = () => {
    setIsRetrying(true);
    setTimeout(() => {
      if (onRetry) onRetry();
      setIsRetrying(false);
    }, 800);
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        {/* Branding Section */}
        <View style={styles.brandSection}>
          <View style={[styles.logoContainer, { borderColor: primaryColor + "40" }]}>
            {branding?.logoUrl ? (
              <Image source={{ uri: branding.logoUrl }} style={styles.logo} resizeMode="contain" />
            ) : (
              // NO EMOJIS. Using a building icon instead.
              <Ionicons name="business" size={48} color={primaryColor} />
            )}
          </View>
          <Text style={styles.title}>HAWLHAYE</Text>
          <Text style={[styles.subtitle, { color: primaryColor }]}>{uniName.toUpperCase()}</Text>
        </View>

        {/* Action Card */}
        <View style={styles.card}>
          <View style={styles.iconContainer}>
            <Ionicons name="server-outline" size={32} color="#F59E0B" />
          </View>

          <Text style={styles.cardTitle}>System Under Maintenance</Text>
          <Text style={styles.cardDesc}>
            The HAWLHAYE platform is currently undergoing scheduled upgrades. We apologize for the
            inconvenience and appreciate your patience.
          </Text>

          <TouchableOpacity
            style={[styles.retryButton, { backgroundColor: primaryColor }]}
            onPress={handleRetry}
            disabled={isRetrying}
            activeOpacity={0.8}
          >
            {isRetrying ? (
              <ActivityIndicator color="#111" size="small" />
            ) : (
              <Ionicons name="refresh" size={18} color="#111" />
            )}
            <Text style={styles.retryText}>
              {isRetrying ? "Checking Status..." : "Check Status Now"}
            </Text>
          </TouchableOpacity>

          {onLogout && (
            <TouchableOpacity style={styles.logoutButton} onPress={onLogout}>
              <Ionicons name="log-out-outline" size={18} color="#64748B" />
              <Text style={styles.logoutText}>Sign out</Text>
            </TouchableOpacity>
          )}

          <View style={styles.adminNote}>
            <Ionicons name="lock-closed-outline" size={12} color="#64748B" />
            <Text style={styles.adminNoteText}>Administrators retain full access</Text>
          </View>
        </View>
      </View>

      {/* Footer */}
      <View style={styles.footer}>
        <Ionicons name="shield-checkmark" size={14} color="#64748B" />
        <Text style={styles.footerText}>Secured by HAWLHAYE © {new Date().getFullYear()}</Text>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0F172A",
    justifyContent: "center",
    alignItems: "center",
    // Ensures it covers the whole screen if rendered conditionally
    position: "absolute",
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    zIndex: 9999,
  },
  content: {
    width: "100%",
    maxWidth: 400,
    paddingHorizontal: 24,
    alignItems: "center",
  },
  brandSection: {
    alignItems: "center",
    marginBottom: 32,
  },
  logoContainer: {
    width: 100,
    height: 100,
    borderRadius: 24,
    backgroundColor: "#FFFFFF",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 24,
    borderWidth: 1,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.3,
    shadowRadius: 20,
    elevation: 10,
  },
  logo: {
    width: 70,
    height: 70,
  },
  title: {
    fontSize: 40,
    fontWeight: "900",
    letterSpacing: -1,
    color: "#F8FAFC",
  },
  subtitle: {
    fontSize: 12,
    fontWeight: "bold",
    letterSpacing: 3,
    marginTop: 8,
  },
  card: {
    width: "100%",
    borderRadius: 24,
    padding: 32,
    alignItems: "center",
    backgroundColor: "#1E293B",
    borderWidth: 1,
    borderColor: "#334155",
  },
  iconContainer: {
    width: 64,
    height: 64,
    borderRadius: 16,
    backgroundColor: "rgba(245, 158, 11, 0.1)",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "rgba(245, 158, 11, 0.2)",
  },
  cardTitle: {
    fontSize: 22,
    fontWeight: "900",
    textAlign: "center",
    marginBottom: 12,
    color: "#F8FAFC",
  },
  cardDesc: {
    fontSize: 14,
    textAlign: "center",
    lineHeight: 22,
    marginBottom: 28,
    color: "#94A3B8",
  },
  retryButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    width: "100%",
    paddingVertical: 16,
    borderRadius: 12,
    marginBottom: 16,
    gap: 10,
  },
  retryText: {
    fontSize: 15,
    fontWeight: "bold",
    color: "#111",
  },
  logoutButton: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginBottom: 20,
  },
  logoutText: {
    fontSize: 14,
    fontWeight: "bold",
    color: "#64748B",
  },
  adminNote: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  adminNoteText: {
    fontSize: 10,
    fontWeight: "bold",
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#64748B",
  },
  footer: {
    position: "absolute",
    bottom: 32,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  footerText: {
    fontSize: 11,
    fontWeight: "bold",
    textTransform: "uppercase",
    letterSpacing: 1,
    color: "#64748B",
  },
});
