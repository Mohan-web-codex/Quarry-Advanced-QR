import type { PrismaClient } from "@prisma/client";

declare global {
  namespace Express {
    interface Request {
      requestId?: string;
      auth?: {
        qrId: string;
        slug: string;
        token?: string;
      };
      owner?: {
        userId: string;
        token: string;
        apiKeyId?: string;
      };
      prisma?: PrismaClient;
    }
  }
}

export {};
