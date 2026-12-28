// Adicionado no fork giovaniquatrini/evolution-manager-v2 (branch nosso-manager). Ver NOSSO-MANAGER.md.
/** Utilidades de exibição da tela de chat. */

export function hue(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i += 1) h = (h * 31 + s.charCodeAt(i)) % 360;
  return h;
}

export function initials(name?: string | null): string {
  const clean = String(name ?? "")
    .replace(/[^\p{L}\p{N} ]/gu, "")
    .trim();
  if (!clean) return "";
  const parts = clean.split(/\s+/);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? "") : "")).toUpperCase();
}

export function fmtTime(iso?: string | null): string {
  if (!iso) return "";
  return new Date(iso).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
}

/** Horário na lista: hoje = hora; ontem; dia da semana na última semana; senão a data. */
export function fmtListDate(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const t = d.getTime();
  if (t >= start) return fmtTime(iso);
  if (t >= start - 86400_000) return "Ontem";
  if (t >= start - 6 * 86400_000) return d.toLocaleDateString("pt-BR", { weekday: "long" });
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "2-digit" });
}

export function fmtDay(iso: string): string {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (d.toDateString() === today.toDateString()) return "Hoje";
  if (d.toDateString() === yesterday.toDateString()) return "Ontem";
  const diff = Math.floor((today.getTime() - d.getTime()) / 86400_000);
  if (diff < 7) return d.toLocaleDateString("pt-BR", { weekday: "long" });
  return d.toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric" });
}
