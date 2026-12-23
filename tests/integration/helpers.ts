import { prisma } from "@/server/db";

export async function resetDb() {
  await prisma.$executeRawUnsafe('TRUNCATE TABLE "User" CASCADE');
}

let n = 0;
export async function makeUser(label = "user") {
  n++;
  return prisma.user.create({
    data: {
      email: `${label}${n}-${Date.now()}@example.test`,
      passwordHash: "scrypt$unused",
      displayName: `${label} ${n}`,
      studentLevel: "HIGH_SCHOOL",
      attested13Plus: true,
    },
  });
}

export const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
