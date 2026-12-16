import { data } from "./client";

export interface SummaryData {
  totalTasks: number;
  completed: number;
  completionRate: number;
  overdueTasks: number;
  dueSoonTasks: number;
  avgCompletionDays: number;
  onTimeRate: number;
  byStatus: Record<string, number>;
  workload: {
    id: string;
    name: string;
    total: number;
    active: number;
    blocked: number;
    review: number;
  }[];
  blockedTasks: {
    id: string;
    code: string;
    title: string;
    reason: string | null;
    days: number;
    owner: string;
  }[];
  pendingReview: { id: string; code: string; title: string; days: number; owner: string }[];
  timeline: { date: string; created: number; completed: number }[];
}

export interface SystemData {
  totalUsers: number;
  activeUsers: number;
  inactiveUsers: number;
  newTasks7d: number;
  failedLogins24h: number;
  lockedAccounts: number;
  recentEvents: {
    id: string;
    action: string;
    actor: string;
    actorRole: string | null;
    createdAt: string;
  }[];
}

export interface UptimeMonitor {
  id: number;
  name: string;
  url: string | null;
  status: "up" | "down" | "paused" | "unknown";
  uptime: { day: number | null; week: number | null; month: number | null };
  avgResponseMs: number | null;
  lastDownAt: string | null;
}

export interface UptimeData {
  mode: "data" | "link" | "none";
  statusPageUrl: string | null;
  overall: {
    uptime30d: number | null;
    monitorsDown: number;
    totalMonitors: number;
    avgResponseMs: number | null;
  } | null;
  monitors: UptimeMonitor[];
  generatedAt: string;
}

export interface DailyReport {
  id: string;
  reportDate: string;
  body: string;
  submittedAt: string;
  late: boolean;
  attachmentUrl?: string;
}

export interface MyReportState {
  today: string;
  requiredToday: boolean;
  deadline: string;
  report: DailyReport | null;
  history: DailyReport[];
}

export type CoordinatorReportStatus = "SUBMITTED" | "LATE" | "MISSING" | "NOT_REQUIRED";

export interface CoordinatorStatus {
  id: string;
  fullName: string;
  role: string;
  office: { name: string } | null;
  status: CoordinatorReportStatus;
  report: DailyReport | null;
}

export interface OverviewState {
  date: string;
  required: boolean;
  deadline: string;
  coordinators: CoordinatorStatus[];
}

export const InsightsApi = {
  summary: (qs: string) => data<SummaryData>(`/reports/summary?${qs}`),
  system: () => data<SystemData>("/reports/system"),
  uptime: () => data<UptimeData>("/reports/uptime"),
  myReport: () => data<MyReportState>("/daily-reports/me"),
  saveMyReport: (body: string, attachmentUrl?: string) =>
    data<DailyReport>("/daily-reports/me", {
      method: "PUT",
      body: { body, attachmentUrl },
    }),
  overview: (date?: string) => data<OverviewState>(`/daily-reports${date ? `?date=${date}` : ""}`),
};
