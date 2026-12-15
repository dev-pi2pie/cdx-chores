import { AsyncLocalStorage } from "node:async_hooks";
import figures from "@inquirer/figures";
import * as prompts from "@inquirer/prompts";
import searchPrompt from "@inquirer/search";
import type { Context } from "@inquirer/type";
import { getMenuTheme } from "../interactive/menu-prompt";
import type { CliRuntime } from "../types";

// Inquirer normally uses process-wide color detection. Keep this override local
// to one Interactive session, including workflows that open nested prompts.
const presentation = new AsyncLocalStorage<Pick<CliRuntime, "colorEnabled" | "stdout">>();

export function withPromptPresentation<T>(runtime: CliRuntime, run: () => T): T {
  return presentation.run(runtime, run);
}

const plain = (text: string) => text;

function presented<T extends object>(config: T, context?: Context): T {
  const runtime = presentation.getStore();
  // A custom theme already handles presentation and may have dynamic layout getters.
  if (!runtime || ("theme" in config && config.theme)) return config;
  const output = context?.output ?? runtime.stdout;
  if (runtime.colorEnabled && "isTTY" in output && output.isTTY) return config;
  const menu = getMenuTheme({ colorEnabled: false }, output);
  return {
    ...config,
    theme: {
      ...menu,
      icon: { checked: figures.circleFilled, disabledChecked: figures.circleDouble },
      spinner: { frames: ["⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏"] },
      style: {
        ...menu.style,
        searchTerm: plain,
        help: plain,
        key: (text: string) => `<${text}>`,
        defaultAnswer: (text: string) => `(${text})`,
      },
    },
  };
}

export const select: typeof prompts.select = (config, context) =>
  prompts.select(presented(config, context), context);
export const confirm: typeof prompts.confirm = (config, context) =>
  prompts.confirm(presented(config, context), context);
export const input: typeof prompts.input = (config, context) =>
  prompts.input(presented(config, context), context);
export const checkbox: typeof prompts.checkbox = (config, context) =>
  prompts.checkbox(presented(config, context), context);
export const editor: typeof prompts.editor = (config, context) =>
  prompts.editor(presented(config, context), context);
export const search: typeof searchPrompt = (config, context) =>
  searchPrompt(presented(config, context), context);
