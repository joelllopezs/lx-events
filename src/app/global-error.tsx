"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="pt-BR">
      <body style={{ fontFamily: "system-ui, sans-serif", textAlign: "center", padding: "4rem 1rem" }}>
        <h1>O sistema encontrou um erro</h1>
        <p>Tente recarregar. Se continuar, avise o suporte.</p>
        <button onClick={reset} style={{ padding: "0.6rem 1.2rem", borderRadius: 8, border: 0, background: "#5b3a29", color: "#fff" }}>Recarregar</button>
      </body>
    </html>
  );
}
