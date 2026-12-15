import { input, select } from "../../prompts/inquirer";
import { getMenuTheme, selectInteractiveMenuChoice, type MenuPresentation } from "../menu-prompt";
import { resolveCliColorEnabled } from "../../colors";
import { getDisplayWidth, truncateToDisplayWidth } from "../../text-display-width";

export interface FramePromptIO extends Partial<MenuPresentation> {
  input: NodeJS.ReadStream;
  output: NodeJS.WritableStream;
  signal?: AbortSignal;
}

function cancelledPrompt(cause?: unknown): Error {
  const error = new Error("Prompt cancelled", { cause });
  error.name = "AbortPromptError";
  return error;
}

async function invokePrompt<T>(
  signals: (AbortSignal | undefined)[],
  invoke: (signal: AbortSignal) => Promise<T>,
): Promise<T> {
  const combined = AbortSignal.any(
    signals.filter((signal): signal is AbortSignal => signal !== undefined),
  );
  if (combined.aborted) throw cancelledPrompt(combined.reason);
  const controller = new AbortController();
  let pending: NodeJS.Immediate | undefined;
  let initializing = true;
  // Inquirer queues its initial effects with setImmediate. Let that initialization
  // finish before abort cleanup, otherwise effects can attach listeners after close.
  const abort = () => {
    if (!initializing) pending = setImmediate(() => controller.abort(combined.reason));
  };
  combined.addEventListener("abort", abort, { once: true });
  try {
    const prompt = invoke(controller.signal);
    initializing = false;
    if (combined.aborted) abort();
    const result = await prompt;
    if (combined.aborted) throw cancelledPrompt(combined.reason);
    return result;
  } finally {
    combined.removeEventListener("abort", abort);
    if (pending) clearImmediate(pending);
  }
}

export async function chooseFrameOption<Value extends string>(
  io: FramePromptIO,
  message: string,
  choices: {
    name: string;
    value: Value;
    description?: string;
    disabled?: boolean | string;
    compactDescription?: string;
  }[],
  exitValue: Value,
  defaultValue?: Value,
): Promise<Value> {
  const safeText = (value: string) => value.replace(/[\p{Cc}\p{Cf}\p{Zl}\p{Zp}]/gu, " ");
  const promptMessage = safeText(message);
  const promptChoices = choices.map((choice) => ({
    ...choice,
    name: safeText(choice.name),
    ...(choice.description
      ? {
          description: choice.compactDescription
            ? choice.description.split("\n").map(safeText).join("\n")
            : safeText(choice.description),
        }
      : {}),
    ...(choice.compactDescription
      ? { compactDescription: choice.compactDescription.split("\n").map(safeText).join("\n") }
      : {}),
    ...(typeof choice.disabled === "string" ? { disabled: safeText(choice.disabled) } : {}),
  }));
  const terminalSize = () => {
    const terminal = io.output as NodeJS.WritableStream & { rows?: number; columns?: number };
    return {
      rows: Number.isSafeInteger(terminal.rows) && terminal.rows! > 0 ? terminal.rows! : undefined,
      columns:
        Number.isSafeInteger(terminal.columns) && terminal.columns! > 0 ? terminal.columns! : 80,
    };
  };
  const help = () =>
    terminalSize().columns < 40
      ? "Up/Down | Enter | Esc Back"
      : "Up/Down navigate | Enter select | Esc Back";
  const textRows = (text: string, columns: number) =>
    text
      .split("\n")
      .reduce((total, line) => total + Math.max(1, Math.ceil(getDisplayWidth(line) / columns)), 0);
  const fitDescription = (text: string) => {
    const { rows, columns } = terminalSize();
    if (rows === undefined) return text;
    const headerRows = Math.ceil(getDisplayWidth(`? ${promptMessage}`) / columns);
    const helpRows = Math.ceil(getDisplayWidth(help()) / columns);
    // Keep a choice row, a separator and a margin visible even with a long description.
    const availableRows = Math.max(0, rows - headerRows - helpRows - 3);
    const width = availableRows * columns;
    const flattened = text.replaceAll("\n", " ");
    return textRows(text, columns) <= availableRows
      ? text
      : width > 3
        ? truncateToDisplayWidth(flattened, width - 3) + "..."
        : "";
  };
  const description = (choice: (typeof promptChoices)[number]) => {
    const { rows, columns } = terminalSize();
    if (!choice.description) return undefined;
    const available =
      rows === undefined
        ? Infinity
        : rows -
          textRows(`? ${promptMessage}`, columns) -
          textRows(help(), columns) -
          textRows(`> ${choice.name}`, columns) -
          2;
    if (textRows(choice.description, columns) <= available) return choice.description;
    if (choice.compactDescription && textRows(choice.compactDescription, columns) <= available)
      return choice.compactDescription;
    return fitDescription(choice.compactDescription ?? choice.description);
  };
  const pageSize = () => {
    const { rows, columns } = terminalSize();
    if (rows === undefined) return 7;
    const lines = (text: string) => textRows(text, columns);
    const descriptionRows = Math.max(
      0,
      ...promptChoices.map((choice) => (choice.description ? lines(description(choice) ?? "") : 0)),
    );
    // Inquirer paginates already wrapped rows. Reserve the header, help, and terminal margin.
    return Math.max(
      1,
      Math.min(7, rows - lines(`? ${promptMessage}`) - lines(help()) - descriptionRows - 2),
    );
  };
  const theme = getMenuTheme(
    {
      colorEnabled: io.colorEnabled ?? resolveCliColorEnabled(),
      colorTheme: io.colorTheme,
      palette: io.palette,
    },
    io.output,
  );
  return await selectInteractiveMenuChoice({
    message: promptMessage,
    choices: promptChoices,
    exitValue,
    input: io.input,
    output: io.output,
    selectImpl: (options, context) =>
      invokePrompt([io.signal, context?.signal], (signal) =>
        select<Value>(
          {
            ...options,
            choices: promptChoices,
            loop: false,
            default: promptChoices.some(
              (choice) => choice.value === defaultValue && !choice.disabled,
            )
              ? defaultValue
              : promptChoices.find((choice) => !choice.disabled)?.value,
            get pageSize() {
              return pageSize();
            },
            theme: {
              ...theme,
              style: {
                ...theme.style,
                // Keep choices stable so resizing and rendering preserve the active selection.
                description: (text: string) => {
                  const choice = promptChoices.find((choice) => choice.description === text);
                  const fitted = choice ? (description(choice) ?? "") : text;
                  return fitted ? theme.style.description(fitted) : fitted;
                },
                keysHelpTip: help,
              },
            },
          },
          { ...context, signal },
        ),
      ),
  });
}

export async function enterFrameValue(
  io: FramePromptIO,
  options: {
    message: string;
    default?: string;
    validate: (value: string) => true | string;
    transformer?: (value: string, flags: { isFinal: boolean }) => string;
    onChange?: (value: string) => void;
    /** Revisited drafts are editable; ordinary defaults remain suggestions. */
    editableDefault?: boolean;
  },
): Promise<string | undefined> {
  // Empty input is invalid for these fields, so it is also an unambiguous Escape result.
  const answer = await selectInteractiveMenuChoice<string>({
    message: options.message,
    choices: [],
    exitValue: "",
    input: io.input,
    output: io.output,
    selectImpl: (_choices, context) =>
      invokePrompt([io.signal, context?.signal], (signal) =>
        input(
          {
            ...options,
            prefill: options.editableDefault ? "editable" : "tab",
            ...(options.onChange
              ? {
                  transformer: (value: string, flags: { isFinal: boolean }) => {
                    options.onChange!(value);
                    return options.transformer?.(value, flags) ?? value;
                  },
                }
              : {}),
          },
          { ...context, signal },
        ),
      ),
  });
  return answer === "" ? undefined : answer;
}
