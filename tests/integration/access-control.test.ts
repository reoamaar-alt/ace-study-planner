import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { prisma } from "@/server/db";
import { connectSample, disconnectProvider } from "@/server/connections";
import { syncConnection } from "@/server/sync";
import { getAssignment, getCourse, listCourses, listOfficialSnapshots, listUpcomingAssignments, setCourseTarget } from "@/server/repos/courses";
import { deleteConnection, deleteSyncedData, getConnectionSafe, getConnectionWithSecrets, listConnections } from "@/server/repos/connections";
import { deleteScenario, listScenarios, listTopicProgress, saveScenario, setTopicStatus } from "@/server/repos/study";
import { makeUser, resetDb } from "./helpers";

const scenario = { name: "What if", targetPercent: 90, assumedPercent: null, finalExamWeight: null, overrides: {} };

describe("broken access control: users cannot reach each other's records", () => {
  let a: Awaited<ReturnType<typeof makeUser>>;
  let b: Awaited<ReturnType<typeof makeUser>>;
  let aConn: string;
  let aCourseId: string;
  let aAssignmentId: string;
  let aScenarioId: string;

  beforeAll(async () => {
    await resetDb();
    a = await makeUser("alice");
    b = await makeUser("bob");
    aConn = (await connectSample(a.id, "high-school")).connectionId;
    await connectSample(b.id, "college");
    const course = (await listCourses(a.id)).find((c) => c.name === "Algebra II")!;
    aCourseId = course.id;
    aAssignmentId = course.assignments[0]!.id;
    aScenarioId = (await saveScenario(a.id, aCourseId, scenario))!.id;
    await setTopicStatus(a.id, aCourseId, "factoring-quadratics", "Factoring quadratics", "REVIEW");
  });
  afterAll(resetDb);

  it("each user lists only their own courses", async () => {
    const aNames = (await listCourses(a.id)).map((c) => c.name);
    const bNames = (await listCourses(b.id)).map((c) => c.name);
    expect(aNames).toContain("Algebra II");
    expect(aNames).not.toContain("Data Structures");
    expect(bNames).toContain("Data Structures");
    expect(bNames).not.toContain("Algebra II");
  });

  it("guessing another user's course or assignment id returns nothing", async () => {
    expect(await getCourse(b.id, aCourseId)).toBeNull();
    expect(await getAssignment(b.id, aCourseId, aAssignmentId)).toBeNull();
    expect(await getCourse(a.id, aCourseId)).not.toBeNull();
    // A valid assignment id under the WRONG course id must not resolve either.
    const other = (await listCourses(a.id)).find((c) => c.id !== aCourseId)!;
    expect(await getAssignment(a.id, other.id, aAssignmentId)).toBeNull();
  });

  it("cannot change another user's target, scenarios or topic progress", async () => {
    expect(await setCourseTarget(b.id, aCourseId, 50)).toBe(false);
    expect((await getCourse(a.id, aCourseId))?.targetPercent).toBeNull();
    expect(await saveScenario(b.id, aCourseId, scenario)).toBeNull();
    expect(await setTopicStatus(b.id, aCourseId, "x", "X", "UNDERSTOOD")).toBe(false);
    expect(await listScenarios(b.id, aCourseId)).toEqual([]);
    expect(await listTopicProgress(b.id, aCourseId)).toEqual([]);
    expect(await deleteScenario(b.id, aScenarioId)).toBe(false);
    expect(await listScenarios(a.id, aCourseId)).toHaveLength(1);
    expect(await listTopicProgress(a.id, aCourseId)).toEqual([{ conceptKey: "factoring-quadratics", status: "REVIEW" }]);
  });

  it("cannot read snapshots or upcoming work of another user", async () => {
    expect(await listOfficialSnapshots(b.id, aCourseId)).toEqual([]);
    const bUpcoming = await listUpcomingAssignments(b.id, new Date(0));
    expect(bUpcoming.every((x) => x.course.id !== aCourseId)).toBe(true);
  });

  it("cannot see, sync, disconnect or delete another user's connection", async () => {
    expect(await getConnectionSafe(b.id, aConn)).toBeNull();
    expect(await getConnectionWithSecrets(b.id, aConn)).toBeNull();
    expect((await listConnections(b.id)).map((c) => c.id)).not.toContain(aConn);
    expect(await syncConnection(b.id, aConn, { force: true })).toMatchObject({ ok: false, reason: "not-found" });
    expect(await disconnectProvider(b.id, aConn)).toBe(false);
    expect(await deleteConnection(b.id, aConn)).toBe(false);
    expect(await deleteSyncedData(b.id, aConn)).toBe(0);
    expect(await getConnectionSafe(a.id, aConn)).not.toBeNull();
    expect((await listCourses(a.id)).length).toBeGreaterThan(0);
  });

  it("deleting synced data for one user leaves the other untouched", async () => {
    const before = (await listCourses(b.id)).length;
    await deleteSyncedData(a.id);
    expect(await listCourses(a.id)).toEqual([]);
    expect((await listCourses(b.id)).length).toBe(before);
    await prisma.user.count(); // still queryable
  });
});
