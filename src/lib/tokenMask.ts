export function maskToken(token: string): string {
  if (!token) return "••••••••";
  if (token.length <= 16) return `${"•".repeat(8)}${token.slice(-4)}`;
  return `${token.slice(0, 6)}••••••••${token.slice(-6)}`;
}
