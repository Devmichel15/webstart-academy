/**
 * URL base da aplicação, derivada do ambiente atual.
 *
 * Em desenvolvimento usa sempre a origem atual (window.location.origin), para
 * que o fluxo de login (redirectTo/emailRedirectTo) aponte para localhost e
 * nunca para o domínio de produção.
 *
 * Em produção usa VITE_PUBLIC_APP_URL (configurada por ambiente) e, em último
 * caso, o domínio de produção. Nunca usar URLs fixos de produção em dev.
 */
export function getSiteUrl() {
  const origin =
    typeof window !== "undefined" && window.location?.origin
      ? window.location.origin
      : "";

  if (import.meta.env.DEV) {
    return (origin || "http://localhost:5173").replace(/\/$/, "");
  }

  const configured = import.meta.env.VITE_PUBLIC_APP_URL;
  const fallback = configured || "https://webstart-academy.onrender.com";
  return String(fallback).replace(/\/$/, "");
}