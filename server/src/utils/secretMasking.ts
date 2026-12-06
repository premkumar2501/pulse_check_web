export function maskSecret(value: string): string {
  if (value.length < 4) return "****";
  return `****${value.slice(-4)}`;
}

export function maskWebhookUrl(value: string): string {
  const parsed = new URL(value);
  const pathSecret = parsed.pathname.split("/").filter(Boolean).join("");
  return `${parsed.protocol}//${parsed.host}/.../${maskSecret(pathSecret)}`;
}
