import type { ModelReasoningEffort } from "@openai/codex-sdk";
import { Command, InvalidArgumentError, Option } from "commander";

import {
  resolveCodexExecution,
  type CodexExecutionOptions,
  type CodexSpeed,
  type ResolvedCodexExecution,
} from "../../utils/codex-execution";
import type { CodexSessionRetention } from "../../utils/codex-session-retention";
import { parseExecutionValue } from "../configuration/values";

export interface CodexExecutionCommandOptions {
  codexModel?: string;
  codexProvider?: string;
  codexReasoningEffort?: ModelReasoningEffort;
  codexSpeed?: CodexSpeed;
  sessionRetention?: CodexSessionRetention;
}

function validateOption<T>(resolve: () => T): T {
  try {
    return resolve();
  } catch (error) {
    if (error instanceof TypeError) {
      throw new InvalidArgumentError(error.message);
    }
    throw error;
  }
}

function executionOption(
  flags: string,
  description: string,
  field: keyof CodexExecutionOptions,
  repeatable = false,
): Option {
  const option = new Option(flags, description);
  const parse = (value: string) => validateOption(() => parseExecutionValue(field, value));
  if (repeatable) {
    return option.argParser<string[]>((value, previous) => [...(previous ?? []), parse(value)]);
  }
  return option.argParser<string | undefined>((value, previous) => {
    if (previous !== undefined) {
      throw new InvalidArgumentError(`${option.long} may only be specified once.`);
    }
    return parse(value);
  });
}

export function applyCodexExecutionOptions(command: Command, benchmark = false): Command {
  return command
    .addOption(
      executionOption(
        "--codex-model <model>",
        benchmark ? "Model override (repeatable)" : "Model override",
        "model",
        benchmark,
      ),
    )
    .addOption(executionOption("--codex-provider <provider-id>", "Provider override", "provider"))
    .addOption(
      executionOption(
        "--codex-reasoning-effort <effort>",
        benchmark ? "Reasoning effort (default: inherit)" : "Reasoning effort (default: low)",
        "reasoningEffort",
      ),
    )
    .addOption(
      executionOption(
        "--codex-speed <speed>",
        benchmark
          ? "standard, fast, ultrafast (repeatable, default: inherit)"
          : "standard, fast, ultrafast (default: inherit)",
        "speed",
        benchmark,
      ),
    )
    .addOption(
      executionOption(
        "--session-retention <mode>",
        "keep (default), archive, permanently delete",
        "sessionRetention",
      ),
    );
}

export function resolveCodexExecutionCommandOptions(
  options: CodexExecutionCommandOptions,
): ResolvedCodexExecution {
  return validateOption(() =>
    resolveCodexExecution({
      model: options.codexModel,
      provider: options.codexProvider,
      reasoningEffort: options.codexReasoningEffort,
      speed: options.codexSpeed,
      sessionRetention: options.sessionRetention,
    }),
  );
}
