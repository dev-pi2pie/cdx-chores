import { describe, expect, test } from "bun:test";

import { stripAnsi } from "../../helpers/ansi";
import { VirtualTerminal, wrapAscii } from "../inline-rendering/virtual-terminal";
import { FakePromptReadStream, FakePromptWriteStream, nextRenderTick } from "./prompt-fixtures";

const textInlineModuleId = "../../../src/cli/prompts/text-inline?cli-foundations-terminal";
const { promptTextInlineGhost } = (await import(
  textInlineModuleId
)) as typeof import("../../../src/cli/prompts/text-inline");

describe("text inline terminal controller", () => {
  test("signal abort restores the editor and suppresses delayed validation before the next prompt", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const controller = new AbortController();
    let release!: (value: string) => void;
    const validation = new Promise<string>((resolve) => {
      release = resolve;
    });
    const prompt = promptTextInlineGhost({
      message: "Template",
      ghostText: "",
      initialValue: "candidate",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      signal: controller.signal,
      validate: () => validation,
    });
    await nextRenderTick();
    stdin.emit("keypress", "\r", { name: "return" });
    controller.abort();
    await expect(prompt).rejects.toMatchObject({ name: "ExitPromptError" });
    expect(stdin.rawModeCalls).toEqual([true, false]);
    expect(stdin.listenerCount("keypress")).toBe(0);
    expect(stdout.text).toContain("\x1b[?25h");
    const next = promptTextInlineGhost({
      message: "Next prompt",
      ghostText: "",
      initialValue: "ready",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: () => true,
    });
    await nextRenderTick();
    release("Stale validation error");
    await nextRenderTick();
    expect(stdout.text).not.toContain("Stale validation error");
    stdin.emit("keypress", "\r", { name: "return" });
    expect(await next).toBe("ready");
    expect(stdin.rawModeCalls).toEqual([true, false, true, false]);
    expect(stdin.listenerCount("keypress")).toBe(0);
  });

  test("pre-aborted text input does not take raw terminal ownership", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const controller = new AbortController();
    controller.abort();
    await expect(
      promptTextInlineGhost({
        message: "Template",
        ghostText: "",
        stdin: stdin as unknown as NodeJS.ReadStream,
        stdout: stdout as unknown as NodeJS.WritableStream,
        signal: controller.signal,
        validate: () => true,
      }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(stdin.rawModeCalls).toEqual([]);
    expect(stdin.listenerCount("keypress")).toBe(0);
  });

  test("a failing draft callback still restores the terminal on cancellation", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const controller = new AbortController();
    let draftOnCancel: string | undefined;
    const prompt = promptTextInlineGhost({
      message: "Template",
      ghostText: "",
      initialValue: "draft",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      signal: controller.signal,
      onChange: (value) => {
        if (controller.signal.aborted) {
          draftOnCancel = value;
          throw new Error("Draft callback failed");
        }
      },
      validate: () => true,
    });
    await nextRenderTick();
    controller.abort();
    await expect(prompt).rejects.toMatchObject({ name: "ExitPromptError" });
    expect(draftOnCancel).toBe("draft");
    expect(stdin.rawModeCalls).toEqual([true, false]);
    expect(stdin.listenerCount("keypress")).toBe(0);
    expect(stdout.text).toContain("\x1b[?25h");
  });

  test("promptTextInlineGhost prints help lines once while rerendering only the input line", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const prompt = promptTextInlineGhost({
      message: "Template",
      helpLines: [
        "Custom filename template",
        "Main placeholders: {prefix}, {timestamp}, {date}, {stem}, {uid}, {serial}",
      ],
      ghostHintLabel: "Template suggestion (Right arrow to accept)",
      ghostText: "{timestamp}-{stem}",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: (value) => (value.trim().length > 0 ? true : "Required"),
    });

    await nextRenderTick();
    stdin.emit("keypress", "a", { name: "a" });
    await nextRenderTick();
    stdin.emit("keypress", "b", { name: "b" });
    await nextRenderTick();
    stdin.emit("keypress", "\r", { name: "return" });

    await expect(prompt).resolves.toBe("ab");
    expect(stdout.text.match(/Custom filename template/g)?.length).toBe(1);
    expect(
      stdout.text.match(
        /Main placeholders: \{prefix\}, \{timestamp\}, \{date\}, \{stem\}, \{uid\}, \{serial\}/g,
      )?.length,
    ).toBe(1);
    expect(
      stdout.text.match(/Template suggestion \(Right arrow to accept\): \{timestamp\}-\{stem\}/g)
        ?.length,
    ).toBe(1);
    expect(stdout.text).toContain("Template a");
    expect(stdout.text).toContain("Template ab");
  });

  test("promptTextInlineGhost treats q as literal input after existing text", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const prompt = promptTextInlineGhost({
      message: "Template",
      ghostText: "{timestamp}-{stem}",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: (value) => (value.trim().length > 0 ? true : "Required"),
    });

    await nextRenderTick();
    stdin.emit("keypress", "a", { name: "a" });
    await nextRenderTick();
    stdin.emit("keypress", "q", { name: "q" });
    await nextRenderTick();
    stdin.emit("keypress", "\r", { name: "return" });

    await expect(prompt).resolves.toBe("aq");
    expect(stdout.text).toContain("Template aq");
  });

  test("promptTextInlineGhost renders a dimmed ghost placeholder until typing starts", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const prompt = promptTextInlineGhost({
      colorEnabled: true,
      message: "Template",
      ghostText: "{timestamp}-{stem}",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: (value) => (value.trim().length > 0 ? true : "Required"),
    });

    await nextRenderTick();
    expect(stdout.text).toContain("Template ");
    expect(stdout.text).toContain("\x1b[2m{timestamp}-{stem}\x1b[22m");

    stdin.emit("keypress", "a", { name: "a" });
    await nextRenderTick();
    expect(stdout.text).toContain("Template a");

    stdin.emit("keypress", "\r", { name: "return" });
    await expect(prompt).resolves.toBe("a");
  });

  test("promptTextInlineGhost accepts the full ghost placeholder with right arrow", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const prompt = promptTextInlineGhost({
      colorEnabled: false,
      ghostHintLabel: "Suggestion",
      message: "Template",
      ghostText: "{timestamp}-{stem}",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: (value) => (value.trim().length > 0 ? true : "Required"),
    });

    await nextRenderTick();
    expect(stdout.text).toContain("Suggestion: {timestamp}-{stem}");
    expect(stdout.text).toContain("\x1b7{timestamp}-{stem}\x1b8");
    expect(stripAnsi(stdout.text)).toBe(stdout.text);
    stdin.emit("keypress", "", { name: "right" });
    stdin.emit("keypress", "\r", { name: "return" });

    await expect(prompt).resolves.toBe("{timestamp}-{stem}");
    expect(stdout.text).toContain("Template {timestamp}-{stem}");
  });

  test("promptTextInlineGhost rejects on Esc and restores the raw session", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const prompt = promptTextInlineGhost({
      message: "Template",
      ghostText: "{timestamp}-{stem}",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: (value) => (value.trim().length > 0 ? true : "Required"),
    });

    await nextRenderTick();
    stdin.emit("keypress", "\x1b", { name: "escape" });

    await expect(prompt).rejects.toMatchObject({
      name: "ExitPromptError",
      message: "User aborted prompt",
    });
    expect(stdin.rawModeCalls).toEqual([true, false]);
    expect(stdout.text).toContain("\x1b[?25h");
  });

  test("promptTextInlineGhost cancels and restores raw mode with an initial value", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const prompt = promptTextInlineGhost({
      message: "Page-number label",
      ghostText: "Page {page} of {pages}",
      initialValue: "Page {page}",
      completionKind: "markdown-pdf-page-label",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: (value) => (value.includes("{page}") ? true : "Include {page}"),
    });

    await nextRenderTick();
    stdin.emit("keypress", "\x03", { ctrl: true, name: "c" });

    await expect(prompt).rejects.toMatchObject({
      name: "ExitPromptError",
      message: "User aborted prompt",
    });
    expect(stdin.rawModeCalls).toEqual([true, false]);
    expect(stdin.pauseCalls).toBe(1);
    expect(stdout.text).toContain("\x1b[?25h");
  });

  test("promptTextInlineGhost uses display width for non-ASCII ghost cursor positioning", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    const prompt = promptTextInlineGhost({
      colorEnabled: true,
      message: "Template",
      ghostText: "資料😀.csv",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: (value) => (value.trim().length > 0 ? true : "Required"),
    });

    await nextRenderTick();
    expect(stdout.text).toContain("\x1b7");
    expect(stdout.text).toContain("\x1b8");
    expect(stdout.text).toContain("\x1b[2m資料😀.csv\x1b[22m");

    stdin.emit("keypress", "\x1b", { name: "escape" });
    await expect(prompt).rejects.toMatchObject({
      name: "ExitPromptError",
      message: "User aborted prompt",
    });
  });

  test("promptTextInlineGhost clears wrapped rows on Esc", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    stdout.columns = 20;
    const prompt = promptTextInlineGhost({
      message: "Template",
      ghostText: "{timestamp}-{stem}-{uid}-very-long-placeholder",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: (value) => (value.trim().length > 0 ? true : "Required"),
    });

    await nextRenderTick();
    stdin.emit("keypress", "\x1b", { name: "escape" });

    await expect(prompt).rejects.toMatchObject({
      name: "ExitPromptError",
      message: "User aborted prompt",
    });

    const terminal = new VirtualTerminal(stdout.columns);
    terminal.write(stdout.text);
    expect(terminal.getVisibleLines()).toEqual([]);
  });

  test("promptTextInlineGhost clears wrapped rows while shrinking with backspace", async () => {
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    stdout.columns = 20;
    const prompt = promptTextInlineGhost({
      message: "Template",
      ghostText: "",
      stdin: stdin as unknown as NodeJS.ReadStream,
      stdout: stdout as unknown as NodeJS.WritableStream,
      validate: (value) => (value.trim().length > 0 ? true : "Required"),
    });
    const longInput = "very-long-template-name-with-many-segments";
    const submitted = "very-long";

    await nextRenderTick();
    for (const character of longInput) {
      stdin.emit("keypress", character, { name: character });
    }
    await nextRenderTick();
    const backspaceCount = longInput.length - submitted.length;
    for (let index = 0; index < backspaceCount; index += 1) {
      stdin.emit("keypress", "\b", { name: "backspace" });
    }
    await nextRenderTick();
    stdin.emit("keypress", "\r", { name: "return" });

    await expect(prompt).resolves.toBe(submitted);

    const terminal = new VirtualTerminal(stdout.columns);
    terminal.write(stdout.text);
    expect(terminal.getVisibleLines()).toEqual(wrapAscii(`Template ${submitted}`, stdout.columns));
  });
});

describe("visible inline text validation", () => {
  test.each([true, false])(
    "shows a diagnostic and permits correction with color=%s",
    async (colorEnabled) => {
      const stdin = new FakePromptReadStream();
      const stdout = new FakePromptWriteStream();
      stdout.columns = 40;
      const message = "Maximum 512 characters; entered 513. Shorten the text to continue.";
      const prompt = promptTextInlineGhost({
        message: "Header",
        ghostText: "",
        initialValue: "x".repeat(513),
        colorEnabled,
        palette: { theme: "light", origin: "explicit" },
        stdin: stdin as unknown as NodeJS.ReadStream,
        stdout: stdout as unknown as NodeJS.WritableStream,
        validate: (value) => (value.length > 512 ? message : true),
      });
      await nextRenderTick();
      stdin.emit("keypress", "\r", { name: "return" });
      await nextRenderTick();
      expect(stdout.text).toContain(message);
      if (colorEnabled) expect(stdout.text).toContain("\x1b[1m\x1b[30mError:\x1b[39m\x1b[22m");
      else expect(stdout.text).not.toContain("\x1b[30m");
      expect(stdin.rawModeCalls).toEqual([true]);
      stdin.emit("keypress", "\b", { name: "backspace" });
      await nextRenderTick();
      stdin.emit("keypress", "\r", { name: "return" });
      expect(await prompt).toBe("x".repeat(512));
      expect(stdin.rawModeCalls).toEqual([true, false]);
      const terminal = new VirtualTerminal(stdout.columns);
      terminal.write(stdout.text);
      expect(terminal.getVisibleLines()).toEqual([
        ...wrapAscii(`Error: ${message}`, stdout.columns),
        ...wrapAscii(`Header ${"x".repeat(512)}`, stdout.columns),
      ]);
    },
  );
  test("honors NO_COLOR when no runtime color override was supplied", async () => {
    const previous = process.env.NO_COLOR;
    process.env.NO_COLOR = "";
    const stdin = new FakePromptReadStream();
    const stdout = new FakePromptWriteStream();
    try {
      const prompt = promptTextInlineGhost({
        message: "Header",
        ghostText: "suggestion",
        ghostHintLabel: "Hint",
        stdin: stdin as unknown as NodeJS.ReadStream,
        stdout: stdout as unknown as NodeJS.WritableStream,
        validate: () => "Correct this value",
      });
      await nextRenderTick();
      stdin.emit("keypress", "\r", { name: "return" });
      await nextRenderTick();
      expect(stdout.text).toContain("Error: Correct this value");
      expect(stdout.text).toContain("Hint: suggestion");
      expect(stripAnsi(stdout.text)).toBe(stdout.text);
      stdin.emit("keypress", "\x03", { name: "c", ctrl: true });
      await expect(prompt).rejects.toMatchObject({ name: "ExitPromptError" });
      expect(stdin.rawModeCalls).toEqual([true, false]);
    } finally {
      if (previous === undefined) delete process.env.NO_COLOR;
      else process.env.NO_COLOR = previous;
    }
  });
});
