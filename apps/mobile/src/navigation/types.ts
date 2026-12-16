export type AuthStackParams = {
  Login: undefined;
  RequestAccess: undefined;
  ForgotPassword: undefined;
  ResetPassword: { token?: string } | undefined;
  AcceptInvite: { token?: string } | undefined;
};

/** One route per web page (see apps/web/app). Screens never wrap themselves in <Shell>; RootNavigator does. */
export type MainStackParams = {
  Board: undefined;
  MyTasks: undefined;
  Delegations: undefined;
  Review: undefined;
  DailyReport: undefined;
  Analytics: undefined; // web /reports ("Analytics dashboard")
  Dashboard: undefined; // web /dashboard (personal)
  Support: undefined;
  TicketDetail: { id: string };
  Tickets: undefined;
  Help: undefined;
  HelpArticle: { category: string; articleId: string };
  Profile: undefined;
  ProfileSecurity: undefined; // web /profile/security
  ChangePassword: undefined;
  Security: undefined;
  TaskDetail: { id: string };
  Search: undefined;
  Notifications: undefined;
  Users: undefined;
  Offices: undefined;
  Categories: undefined;
  Hierarchy: undefined; // web /admin/hierarchy ("Reporting Lines")
  Audit: undefined;
  SystemHealth: undefined; // web /admin/system
  Settings: { tab?: string } | undefined; // web /admin/settings?tab=
};

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace ReactNavigation {
    interface RootParamList extends MainStackParams, AuthStackParams {}
  }
}
