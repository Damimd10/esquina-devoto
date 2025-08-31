import ky from "ky";
import type { Promotion } from "@esquina-devoto/types";

export function createApi(baseUrl: string, getToken?: () => Promise<string | null> | string | null) {
  const api = ky.create({
    prefixUrl: baseUrl,
    hooks: {
      beforeRequest: [
        async (req) => {
          if (getToken) {
            const t = await getToken();
            if (t) req.headers.set("Authorization", `Bearer ${t}`);
          }
        }
      ]
    }
  });

  return {
    getPromotions: () => api.get("promotions").json<Promotion[]>(),
    createRedeemIntent: (promotionId: string) =>
      api.post(`promotions/${promotionId}/redeem-intent`).json<{ token: string; expiresAt: string }>(),
    verifyRedeem: (token: string) =>
      api.post("redeem/verify", { json: { token } }).json<{ ok: boolean; userPoints: number }>(),
  };
}
