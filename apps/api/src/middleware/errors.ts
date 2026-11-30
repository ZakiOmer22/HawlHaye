import type { NextFunction, Request, Response } from "express";
import { randomUUID } from "node:crypto";
import { ZodError } from "zod";
import { Prisma } from "../generated/prisma/client";
import multer from "multer";
import { logger } from "../lib/logger";

export class HttpError extends Error {
  constructor(
    public status: number,
    message: string,
    public code = "error",
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export class UploadRejectedError extends Error {
  constructor(
    message: string,
    public code = "upload_rejected",
  ) {
    super(message);
    this.name = "UploadRejectedError";
  }
}

function fail(
  res: Response,
  status: number,
  body: { error: string } & Record<string, unknown>,
): void {
  res.locals.errorCode = body.error;
  res.status(status).json(body);
}

export function notFound(_req: Request, res: Response): void {
  fail(res, 404, { error: "not_found", message: "Route not found" });
}

function isBodyParserError(err: unknown): err is { type: string; status: number; message: string } {
  return (
    typeof err === "object" &&
    err !== null &&
    typeof (err as { type?: unknown }).type === "string" &&
    typeof (err as { status?: unknown }).status === "number"
  );
}

function isClientHttpError(err: unknown): err is { status: number; expose?: boolean } {
  if (typeof err !== "object" || err === null) return false;

  const status = (err as { status?: unknown }).status;
  return typeof status === "number" && status >= 400 && status < 500;
}

const STATUS_CODES: Record<number, string> = {
  400: "invalid_request",
  401: "unauthenticated",
  403: "forbidden",
  404: "not_found",
  405: "method_not_allowed",
  413: "payload_too_large",
  415: "unsupported_media_type",
  429: "too_many_requests",
};

export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  if (res.headersSent) {
    next(err);
    return;
  }

  // 1. Zod validation errors
  if (err instanceof ZodError) {
    fail(res, 400, {
      error: "validation_failed",
      issues: err.issues.map((issue) => ({
        path: issue.path,
        message: issue.message,
      })),
    });
    return;
  }

  // 2. Explicit upload rejection
  if (err instanceof UploadRejectedError) {
    fail(res, 400, {
      error: err.code,
      message: err.message,
    });
    return;
  }

  // 3. Multer errors
  if (err instanceof multer.MulterError) {
    switch (err.code) {
      case "LIMIT_FILE_SIZE":
        fail(res, 413, {
          error: "file_too_large",
          message: "Uploaded file exceeds the allowed size.",
        });
        return;

      case "LIMIT_FILE_COUNT":
      case "LIMIT_UNEXPECTED_FILE":
        fail(res, 400, {
          error: "invalid_file_upload",
          message: "Unexpected or too many files.",
        });
        return;

      default:
        fail(res, 400, {
          error: "upload_failed",
          message: "The upload could not be processed.",
        });
        return;
    }
  }

  // 4. Body-parser payload too large
  if (isBodyParserError(err) && err.type === "entity.too.large") {
    fail(res, 413, {
      error: "payload_too_large",
      message: "Request body exceeds the allowed limit.",
    });
    return;
  }

  // 5. Malformed JSON
  if (isBodyParserError(err) && err.type === "entity.parse.failed") {
    fail(res, 400, {
      error: "invalid_json",
      message: "Malformed JSON body.",
    });
    return;
  }

  // 6. Other body-parser errors
  if (isBodyParserError(err) && err.status >= 400 && err.status < 500) {
    fail(res, 400, {
      error: "invalid_request",
      message: "Invalid request body.",
    });
    return;
  }

  // 7. CORS rejection
  if (err instanceof Error && err.message === "Not allowed by CORS") {
    fail(res, 403, {
      error: "cors_rejected",
      message: "Origin not allowed.",
    });
    return;
  }

  // 8. Prisma known request errors
  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    switch ((err as Prisma.PrismaClientKnownRequestError).code) {
      case "P2002":
        fail(res, 409, {
          error: "conflict",
          message: "A record with this unique value already exists.",
        });
        return;

      case "P2025":
        fail(res, 404, {
          error: "not_found",
          message: "Record not found.",
        });
        return;

      case "P2003":
        fail(res, 400, {
          error: "invalid_reference",
          message: "Related record does not exist.",
        });
        return;
    }
  }

  // 9. Expected application errors
  if (err instanceof HttpError) {
    fail(res, err.status, {
      error: err.code,
      message: err.message,
    });
    return;
  }

  // 10. Other library-generated client errors
  if (isClientHttpError(err)) {
    const status = err.status;

    fail(res, status, {
      error: STATUS_CODES[status] ?? "invalid_request",
      message: "The request could not be processed.",
    });
    return;
  }

  // 11. Unexpected errors
  const correlationId = randomUUID();
  const userId = (req as Request & { user?: { id: string } }).user?.id;

  logger.error(
    {
      correlationId,
      userId,
      method: req.method,
      // Do not log query strings (they can contain sensitive data).
      path: req.originalUrl.split("?")[0],
      err: err instanceof Error ? err.message : String(err),
      stack:
        process.env.NODE_ENV === "production"
          ? undefined
          : err instanceof Error
            ? err.stack
            : undefined,
    },
    "Unhandled server error",
  );

  fail(res, 500, {
    error: "internal_error",
    message: `An unexpected error occurred. Reference: ${correlationId}`,
    correlationId,
  });
}
