// Preserve existing private conversation and management routes exactly. A
// navigation section does not parse, copy, prefill or publish any private key.
export function helpRoute(hash: string, standalone = false): "help" | "support" | "feedback" | null {
  if (standalone) return null;
  if (hash === "#help") return "help";
  if (/^#support(?:\/|$)/.test(hash)) return "support";
  if (hash === "#feedback" || hash === "#feedback/management") return "feedback";
  return null;
}
