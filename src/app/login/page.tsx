import { LoginForm } from "./login-form";

export default function LoginPage() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-6 flex items-center gap-3">
          <span className="flex h-11 items-center rounded-xl bg-[#18122d] px-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo-lx.png" alt="" className="h-5 w-auto" />
          </span>
          <div>
            <h1 className="text-xl font-semibold leading-tight">LX - EVENTS</h1>
            <p className="text-sm text-stone-500">Entre para abrir o caixa</p>
          </div>
        </div>
        <div className="card p-6">
          <LoginForm />
        </div>
      </div>
    </main>
  );
}
