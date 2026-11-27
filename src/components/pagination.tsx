import Link from "next/link";

export function Pagination({ page, pages, params }: { page: number; pages: number; params: Record<string, string | undefined> }) {
  if (pages <= 1) return null;
  const href = (p: number) => {
    const sp = new URLSearchParams();
    Object.entries(params).forEach(([k, v]) => v && sp.set(k, v));
    sp.set("page", String(p));
    return `?${sp.toString()}`;
  };
  return (
    <div className="mt-4 flex items-center justify-between text-sm">
      <span className="text-stone-500">Página {page} de {pages}</span>
      <div className="flex gap-2">
        {page > 1 && <Link className="btn-ghost px-3 py-1.5" href={href(page - 1)}>Anterior</Link>}
        {page < pages && <Link className="btn-ghost px-3 py-1.5" href={href(page + 1)}>Próxima</Link>}
      </div>
    </div>
  );
}
