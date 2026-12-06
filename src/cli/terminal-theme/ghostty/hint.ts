import type { TerminalTheme } from "../reading";

export function isLocalGhostty(env: NodeJS.ProcessEnv): boolean {
  return (
    env.TERM_PROGRAM === "ghostty" && !env.TMUX && !env.STY && !env.SSH_CONNECTION && !env.SSH_TTY
  );
}

export function ghosttyLaunchHint(env: NodeJS.ProcessEnv): TerminalTheme | undefined {
  if (!isLocalGhostty(env)) return;
  const hint = env.CDX_CHORES_GHOSTTY_LAUNCH_HINT;
  return hint === "light" || hint === "dark" ? hint : undefined;
}
