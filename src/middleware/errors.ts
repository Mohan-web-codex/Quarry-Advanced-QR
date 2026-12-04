import type { ErrorRequestHandler, RequestHandler } from "express";

export class HttpError extends Error {
  constructor(public readonly status: number, message: string, public readonly code = "REQUEST_FAILED") {
    super(message);
    this.name = "HttpError";
  }
}

export const notFound: RequestHandler = (_req, _res, next) => {
  next(new HttpError(404, "Route not found", "NOT_FOUND"));
};

export const errorHandler: ErrorRequestHandler = (error, req, res, _next) => {
  const status = error instanceof HttpError ? error.status : 500;
  const code = error instanceof HttpError ? error.code : "INTERNAL_ERROR";
  const message = error instanceof HttpError ? error.message : "Unexpected server error";

  if (status >= 500) console.error({ error, requestId: req.requestId }, "request failed");
  res.status(status).json({ error: { code, message }, requestId: req.requestId });
};
