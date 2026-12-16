import type { ConfigurationSnapshot } from "./configuration/resolution";
import type { CliColorTheme, CliPalette } from "./palette";
import type { TerminalTheme } from "./terminal-theme/reading";

export interface CliRuntime {
  configuration?: ConfigurationSnapshot;
  cwd: string;
  colorEnabled: boolean;
  colorTheme?: CliColorTheme;
  palette?: CliPalette;
  preparePalette?: (...streams: NodeJS.WritableStream[]) => Promise<void>;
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
