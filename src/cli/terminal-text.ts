/** Escape control characters before displaying untrusted text in a terminal. */
export function safeTerminalText(value: string): string {
  return value.replace(
    /[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu,
    (character) => `\\u${character.codePointAt(0)!.toString(16).padStart(4, "0")}`,
  );
}

/** A relative filename starting with a dash must survive option parsing. */
export function commandPathArgument(path: string): string {
  return path.startsWith("-") ? `./${path}` : path;
}

/** Keep shell expansion out of arguments in copyable POSIX command examples. */
export function shellQuote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

export function displayShellCommand(platform: NodeJS.Platform, command: string): string {
  if (safeTerminalText(command) !== command) {
    return "Enter the command manually. An argument contains nonprinting characters.";
  }
  return platform === "win32" ? "POSIX shell: " + command : command;
}

export function shellCommandHint(platform: NodeJS.Platform, args: readonly string[]): string {
  const command = args
    .map((arg) => (/^[a-zA-Z0-9_./-]+$/.test(arg) ? arg : shellQuote(arg)))
    .join(" ");
  return displayShellCommand(platform, command);
}
