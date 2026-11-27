"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "@/components/ui";
import { setSettingAction } from "./actions";

export function SettingToggle({ id, title, description, enabled }: { id: string; title: string; description: string; enabled: boolean }) {
  const [pending, start] = useTransition();
  const router = useRouter();
  return (
    <div className="flex items-center justify-between gap-4 py-4">
      <div>
        <p className="font-medium">{title}</p>
        <p className="text-sm text-stone-500">{description}</p>
      </div>
      <button
        role="switch"
        aria-checked={enabled}
        aria-label={title}
        disabled={pending}
        onClick={() => start(async () => {
          const r = await setSettingAction(id, !enabled);
          if (!r.ok) return toast(r.error, "error");
          toast(!enabled ? "Configuração ativada." : "Configuração desativada.");
          router.refresh();
        })}
        className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${enabled ? "bg-espresso" : "bg-stone-300"}`}
      >
        <span className={`absolute top-0.5 h-6 w-6 rounded-full bg-white transition-all ${enabled ? "left-[22px]" : "left-0.5"}`} />
      </button>
    </div>
  );
}
