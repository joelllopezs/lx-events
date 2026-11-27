import { Sidebar } from "@/components/sidebar";
import { ToastHost } from "@/components/ui";
import { requireUser } from "@/lib/auth";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  return (
    <div className="min-h-dvh">
      <Sidebar name={user.name} role={user.role} />
      <main className="p-4 lg:ml-64 lg:p-8">{children}</main>
      <ToastHost />
    </div>
  );
}
