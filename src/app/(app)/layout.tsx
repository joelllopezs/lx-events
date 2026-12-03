import { Sidebar } from "@/components/sidebar";
import { ToastHost } from "@/components/ui";
import { requireUser } from "@/lib/auth";
import { navFor } from "@/components/nav";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-dvh">
      <Sidebar name={user.name} role={user.role} hrefs={navFor(user).map((i) => i.href)} />
      <main className="min-w-0 p-3 sm:p-4 lg:ml-64 lg:p-8">{children}</main>
      <ToastHost />
    </div>
  );
}
