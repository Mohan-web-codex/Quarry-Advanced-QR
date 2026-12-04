import { Router } from "express";
import { buildUpiPayload, parseUpiPayload, upiPayloadSchema } from "../lib/upi.js";

export const upiRouter = Router();

upiRouter.post("/rebuild", (req, res) => {
  const input = upiPayloadSchema.parse(req.body);
  const parsed = parseUpiPayload(input.payload);
  const upiPayload = buildUpiPayload(parsed, input.lockAmount, input.lockNote);
  res.json({ upiPayload, fields: parseUpiPayload(upiPayload), qrCodeText: upiPayload });
});
