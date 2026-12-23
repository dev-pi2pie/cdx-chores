#!/usr/bin/env node
import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { createInterface } from "node:readline";

if (process.argv[2] === "exec" && process.argv[3] === "--help") process.exit(0);

const env = { home: process.env.CODEX_HOME ?? null, marker: process.env.CDX_TEST_ENV_MARKER };
const send = (message) => console.log(JSON.stringify(message));
if (process.argv[2] === "app-server") {
  for await (const line of createInterface({ input: process.stdin })) {
    const { id, method } = JSON.parse(line);
    if (method === "initialized") continue;
    const result =
      method === "initialize"
        ? {
            codexHome: resolve(process.env.CODEX_HOME || "/fixture-default"),
            userAgent: "cdx_chores/0.153.4 (fixture)",
          }
        : { config: { captured: env } };
    send({ id, result });
  }
} else if (process.argv[2] === "exec") {
  let prompt = "";
  for await (const chunk of process.stdin.setEncoding("utf8")) prompt += chunk;
  const { response, promptPath } = env.marker
    ? { response: env }
    : JSON.parse(await readFile(new URL("./response.json", import.meta.url), "utf8"));
  if (promptPath) await writeFile(promptPath, prompt);
  send({ type: "thread.started", thread_id: "stub-thread" });
  send({ type: "turn.started" });
  send({
    type: "item.completed",
    item: { id: "msg-1", type: "agent_message", text: JSON.stringify(response) },
  });
  send({
    type: "turn.completed",
    usage: { input_tokens: 1, cached_input_tokens: 0, output_tokens: 1 },
  });
} else throw new Error("Unexpected synthetic Codex command.");
