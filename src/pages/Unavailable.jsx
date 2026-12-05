import { useEffect } from "react";
import { Wrench } from "lucide-react";

export default function Unavailable() {
  useEffect(() => {
    document.title = "WebStart | Indisponibilidade temporária";
  }, []);

  return (
    <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-brand-950 px-4 py-10 text-white">
      <div
        aria-hidden="true"
        className="absolute inset-0 opacity-20"
        style={{
          backgroundImage:
            "linear-gradient(to right, #4bb393 1px, transparent 1px), linear-gradient(to bottom, #4bb393 1px, transparent 1px)",
          backgroundSize: "44px 44px",
        }}
      />

      <section className="relative w-full max-w-lg text-center">
        <div className="mb-8 flex justify-center">
          <img src="/logo.svg" className="h-20" alt="WebStart Academy" />
        </div>

        <div className="rounded-2xl border-2 border-border-strong bg-surface p-7 text-primary shadow-[6px_6px_0_0_var(--shadow-color)] sm:p-10">
          <div className="mx-auto mb-6 flex h-16 w-16 items-center justify-center rounded-full border-2 border-border-strong bg-brand-100 text-accent">
            <Wrench size={30} strokeWidth={2.5} aria-hidden="true" />
          </div>

          <p className="mb-3 text-sm font-black uppercase tracking-[0.18em] text-accent">
            Manutenção temporária
          </p>
          <h1 className="text-3xl font-black leading-tight sm:text-4xl">
            Já voltamos a estar online.
          </h1>
          <p className="mx-auto mt-4 max-w-md text-base leading-relaxed text-secondary sm:text-lg">
            Os nossos serviços estão temporariamente indisponíveis. Estamos a
            trabalhar para resolver a situação o mais breve possível.
          </p>

          <div className="mt-8 border-t-2 border-border pt-5 text-sm font-bold text-secondary">
            Obrigado pela compreensão.
          </div>

          <a
            href="/landing/"
            className="mt-6 inline-flex items-center justify-center rounded-[var(--radius-md)] border-2 border-border-strong bg-brand-500 px-5 py-3 font-bold text-white shadow-[3px_3px_0_0_var(--shadow-color)] transition hover:-translate-y-0.5 hover:bg-brand-600"
          >
            Conhecer a WebStart
          </a>
        </div>
      </section>
    </main>
  );
}
