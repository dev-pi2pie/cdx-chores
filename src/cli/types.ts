import type { CliColorTheme, CliPalette, TerminalTheme } from "./palette";

export interface CliRuntime {
  cwd: string;
  colorEnabled: boolean;
  colorTheme?: CliColorTheme;
  readonly palette?: CliPalette;
  now: () => Date;
  platform: NodeJS.Platform;
  stdout: NodeJS.WritableStream;
  stderr: NodeJS.WritableStream;
  stdin: NodeJS.ReadStream;
  displayPathStyle: "relative" | "absolute";
}

export interface RunCliOptions {
  cwd?: string;
  colorEnabled?: boolean;
  terminalTheme?: TerminalTheme;
  now?: () => Date;
  platform?: NodeJS.Platform;
  stdout?: NodeJS.WritableStream;
  stderr?: NodeJS.WritableStream;
  stdin?: NodeJS.ReadStream;
  displayPathStyle?: "relative" | "absolute";
}

export interface PlannedRename {
  fromPath: string;
  toPath: string;
  changed: boolean;
}

export interface SkippedRenameItem {
  path: string;
  reason: string;
}
