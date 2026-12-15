/** Escape control characters before displaying untrusted text in a terminal. */
export function safeTerminalText(value: string): string {
  return value.replace(
    /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
    (character) => `\\u${character.codePointAt(0)!.toString(16).padStart(4, "0")}`,
  );
}

/** Keep shell expansion out of arguments in copyable POSIX command examples. */
export function shellQuote(value: string): string {
  return `'${safeTerminalText(value).replaceAll("'", "'\\''")}'`;
}

export function shellArgument(value: string): string {
  return /^[a-zA-Z0-9_./-]+$/.test(value) ? value : shellQuote(value);
}
