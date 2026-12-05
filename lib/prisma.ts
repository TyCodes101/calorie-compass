import { PrismaClient } from '@prisma/client';
import { resolveDatabaseTarget } from '@/lib/deployment/databaseTarget';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createPrismaClient() {
  const target = resolveDatabaseTarget(process.env);
  if ('error' in target) throw new Error(target.error);
  if (target.source === 'preview') {
    return new PrismaClient({ datasourceUrl: target.url });
  }
  return new PrismaClient({
    log: process.env.NODE_ENV === 'development' ? ['error', 'warn'] : ['error'],
  });
}

export const prisma = process.env.VERCEL_ENV === 'preview' ? createPrismaClient() : globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production' && process.env.VERCEL_ENV !== 'preview') {
  globalForPrisma.prisma = prisma;
}
