import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../generated/prisma/client";
import { currentOrgId } from "./tenant";

const globalForPrisma = globalThis as unknown as {
  base?: PrismaClient;
};

const adapter = new PrismaPg({
  connectionString: process.env.DATABASE_URL,
});

const base =
  globalForPrisma.base ??
  new PrismaClient({
    adapter,
    log: process.env.NODE_ENV === "development" ? ["warn", "error"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.base = base;
}

/** Models that carry an orgId column. Keep in sync with prisma/schema.prisma. */
export const TENANT_MODELS = new Set<string>([
  "Office",
  "Category",
  "User",
  "AdministratorAssignment",
  "DailyReport",
  "Task",
  "Delegation",
  "Comment",
  "Attachment",
  "TaskEvent",
  "AuditLog",
  "Notification",
  "Invite",
  "SystemSettings",
  "Ticket",
  "TicketReply",
]);

type AnyArgs = {
  where?: Record<string, unknown>;
  data?: unknown;
  create?: Record<string, unknown>;
};

const WHERE_OPS = new Set([
  "findUnique",
  "findUniqueOrThrow",
  "findFirst",
  "findFirstOrThrow",
  "findMany",
  "count",
  "aggregate",
  "groupBy",
  "update",
  "updateMany",
  "updateManyAndReturn",
  "delete",
  "deleteMany",
]);

/**
 * Tenant-isolated client. Inside an authenticated request (see requireAuth) every read/update/delete on a
 * tenant model is restricted to the caller's organization and every create stamps it. Outside a request
 * context (login by e-mail, invite/reset tokens, scripts) it behaves like the plain client; use
 * `prismaUnscoped` to make that explicit.
 */
export const prisma = base.$extends({
  name: "tenant-isolation",
  query: {
    $allModels: {
      async $allOperations({ model, operation, args, query }) {
        const orgId = currentOrgId();
        if (!orgId || !TENANT_MODELS.has(model)) return query(args);

        const a = { ...(args as AnyArgs) };
        if (WHERE_OPS.has(operation)) {
          a.where = { ...(a.where ?? {}), orgId };
        } else if (operation === "create") {
          a.data = { ...(a.data as object), orgId };
        } else if (operation === "createMany" || operation === "createManyAndReturn") {
          a.data = Array.isArray(a.data)
            ? (a.data as object[]).map((d) => ({ ...d, orgId }))
            : { ...(a.data as object), orgId };
        } else if (operation === "upsert") {
          a.where = { ...(a.where ?? {}), orgId };
          a.create = { ...(a.create ?? {}), orgId };
        }
        return query(a as typeof args);
      },
    },
  },
});

/** The raw client: no tenant filtering. Only for platform-operator code and pre-auth flows. */
export const prismaUnscoped = base;

/** Transaction client type of the tenant-isolated client. */
export type TxClient = Parameters<Parameters<typeof prisma.$transaction>[0]>[0];
