import { MobileNav, SidebarNav } from "@/components/app/nav";
import { TopBar } from "@/components/app/top-bar";
import { requireUser } from "@/server/auth/session";
import { listConnections } from "@/server/repos/connections";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const connections = await listConnections(user.id);
  return (
    <div className="min-h-dvh">
      <TopBar
        user={{ displayName: user.displayName, email: user.email }}
        connections={connections.map((c) => ({ id: c.id, status: c.status, lastSyncAt: c.lastSyncAt?.toISOString() ?? null }))}
      />
      <div className="mx-auto flex w-full max-w-6xl gap-4 px-4 pt-6 pb-[calc(6rem+env(safe-area-inset-bottom,0px))] sm:px-6 md:pb-10 lg:gap-8">
        <SidebarNav />
        <main id="main" className="min-w-0 flex-1" tabIndex={-1}>
          {children}
        </main>
      </div>
      <MobileNav />
    </div>
  );
}
