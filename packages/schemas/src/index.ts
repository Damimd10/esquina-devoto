import { z } from "zod";

export const redeemIntentRequest = z.object({
  promotionId: z.string().min(1)
});

export const redeemVerifyRequest = z.object({
  token: z.string().min(1)
});
