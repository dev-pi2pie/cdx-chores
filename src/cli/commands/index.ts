import type { Command } from "commander";

import type { actionDoctor } from "../actions";
import { registerDoctorCommand } from "./doctor";
import { runInteractiveMode } from "../interactive";
import { createCodexTimeoutDurationOption } from "../options/codex-timeout-option";
import {
  applyCodexExecutionOptions,
  resolveCodexExecutionCommandOptions,
  type CodexExecutionCommandOptions,
} from "../options/codex-execution-option";
import type { CliRuntime } from "../types";
import { registerDataCommands } from "./data";
import { registerCodexInfoCommands } from "./codex-info";
import { registerCodexBenchCommand } from "./codex-bench";
import type { actionCodexInfo } from "../actions/codex-info";
import { registerFontCommands } from "./font";
import { registerMarkdownCommands } from "./markdown";
import { registerRenameCommands } from "./rename";
import { registerVideoCommands } from "./video";

interface RegisterCliCommandsImpls {
  actionCodexInfoImpl?: typeof actionCodexInfo;
  actionDoctorImpl?: typeof actionDoctor;
  runInteractiveModeImpl?: typeof runInteractiveMode;
}

export function registerCliCommands(
  program: Command,
  runtime: CliRuntime,
  impls: RegisterCliCommandsImpls = {},
): void {
  const runInteractiveModeImpl = impls.runInteractiveModeImpl ?? runInteractiveMode;
  applyCodexExecutionOptions(program.command("interactive").description("Start interactive mode"))
    .addOption(
      createCodexTimeoutDurationOption(
        "--codex-timeout",
        "Timeout for each Codex request attempt in this Interactive session",
      ),
    )
    .action(async (options: CodexExecutionCommandOptions & { codexTimeout?: number }) => {
      await runInteractiveModeImpl(runtime, undefined, {
        codexTimeoutMs: options.codexTimeout,
        codexExecution: resolveCodexExecutionCommandOptions(options),
      });
    });

  registerDoctorCommand(program, runtime, impls.actionDoctorImpl);

  registerDataCommands(program, runtime);
  registerCodexInfoCommands(program, runtime, impls.actionCodexInfoImpl);
  registerCodexBenchCommand(program, runtime);
  registerFontCommands(program, runtime);
  registerMarkdownCommands(program, runtime);
  registerRenameCommands(program, runtime);
  registerVideoCommands(program, runtime);
}
