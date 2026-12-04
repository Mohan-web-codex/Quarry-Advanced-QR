import { z } from "zod";

const vpaPattern = /^[a-zA-Z0-9._-]{2,128}@[a-zA-Z0-9.-]{2,64}$/;
const allowedKeys = ["pa", "pn", "mc", "tid", "tr", "tn", "am", "cu"] as const;

export const upiPayloadSchema = z.object({
  payload: z.string().min(12).max(2048),
  lockAmount: z.union([z.string(), z.number()]).optional(),
  lockNote: z.string().max(80).optional()
});

export type ParsedUpi = {
  pa: string;
  pn?: string;
  mc?: string;
  tid?: string;
  tr?: string;
  tn?: string;
  am?: string;
  cu?: string;
};

export function parseUpiPayload(raw: string): ParsedUpi {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("UPI payload is not a valid URI");
  }

  if (url.protocol.toLowerCase() !== "upi:" || url.hostname.toLowerCase() !== "pay") {
    throw new Error("Only upi://pay payloads are supported");
  }

  for (const key of url.searchParams.keys()) {
    if (!(allowedKeys as readonly string[]).includes(key)) {
      throw new Error(`Unsupported UPI field: ${key}`);
    }
  }

  const pa = url.searchParams.get("pa")?.trim() ?? "";
  if (!vpaPattern.test(pa)) throw new Error("UPI payload must include a valid payee address");

  const amount = url.searchParams.get("am") ?? undefined;
  if (amount !== undefined && !/^\d{1,8}(\.\d{1,2})?$/.test(amount)) {
    throw new Error("UPI amount must be a positive INR value with up to two decimals");
  }

  const currency = url.searchParams.get("cu") ?? undefined;
  if (currency && currency !== "INR") throw new Error("Only INR UPI payments are supported");

  const result: ParsedUpi = { pa };
  for (const key of allowedKeys.filter((item) => item !== "pa")) {
    const value = url.searchParams.get(key);
    if (value) result[key] = value;
  }
  return result;
}

export function buildUpiPayload(parsed: ParsedUpi, lockAmount?: string | number, lockNote?: string): string {
  const next: ParsedUpi = { ...parsed };
  if (lockAmount !== undefined) {
    const amount = String(lockAmount);
    if (!/^\d{1,8}(\.\d{1,2})?$/.test(amount)) throw new Error("Fixed amount is invalid");
    next.am = amount;
  }
  if (lockNote !== undefined) next.tn = lockNote;
  if (!next.cu) next.cu = "INR";

  const params = new URLSearchParams();
  for (const key of allowedKeys) {
    const value = next[key];
    if (value !== undefined && value !== "") params.set(key, value);
  }
  return `upi://pay?${params.toString()}`;
}
