"use client";

import { useEffect } from "react";
import { reportClientErrorAction } from "./report-error";

export default function AppError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    void reportClientErrorAction(error.digest ?? "", error.message ?? "");
  }, [error]);
  return (
    <div className="mx-auto mt-16 max-w-md text-center">
      <h1 className="text-xl font-semibold">Algo deu errado nesta tela</h1>
      <p className="mt-2 text-sm text-stone-500">O problema foi registrado. Tente novamente; se continuar, avise o suporte{error.digest ? ` (código ${error.digest})` : ""}.</p>
      <button className="btn-primary mt-5" onClick={reset}>Tentar de novo</button>
    </div>
  );
}
