export const DEFAULT_CODEX_REQUEST_TIMEOUT_MS = 30_000;
export const MAX_CODEX_REQUEST_TIMEOUT_MS = 600_000;

export function parseTimeoutMilliseconds(value: string): number | undefined {
  const match = /^([1-9][0-9]*)([mM][sS]|[sSmM])$/u.exec(value);
  if (!match) return undefined;
  const unit = match[2]!.toLowerCase();
  const multiplier = unit === "ms" ? 1 : unit === "s" ? 1_000 : 60_000;
  const milliseconds = Number(match[1]) * multiplier;
  return Number.isSafeInteger(milliseconds) && milliseconds <= MAX_CODEX_REQUEST_TIMEOUT_MS
    ? milliseconds
    : undefined;
}

export function formatCodexTimeoutDuration(timeoutMs: number): string {
  if (Number.isSafeInteger(timeoutMs) && timeoutMs > 0) {
    if (timeoutMs % 60_000 === 0) {
      return `${timeoutMs / 60_000}m`;
    }
    if (timeoutMs % 1_000 === 0) {
      return `${timeoutMs / 1_000}s`;
    }
  }
  return `${timeoutMs}ms`;
}
