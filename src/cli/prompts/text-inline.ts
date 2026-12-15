import { input } from "./inquirer";
import { resolveCliColorEnabled } from "../colors";
import { styleCliDiagnosticLabel } from "../diagnostic-color";
import type { CliPalette } from "../palette";

import {
  beep,
  createInlinePromptRenderer,
  supportsRawSessionIO,
  type RawSessionKeypressInfo,
} from "../tui";
import { runInlinePromptSession } from "./inline-session";
import type { PathPromptRuntimeConfig } from "./path-config";
import {
  deriveTemplateGhostSuffix,
  resolveTemplateCompletionMatch,
  type TemplateCompletionKind,
  type TemplateCompletionMatch,
} from "./text-template-candidates";

type ValidationFn = (value: string) => true | string | Promise<true | string>;

export interface InlineTextPromptOptions {
  message: string;
  helpLines?: string[];
  ghostHintLabel?: string;
  ghostText: string;
  initialValue?: string;
  onChange?: (value: string) => void;
  completionKind?: "none" | TemplateCompletionKind;
  runtimeConfig?: PathPromptRuntimeConfig;
  stdin?: NodeJS.ReadStream;
  stdout?: NodeJS.WritableStream;
  validate: ValidationFn;
  colorEnabled?: boolean;
  palette?: CliPalette;
  signal?: AbortSignal;
  promptImpls?: {
    simpleInput?: typeof input;
    advancedInline?: typeof promptTextInlineGhost;
  };
}

type KeypressInfo = RawSessionKeypressInfo;

function isPrintableInput(str: string | undefined, key: KeypressInfo): boolean {
  if (typeof str !== "string") {
    return false;
  }
  if (str.length === 0) {
    return false;
  }
  if (key.ctrl || key.meta) {
    return false;
  }
  return key.name !== "return" && key.name !== "enter" && key.name !== "tab";
}

function isPromptCancelError(error: unknown): boolean {
  if (!(error instanceof Error)) {
    return false;
  }

  const name = error.name.toLowerCase();
  const message = error.message.toLowerCase();
  return (
    name.includes("exitprompt") ||
    name.includes("abort") ||
    message.includes("force closed") ||
    message.includes("user aborted")
  );
}

function shouldUseAdvancedTextPrompt(options: InlineTextPromptOptions): boolean {
  if (!options.runtimeConfig) {
    return false;
  }

  if (options.runtimeConfig.mode === "simple") {
    return false;
  }

  const stdoutWithTTY = options.stdout as (NodeJS.WritableStream & { isTTY?: boolean }) | undefined;
  return Boolean(options.stdin?.isTTY && stdoutWithTTY?.isTTY);
}

export async function promptTextWithGhost(options: InlineTextPromptOptions): Promise<string> {
  options.signal?.throwIfAborted();
  if (shouldUseAdvancedTextPrompt(options)) {
    try {
      const advancedInline = options.promptImpls?.advancedInline ?? promptTextInlineGhost;
      return await advancedInline({
        message: options.message,
        helpLines: options.helpLines,
        ghostHintLabel: options.ghostHintLabel,
        ghostText: options.ghostText,
        initialValue: options.initialValue,
        onChange: options.onChange,
        completionKind: options.completionKind,
        stdin: options.stdin!,
        stdout: options.stdout!,
        validate: options.validate,
        colorEnabled: options.colorEnabled,
        palette: options.palette,
        signal: options.signal,
      });
    } catch (error) {
      if (isPromptCancelError(error)) {
        throw error;
      }
    }
  }

  const simpleInput = options.promptImpls?.simpleInput ?? input;
  if (options.helpLines && options.helpLines.length > 0 && options.stdout) {
    options.stdout.write(`${options.helpLines.join("\n")}\n`);
  }
  if (
    options.ghostHintLabel &&
    options.ghostText.length > 0 &&
    !options.initialValue &&
    options.stdout
  ) {
    createInlinePromptRenderer(options.stdout, options.colorEnabled).writeHint(
      options.ghostHintLabel,
      options.ghostText,
    );
  }
  return await simpleInput(
    {
      message: options.message,
      ...(options.initialValue !== undefined ? { default: options.initialValue } : {}),
      ...(options.onChange
        ? {
            prefill: "editable" as const,
            transformer: (value: string) => {
              options.onChange!(value);
              return value;
            },
          }
        : {}),
      validate: options.validate,
    },
    { input: options.stdin, output: options.stdout, signal: options.signal },
  );
}

export async function promptTextInlineGhost(options: {
  message: string;
  helpLines?: string[];
  ghostHintLabel?: string;
  ghostText: string;
  initialValue?: string;
  onChange?: (value: string) => void;
  completionKind?: "none" | TemplateCompletionKind;
  stdin: NodeJS.ReadStream;
  stdout: NodeJS.WritableStream;
  validate: ValidationFn;
  colorEnabled?: boolean;
  palette?: CliPalette;
  signal?: AbortSignal;
}): Promise<string> {
  options.signal?.throwIfAborted();
  if (!supportsRawSessionIO(options.stdin, options.stdout)) {
    throw new Error("Inline text prompt requires TTY stdin/stdout with raw mode support");
  }

  const stdout = options.stdout;
  let value = options.initialValue ?? "";
  let ghostText = "";
  let closed = false;
  let renderScheduled = false;
  const inlineRenderer = createInlinePromptRenderer(stdout, options.colorEnabled);
  let templateCompletion: TemplateCompletionMatch | undefined;
  let templateCycleState:
    | {
        index: number;
        scopeKey: string;
      }
    | undefined;
  const suppressFullGhost = value.length > 0;

  const getCompletionKind = (): TemplateCompletionKind | undefined =>
    options.completionKind && options.completionKind !== "none"
      ? options.completionKind
      : undefined;

  const refreshGhostText = (): void => {
    templateCompletion = undefined;
    const completionKind = getCompletionKind();
    if (completionKind) {
      templateCompletion = resolveTemplateCompletionMatch(value, completionKind);
      if (templateCompletion) {
        if (templateCycleState?.scopeKey !== templateCompletion.scopeKey) {
          templateCycleState = undefined;
        }

        const candidateIndex = templateCycleState?.index ?? 0;
        const candidate = templateCompletion.candidates[candidateIndex];
        ghostText =
          typeof candidate === "string"
            ? deriveTemplateGhostSuffix(templateCompletion.fragment, candidate)
            : "";
        return;
      }

      templateCycleState = undefined;
      if (completionKind !== "rename-template" && !suppressFullGhost && value.length === 0) {
        ghostText = options.ghostText;
      } else {
        ghostText = "";
      }
      return;
    }

    ghostText = !suppressFullGhost && value.length === 0 ? options.ghostText : "";
  };

  const render = (): void => {
    if (closed) {
      return;
    }
    inlineRenderer.render({
      prefixText: `${options.message} ${value}`,
      ghostText,
    });
  };

  const scheduleRender = (): void => {
    if (!closed) options.onChange?.(value);
    if (closed || renderScheduled) {
      return;
    }
    renderScheduled = true;
    queueMicrotask(() => {
      renderScheduled = false;
      render();
    });
  };

  if (options.helpLines && options.helpLines.length > 0) {
    stdout.write(`${options.helpLines.join("\n")}\n`);
  }
  if (options.ghostHintLabel && options.ghostText.length > 0 && !suppressFullGhost) {
    inlineRenderer.writeHint(options.ghostHintLabel, options.ghostText);
  }

  refreshGhostText();
  scheduleRender();

  return await runInlinePromptSession(options, {
    onClose(rejected) {
      closed = true;
      if (rejected) options.onChange?.(value);
    },
    clear: inlineRenderer.clear,
    async onKey(parsed, submit) {
      const acceptGhostText = (): boolean => {
        if (ghostText.length === 0) {
          return false;
        }
        value += ghostText;
        templateCycleState = undefined;
        refreshGhostText();
        scheduleRender();
        return true;
      };

      const cycleTemplateCandidates = (direction: "up" | "down"): boolean => {
        const completionKind = getCompletionKind();
        if (!completionKind) {
          return false;
        }
        const completion = resolveTemplateCompletionMatch(value, completionKind);
        if (!completion || completion.candidates.length <= 1) {
          return false;
        }

        const currentIndex =
          templateCycleState?.scopeKey === completion.scopeKey ? templateCycleState.index : 0;
        const delta = direction === "down" ? 1 : -1;
        const nextIndex =
          (currentIndex + delta + completion.candidates.length) % completion.candidates.length;
        templateCycleState = {
          scopeKey: completion.scopeKey,
          index: nextIndex,
        };
        refreshGhostText();
        scheduleRender();
        return true;
      };

      if (parsed.kind === "arrow") {
        if (parsed.direction === "right" && acceptGhostText()) {
          return;
        }

        if (
          (parsed.direction === "up" || parsed.direction === "down") &&
          cycleTemplateCandidates(parsed.direction)
        ) {
          return;
        }

        beep(stdout);
        scheduleRender();
        return;
      }

      const nextStr = parsed.str;
      const nextKey = parsed.key;

      if (nextKey.name === "return" || nextKey.name === "enter") {
        const validation = await options.validate(value);
        if (closed) return;
        if (validation === true) {
          submit(value);
          return;
        }
        inlineRenderer.clear();
        const label = styleCliDiagnosticLabel(
          {
            colorEnabled: options.colorEnabled ?? resolveCliColorEnabled(),
            palette: options.palette,
          },
          stdout,
          "error",
          "Error:",
        );
        // Validation text is explanatory; never let control characters alter the prompt.
        const message = validation.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ");
        stdout.write(`${label} ${message}\n`);
        scheduleRender();
        return;
      }

      if (nextKey.ctrl && nextKey.name === "u") {
        value = "";
        templateCycleState = undefined;
        refreshGhostText();
        scheduleRender();
        return;
      }

      if (nextKey.name === "tab") {
        if (acceptGhostText()) {
          return;
        }
        beep(stdout);
        scheduleRender();
        return;
      }

      if (nextKey.name === "backspace") {
        if (value.length === 0) {
          beep(stdout);
          scheduleRender();
          return;
        }
        value = value.slice(0, -1);
        templateCycleState = undefined;
        refreshGhostText();
        scheduleRender();
        return;
      }

      if (isPrintableInput(nextStr, nextKey)) {
        value += nextStr;
        templateCycleState = undefined;
        refreshGhostText();
        scheduleRender();
        return;
      }

      scheduleRender();
    },
  });
}
