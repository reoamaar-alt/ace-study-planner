import { NextResponse } from "next/server";
import { getCurrentUser } from "@/server/auth/session";
import { exportUserData } from "@/server/connections";

export const dynamic = "force-dynamic";

/** Download the signed-in student’s profile, school records and study activity; no credentials, sessions or answer keys. */
export async function GET() {
  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401, headers: { "Cache-Control": "no-store" } });
  const body = JSON.stringify(await exportUserData(user.id), null, 2);
  return new NextResponse(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": 'attachment; filename="ace-my-data.json"',
      "Cache-Control": "no-store",
    },
  });
}
