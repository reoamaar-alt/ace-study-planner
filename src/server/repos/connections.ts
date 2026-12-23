import "server-only";
import { prisma } from "../db";

/** Connection metadata only. Token columns are selected explicitly and ONLY by server-side sync code. */
const safeSelect = {
  id: true,
  provider: true,
  baseUrl: true,
  label: true,
  status: true,
  persona: true,
  lastSyncAt: true,
  lastSyncError: true,
  createdAt: true,
  grantedScopes: true,
  _count: { select: { courses: true } },
} as const;

export async function listConnections(userId: string) {
  return prisma.providerConnection.findMany({ where: { userId }, select: safeSelect, orderBy: { createdAt: "asc" } });
}

export async function getConnectionSafe(userId: string, id: string) {
  return prisma.providerConnection.findFirst({ where: { id, userId }, select: safeSelect });
}

/** Includes encrypted token columns — for server-side sync/disconnect only, never for DTOs. */
export async function getConnectionWithSecrets(userId: string, id: string) {
  return prisma.providerConnection.findFirst({ where: { id, userId } });
}

/**
 * Disconnect: the provider-side token is revoked by the caller first (best effort); then the
 * connection row (holding the encrypted tokens) AND every course/assignment/etc. synced through it
 * are deleted in one statement via ON DELETE CASCADE. Returns whether anything was removed.
 */
export async function deleteConnection(userId: string, id: string): Promise<boolean> {
  const r = await prisma.providerConnection.deleteMany({ where: { id, userId } });
  return r.count === 1;
}

/** Deletes synced school data but keeps the connection (and its tokens) for the next sync. */
export async function deleteSyncedData(userId: string, connectionId?: string): Promise<number> {
  const r = await prisma.course.deleteMany({ where: { userId, ...(connectionId ? { connectionId } : {}) } });
  return r.count;
}
