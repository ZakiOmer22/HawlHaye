import { Router } from "express";
import { z } from "zod";
import { sendContactEmail } from "../../lib/mailer";
import { asyncHandler } from "../../middleware/async";
import { requireAuth } from "../../middleware/auth";
import { strictLimiter } from "../../middleware/rateLimiter";

export const contactRouter = Router();

const contactSchema = z
  .object({
    name: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(254),
    phone: z.string().trim().min(5).max(40),
    company: z.string().trim().min(2).max(160),
    inquiryType: z.string().trim().max(80),
    message: z.string().trim().min(10).max(5000),
  })
  .strict();

// Users must be logged in to contact sales
contactRouter.use(requireAuth);

contactRouter.post(
  "/",
  strictLimiter,
  asyncHandler(async (req, res) => {
    const input = contactSchema.parse(req.body);

    await sendContactEmail(
      input.name,
      input.email,
      input.phone,
      input.company,
      input.inquiryType,
      input.message,
    );

    res.status(204).end();
  }),
);
