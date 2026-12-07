// Harness de teste: roda as server actions REAIS contra um Postgres local.
import Module from "node:module";
import { AsyncLocalStorage } from "node:async_hooks";
import path from "node:path";

export const als = new AsyncLocalStorage<{ token?: string }>();
const ROOT = path.resolve(__dirname, "..");

// --- stubs dos módulos do Next ---
const stubs: Record<string, unknown> = {
  "server-only": {},
  "next/headers": {
    cookies: async () => ({
      get: (n: string) => (n === "pdv_session" && als.getStore()?.token ? { value: als.getStore()!.token } : undefined),
      set: (_n: string, v: string) => { const s = als.getStore(); if (s) s.token = v; },
      delete: () => { const s = als.getStore(); if (s) s.token = undefined; },
    }),
    headers: async () => new Headers({ "x-forwarded-for": "9.9.9.9" }),
  },
  "next/cache": { revalidatePath: () => {}, revalidateTag: () => {} },
  "next/navigation": {
    redirect: (u: string) => { throw new Error("REDIRECT:" + u); },
    notFound: () => { throw new Error("NEXT_NOT_FOUND"); },
    useRouter: () => ({ refresh() {}, push() {}, replace() {}, back() {} }),
    usePathname: () => "/",
    useSearchParams: () => new URLSearchParams(),
  },
};
// "cache" do React só existe no build de servidor; aqui (Node puro) basta memoizar por chamada
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const R = require("react") as any;
(globalThis as unknown as { React: unknown }).React = R; // JSX clássico no tsx
if (!R.cache) R.cache = <T extends (...a: never[]) => unknown>(fn: T) => fn;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const M = Module as any;
const origLoad = M._load;
M._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request in stubs) return stubs[request];
  if (request === "@/db" || request === "@/db/index") {
    return origLoad.call(this, path.join(ROOT, "tests/db-pg.ts"), parent, isMain);
  }
  return origLoad.call(this, request, parent, isMain);
};

export const run = <T>(token: string | undefined, fn: () => Promise<T>) => als.run({ token }, fn);
