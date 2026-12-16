import * as prompts from "@inquirer/prompts";
import { mock } from "bun:test";
import assert from "node:assert/strict";
import { writeFile } from "node:fs/promises";
import { join } from "node:path";

import type { MarkdownPdfCodexProfileRunner } from "../../../../src/adapters/codex/markdown-pdf-profile";
import type { MarkdownPdfTemplateCodexRunner } from "../../../../src/adapters/codex/markdown-pdf-template";
import * as waitingIndicator from "../../../../src/cli/tui/waiting-indicator";
import { createCapturedRuntime } from "../../../helpers/cli-test-utils";
import {
  adaptedProfileResponse,
  adaptedTemplateResponse,
  BASE_PROFILE,
} from "../../actions/project-codex/prepared-fixtures";
import { PROJECT_HEADER_REVISION_CHOICES } from "../codex-authoring-fixtures";

const [mode, cwd] = process.argv.slice(2);
assert(cwd && ["direct", "piped", "deterministic", "fallback", "revision"].includes(mode ?? ""));
const { runtime, stdout, stderr } = createCapturedRuntime({ cwd, colorEnabled: false });
Object.assign(stderr, { isTTY: mode !== "piped", columns: 100 });

let now = 0;
let pending: { at: number; tick: () => void } | undefined;
function advance(ms: number): void {
  const target = now + ms;
  while (pending && pending.at <= target) {
    const timer = pending;
    pending = undefined;
    now = timer.at;
    timer.tick();
  }
  now = target;
}

const indicator = { ...waitingIndicator };
mock.module(new URL("../../../../src/cli/tui/waiting-indicator.ts", import.meta.url).href, () => ({
  ...indicator,
  startWaitingIndicator: ((stream, label, options) =>
    indicator.startWaitingIndicator(stream, label, {
      ...options,
      schedule(tick, delay) {
        assert.equal(pending, undefined, "only one timer may own the terminal");
        const timer = { at: now + delay, tick };
        pending = timer;
        return () => {
          if (pending === timer) pending = undefined;
        };
      },
    })) satisfies typeof indicator.startWaitingIndicator,
}));

function assertQuiet(): void {
  assert.equal(pending, undefined);
  assert.equal(stderr.listenerCount("resize"), 0);
}

function frameAtDeadline(label: string, remainingMs: number): void {
  const before = stderr.text;
  advance(remainingMs - 1);
  assert.equal(stderr.text, before, "249 ms at the helper boundary");
  advance(1);
  assert.equal(stderr.text, `${before}⠋ ${label}`, "first frame at 250 ms");
}

const directProfile = "Requesting Codex Markdown PDF project profile recommendation";
const directTemplate = "Requesting Codex Markdown PDF project template recommendation";
const profileLabel = mode === "revision" ? "Preparing project profile with Codex" : directProfile;
const templateLabel =
  mode === "revision" ? "Preparing project template with Codex" : directTemplate;
const clear = "\r\x1b[2K\r";
const outcome = `${templateLabel}... ${mode === "fallback" ? "fallback" : "done"}\n`;

let profileStart = 0;
let profileCalls = 0;
let templateCalls = 0;
let consents = 0;
const profileRunner: MarkdownPdfCodexProfileRunner = async ({ prompt }) => {
  assert.notEqual(mode, "deterministic");
  profileCalls++;
  profileStart = now;
  if (mode === "revision") {
    assert.equal(consents, profileCalls, "one explicit consent before each candidate request");
    assert(prompt.includes(profileCalls === 1 ? "First title" : "Revised title"));
  }
  if (mode !== "piped") {
    assert.equal(pending?.at, profileStart + 250, "Profile arms a fresh wait at helper entry");
    if (profileCalls === 1) {
      const before = stderr.text;
      advance(200);
      assert.equal(stderr.text, before);
    } else {
      frameAtDeadline(profileLabel, 250);
    }
  }
  return JSON.stringify({
    ...JSON.parse(adaptedProfileResponse()),
    selected_candidate_id: "default",
    unmatched_directions: ["custom template spacing"],
    ...(mode === "fallback"
      ? {
          decision_mode: "conservative-fallback",
          accepted_patches: [],
          fallback_reason: "The default profile is the strongest candidate.",
        }
      : {}),
  });
};

const templateRunner: MarkdownPdfTemplateCodexRunner = async () => {
  templateCalls++;
  if (mode !== "piped") {
    if (templateCalls === 1) {
      assert.equal(now, profileStart + 200);
      assert.equal(pending?.at, profileStart + 250, "Template retains Profile's deadline");
      frameAtDeadline(templateLabel, 50);
    } else {
      const before = stderr.text;
      advance(100);
      assert.equal(stderr.text, `${before}\r⠙ ${templateLabel}\x1b[K`);
    }
  }
  const response = JSON.parse(adaptedTemplateResponse());
  Object.assign(response.slots.cover, { enabled: false, image_fit: "", style: "none" });
  response.managed_assets = [];
  return JSON.stringify(response);
};

if (mode === "revision") {
  const selections = [
    ...PROJECT_HEADER_REVISION_CHOICES.slice(0, -1),
    "change-setup",
    "continue",
    "cancel",
  ];
  const inputs = ["First title", "Use generous line spacing", "Revised title"];
  const confirmations = [true, false, true];
  let reviews = 0;
  let headerPrompts = 0;

  async function holdPrompt(): Promise<void> {
    const before = stderr.text;
    assertQuiet();
    advance(400);
    await Promise.resolve();
    assert.equal(stderr.text, before);
  }

  const promptExports = { ...prompts };
  mock.module("@inquirer/prompts", () => ({
    ...promptExports,
    select: async ({ message }: { message: string }) => {
      if (message === "Recipe review next step") {
        assertQuiet();
        reviews++;
        assert.equal(stderr.text.split(outcome).length - 1, Math.min(reviews, 2));
        const completion = stderr.text.lastIndexOf(clear + outcome);
        assert(
          completion >= 0 && completion < stderr.text.lastIndexOf("Markdown PDF recipe review"),
        );
      }
      const choice = selections.shift();
      assert(choice, `Unexpected select prompt: ${message}`);
      return choice;
    },
    confirm: async ({ message }: { message: string }) => {
      if (message === "Send these prepared signals to Codex Assistant?") {
        await holdPrompt();
        consents++;
        assert.equal(profileCalls, consents - 1);
        return true;
      }
      const choice = confirmations.shift();
      assert.notEqual(choice, undefined, `Unexpected confirmation: ${message}`);
      return choice;
    },
    input: async ({ message }: { message: string }) => {
      if (message === "Header left content" && ++headerPrompts === 2) await holdPrompt();
      const value = inputs.shift();
      assert(value, `Unexpected input prompt: ${message}`);
      return value;
    },
    checkbox: async () => ["top-left"],
  }));

  const service = { ...(await import("../../../../src/cli/interactive/markdown/codex-service")) };
  mock.module(
    new URL("../../../../src/cli/interactive/markdown/codex-service.ts", import.meta.url).href,
    () => ({
      ...service,
      prepareMarkdownPdfCodexCandidate: ((runtime, setup, options) =>
        service.prepareMarkdownPdfCodexCandidate(runtime, setup, {
          ...options,
          internalProfileCodexRunner: profileRunner,
          internalTemplateCodexRunner: templateRunner,
        })) satisfies typeof service.prepareMarkdownPdfCodexCandidate,
    }),
  );

  const { runMarkdownPdfCodexAuthoring } =
    await import("../../../../src/cli/interactive/markdown/codex-authoring");
  const { resolvePathPromptRuntimeConfig } =
    await import("../../../../src/cli/prompts/path-config");
  const { stdin } = runtime;
  const pathContext = {
    cwd,
    stdin,
    stdout: runtime.stdout,
    runtimeConfig: resolvePathPromptRuntimeConfig(),
  };
  assert.deepEqual(
    await runMarkdownPdfCodexAuthoring(runtime, pathContext, {
      artifact: "project-bundle",
      backToMode: false,
      codexTimeoutMs: 30_000,
      entry: "pdf-recipes",
      fontHintEditor: {
        cancel() {},
        async edit() {
          throw new Error("Unexpected font hint edit");
        },
      },
    }),
    { kind: "complete" },
  );
  assert.equal(headerPrompts, 2);
  assert.equal(consents, 2);
  assert.equal(reviews, 3, "the third review reuses the revised candidate");
  assert(stderr.text.includes('Entered top-left text: "First title"'));
  assert(stderr.text.includes('Entered top-left text: "Revised title"'));
  assert.equal(selections.length + inputs.length + confirmations.length, 0);
} else {
  const { actionMdPdfProjectCodex } =
    await import("../../../../src/cli/markdown-pdf/project-codex/run");
  stdout.on("write", assertQuiet);
  if (mode === "deterministic") await writeFile(join(cwd, "base.yml"), BASE_PROFILE, "utf8");
  await actionMdPdfProjectCodex(runtime, {
    baseProfile: mode === "deterministic" ? "base.yml" : undefined,
    dryRun: true,
    intent: mode === "deterministic" ? undefined : "Use generous line spacing",
    output: "project-output",
    profileCodexRunner: profileRunner,
    templateCodexRunner: templateRunner,
  });
  if (mode === "deterministic") {
    assert(stdout.text.includes("deterministic"));
    assert.equal(stderr.text, "");
  } else if (mode === "piped") {
    assert(stdout.text.includes("adapted"));
    assert.equal(stderr.text, `${directProfile}...\n${directTemplate}...\n`);
  } else {
    assert(stdout.text.includes(mode === "fallback" ? "conservative-fallback" : "adapted"));
    assert.equal(stderr.text, `⠋ ${templateLabel}${clear}${outcome}`);
  }
}

const finished = stderr.text;
assertQuiet();
advance(400);
assert.equal(stderr.text, finished);
console.log(JSON.stringify({ profileCalls, templateCalls }));
