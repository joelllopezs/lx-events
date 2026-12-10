"use server";

import { getSession } from "@/lib/auth";
import { reportError } from "@/lib/monitoring";

/** Erros que acontecem no navegador chegam aqui (só para usuário logado; texto curto e sem dados). */
export async function reportClientErrorAction(digest: string, message: string) {
  const u = await getSession();
  if (!u) return;
  reportError(new Error(`Erro de tela: ${String(message).slice(0, 200)}`), { origem: "navegador", digest: String(digest).slice(0, 40) });
}
