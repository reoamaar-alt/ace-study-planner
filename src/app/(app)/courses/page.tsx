import type { Metadata } from "next";
import { CourseGridSection } from "@/components/app/course-grid-section";
import { PageHeader } from "@/components/app/misc";
import { requireUser } from "@/server/auth/session";
import { listConnections } from "@/server/repos/connections";
import { listCourses } from "@/server/repos/courses";
import { buildCourseCard } from "@/server/views";

export const metadata: Metadata = { title: "Your courses" };

export default async function CoursesPage() {
  const user = await requireUser();
  const [connections, courses] = await Promise.all([listConnections(user.id), listCourses(user.id)]);
  const cards = courses.map((c) => buildCourseCard(c));

  return (
    <>
      <PageHeader title="Your courses" description="Every course Ace has imported, with its official grade next to Ace's estimate." />
      <div className="space-y-6">
        <CourseGridSection hasConnections={connections.length > 0} cards={cards} />
      </div>
    </>
  );
}
