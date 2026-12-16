import React from "react";
import {
  DarkTheme,
  DefaultTheme,
  NavigationContainer,
  type LinkingOptions,
} from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import * as Linking from "expo-linking";
import { useAuth } from "../auth/AuthContext";
import { RealtimeProvider } from "../realtime/RealtimeProvider";
import { Shell } from "../components/Shell";
import { Loading } from "../components/ui";
import { usePrefs } from "../prefs";
import { WEB_ORIGIN } from "../config";
import {
  AcceptInviteScreen,
  ChangePasswordScreen,
  ForgotPasswordScreen,
  LockScreen,
  RequestAccessScreen,
  LoginScreen,
  ResetPasswordScreen,
} from "../screens/auth";
import {
  BoardScreen,
  DashboardScreen,
  DelegationsScreen,
  MyTasksScreen,
  NotificationsScreen,
  ReviewScreen,
  SearchScreen,
  TaskDetailScreen,
} from "../screens/tasks";
import { AnalyticsScreen, DailyReportScreen } from "../screens/insights";
import {
  HelpArticleScreen,
  HelpScreen,
  ProfileScreen,
  ProfileSecurityScreen,
  SupportScreen,
  TicketDetailScreen,
} from "../screens/support";
import {
  AuditScreen,
  CategoriesScreen,
  HierarchyScreen,
  OfficesScreen,
  SystemHealthScreen,
  UsersScreen,
} from "../screens/admin";
import { SettingsScreen } from "../screens/settings";
import { SecurityScreen } from "../screens/CreateSearchSecurity";
import { TicketsScreen } from "../screens/MoreScreens";
import type { AuthStackParams, MainStackParams } from "./types";

const AuthStack = createNativeStackNavigator<AuthStackParams>();
const MainStack = createNativeStackNavigator<MainStackParams>();

const linking: LinkingOptions<AuthStackParams> = {
  prefixes: [Linking.createURL("/"), "hawlhaye://", WEB_ORIGIN],
  config: { screens: { AcceptInvite: "accept-invite", ResetPassword: "reset-password" } },
};

/** Every main screen renders inside the app Shell (header, drawer, bell, dock). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function inShell<P extends object>(C: React.ComponentType<any>, active: keyof MainStackParams) {
  return function Wrapped(props: P) {
    return (
      <Shell active={active}>
        <C {...props} />
      </Shell>
    );
  };
}

const SBoard = inShell(BoardScreen, "Board");
const SMyTasks = inShell(MyTasksScreen, "MyTasks");
const SDelegations = inShell(DelegationsScreen, "Delegations");
const SReview = inShell(ReviewScreen, "Review");
const SDailyReport = inShell(DailyReportScreen, "DailyReport");
const SAnalytics = inShell(AnalyticsScreen, "Analytics");
const SDashboard = inShell(DashboardScreen, "Dashboard");
const SSupport = inShell(SupportScreen, "Support");
const STicketDetail = inShell(TicketDetailScreen, "Support");
const STickets = inShell(TicketsScreen, "Support");
const SHelp = inShell(HelpScreen, "Help");
const SHelpArticle = inShell(HelpArticleScreen, "Help");
const SProfile = inShell(ProfileScreen, "Profile");
const SProfileSecurity = inShell(ProfileSecurityScreen, "Profile");
const SChangePassword = inShell(ChangePasswordScreen, "Profile");
const SSecurity = inShell(SecurityScreen, "Settings");
const STaskDetail = inShell(TaskDetailScreen, "Board");
const SSearch = inShell(SearchScreen, "Board");
const SNotifications = inShell(NotificationsScreen, "Board");
const SUsers = inShell(UsersScreen, "Users");
const SOffices = inShell(OfficesScreen, "Offices");
const SCategories = inShell(CategoriesScreen, "Categories");
const SHierarchy = inShell(HierarchyScreen, "Hierarchy");
const SAudit = inShell(AuditScreen, "Audit");
const SSystemHealth = inShell(SystemHealthScreen, "SystemHealth");
const SSettings = inShell(SettingsScreen, "Settings");

function MainNavigator() {
  return (
    <RealtimeProvider>
      <MainStack.Navigator screenOptions={{ headerShown: false, animation: "fade" }}>
        <MainStack.Screen name="Board" component={SBoard} />
        <MainStack.Screen name="MyTasks" component={SMyTasks} />
        <MainStack.Screen name="Delegations" component={SDelegations} />
        <MainStack.Screen name="Review" component={SReview} />
        <MainStack.Screen name="DailyReport" component={SDailyReport} />
        <MainStack.Screen name="Analytics" component={SAnalytics} />
        <MainStack.Screen name="Dashboard" component={SDashboard} />
        <MainStack.Screen name="Support" component={SSupport} />
        <MainStack.Screen name="TicketDetail" component={STicketDetail} />
        <MainStack.Screen name="Tickets" component={STickets} />
        <MainStack.Screen name="Help" component={SHelp} />
        <MainStack.Screen name="HelpArticle" component={SHelpArticle} />
        <MainStack.Screen name="Profile" component={SProfile} />
        <MainStack.Screen name="ProfileSecurity" component={SProfileSecurity} />
        <MainStack.Screen name="ChangePassword" component={SChangePassword} />
        <MainStack.Screen name="Security" component={SSecurity} />
        <MainStack.Screen name="TaskDetail" component={STaskDetail} />
        <MainStack.Screen name="Search" component={SSearch} />
        <MainStack.Screen name="Notifications" component={SNotifications} />
        <MainStack.Screen name="Users" component={SUsers} />
        <MainStack.Screen name="Offices" component={SOffices} />
        <MainStack.Screen name="Categories" component={SCategories} />
        <MainStack.Screen name="Hierarchy" component={SHierarchy} />
        <MainStack.Screen name="Audit" component={SAudit} />
        <MainStack.Screen name="SystemHealth" component={SSystemHealth} />
        <MainStack.Screen name="Settings" component={SSettings} />
      </MainStack.Navigator>
    </RealtimeProvider>
  );
}

export function RootNavigator() {
  const { status, user } = useAuth();
  const { palette: c, theme } = usePrefs();
  const base = theme === "light" ? DefaultTheme : DarkTheme;
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      background: c.app,
      card: c.panel,
      text: c.primary,
      border: c.border,
      primary: c.accent,
    },
  };

  let body: React.ReactNode;
  if (status === "loading") body = <Loading />;
  else if (status === "locked") body = <LockScreen />;
  else if (status === "signedOut") {
    body = (
      <AuthStack.Navigator screenOptions={{ headerShown: false }}>
        <AuthStack.Screen name="Login" component={LoginScreen} />
        <AuthStack.Screen name="RequestAccess" component={RequestAccessScreen} />
        <AuthStack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
        <AuthStack.Screen name="ResetPassword" component={ResetPasswordScreen} />
        <AuthStack.Screen name="AcceptInvite" component={AcceptInviteScreen} />
      </AuthStack.Navigator>
    );
  } else if (user?.mustChangePassword) body = <ChangePasswordScreen forced />;
  else body = <MainNavigator />;

  return (
    <NavigationContainer theme={navTheme} linking={linking}>
      {body}
    </NavigationContainer>
  );
}
