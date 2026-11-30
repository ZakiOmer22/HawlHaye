import { Router } from "express";
import { prisma } from "../../lib/prisma";
import { requireAuth } from "../../middleware/auth";
import { asyncHandler } from "../../middleware/async";

export const helpRouter = Router();

helpRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (_req, res) => {
    const categories = await prisma.helpCategory.findMany({
      orderBy: { order: "asc" },
      include: {
        articles: {
          where: { published: true },
          orderBy: { order: "asc" },
        },
      },
    });

    res.json({ data: categories });
  }),
);
