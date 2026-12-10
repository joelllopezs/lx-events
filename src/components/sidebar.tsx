"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { KeyRound, LogOut, Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { logoutAction } from "@/app/login/actions";
import { ROLE_LABELS, type Role } from "@/lib/permissions";
import { NAV } from "./nav";

type Props = { name: string; role: Role; hrefs: string[] };

export function Sidebar({ name, role, hrefs }: Props) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const items = NAV.filter((i) => hrefs.includes(i.href));

  // Fecha o menu ao navegar, trava a rolagem do fundo e aceita ESC
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const h = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", h);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", h); };
  }, [open]);

  const isActive = (href: string) => (href === "/" ? pathname === "/" : pathname.startsWith(href));

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex items-center gap-3 px-5 py-5">
        <span className="flex h-9 items-center rounded-lg bg-[#18122d] px-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/logo-lx.png" alt="" className="h-4 w-auto" />
        </span>
        <span className="font-semibold">LX - EVENTS</span>
      </div>
      <nav className="flex-1 space-y-1 overflow-y-auto px-3">
        {items.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            onClick={() => setOpen(false)}
            className={cn(
              "flex min-h-11 items-center gap-3 rounded-lg px-3 py-2.5 text-sm transition-colors",
              isActive(href) ? "bg-espresso-soft font-medium text-espresso-dark" : "text-stone-600 hover:bg-stone-100",
            )}
          >
            <Icon className="h-[18px] w-[18px]" />
            {label}
          </Link>
        ))}
      </nav>
      <div className="border-t border-stone-200 p-4">
        <p className="truncate text-sm font-medium">{name}</p>
        <p className="mb-3 text-xs text-stone-500">{ROLE_LABELS[role]}</p>
        <Link href="/trocar-senha" className="btn-ghost w-full">
          <KeyRound className="h-4 w-4" /> Alterar senha
        </Link>
        <form action={logoutAction}>
          <button className="btn-ghost w-full" type="submit">
            <LogOut className="h-4 w-4" /> Sair
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-stone-200 bg-white px-4 py-2.5 pt-[max(0.625rem,env(safe-area-inset-top))] lg:hidden">
        <span className="flex items-center gap-2 font-semibold">
          <span className="flex h-7 items-center rounded-md bg-[#18122d] px-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-lx.png" alt="" className="h-3.5 w-auto" />
          </span>
          LX - EVENTS
        </span>
        <button aria-label="Abrir menu" onClick={() => setOpen(true)} className="-mr-1 rounded-lg p-2.5 hover:bg-stone-100">
          <Menu className="h-5 w-5" />
        </button>
      </header>

      <aside className="fixed inset-y-0 left-0 hidden w-64 border-r border-stone-200 bg-white lg:block">{content}</aside>

      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-[min(18rem,85vw)] bg-white pb-[env(safe-area-inset-bottom)] shadow-xl">
            <button aria-label="Fechar menu" onClick={() => setOpen(false)} className="absolute right-3 top-4 rounded-lg p-2 hover:bg-stone-100">
              <X className="h-5 w-5" />
            </button>
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
