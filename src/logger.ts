import pino from "pino";

export const logger = pino({
  level: process.env.NODE_ENV === "production" ? "info" : "debug",
  redact: ["req.headers.authorization", "req.headers.x-quarry-manage-token", "req.headers.x-quarry-owner-token", "*.pin", "*.manageToken"]
});
