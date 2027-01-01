// Shared by the live preview and the authoritative catalog transaction.
function words(text: string) {
  return text.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase()
    .replace(/[^a-z0-9]+/g, "-").slice(0, 48).replace(/^-|-$/g, "");
}

function reserve(base: string, taken: Set<string>, separator: string) {
  let candidate = base;
  for (let n = 2; taken.has(candidate); n++) candidate = base + separator + n;
  taken.add(candidate);
  return candidate;
}

export function identifier(title: string, taken: Set<string>) {
  return reserve(words(title) || "secret", taken, "-");
}

export function binding(id: string, label: string, taken: Set<string>) {
  const suffix = words(label) || "field";
  const stem = id === suffix || id.endsWith("-" + suffix) ? id : id + "-" + suffix;
  return reserve("HQ_" + stem.replaceAll("-", "_").toUpperCase(), taken, "_");
}

export const presets: Record<string, string[]> = {
  Login: ["Username", "Password"], "API key": ["Key ID", "Secret"], Password: ["Password"],
  Token: ["Token"], "Signing key": ["Issuer ID", "Key ID", "File"], "Service account": ["Project ID", "File"],
};
export const types = ["Email", "Username", "Password", "API key", "Key ID", "Secret", "Token", "Issuer ID",
  "Team ID", "Client ID", "Project ID", "Account ID", "URL", "File", "Other"];

export function caption(field: { label?: string; name: string; file: boolean }) {
  if (field.label) return field.label;
  if (field.file) return "File";
  return types.find(t => field.name.endsWith("_" + t.toUpperCase().replaceAll(" ", "_"))) ??
    field.name.replaceAll("_", " ");
}
