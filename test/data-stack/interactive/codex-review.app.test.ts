import { describe, expect, test } from "bun:test";

import { runDataStackInteractiveHarness, stripAnsi } from "./support";

describe("interactive data stack codex review", () => {
  test("reviews and accepts interactive data stack Codex recommendations before writing", () => {
    const result = runDataStackInteractiveHarness({
      captureCodexTimeouts: true,
      codexExecution: {
        model: "example-model",
        provider: "example-provider",
        reasoningEffort: "high",
      },
      selectQueue: [
        "data",
        "data:stack",
        "csv",
        "accept",
        "strict",
        "json",
        "codex",
        "accept",
        "write",
      ],
      optionalPathQueue: [undefined],
      confirmQueue: [false, true, true],
      dataStackCodexRecommendations: [
        {
          confidence: 0.91,
          id: "rec_unique_id",
          patches: [{ op: "replace", path: "/duplicates/uniqueBy", value: ["id"] }],
          reasoningSummary: "The id column has unique values in the sampled rows.",
          title: "Use id as the unique key",
        },
      ],
    });

    expect(result.stderr).toContain("Codex session retention: keep (default)\n");
    expect(result.codexReportWrites).toEqual([
      {
        path: expect.stringContaining("data-stack-codex-report-20260225T000000Z-testabcd.json"),
        options: { recommendationCount: 1 },
      },
    ]);
    expect(result.stackPlanWrites[0]?.options).toMatchObject({
      acceptedRecommendationIds: ["rec_unique_id"],
      derivedFromPayloadId: "stack-payload-test",
      recommendationDecisions: [
        expect.objectContaining({
          decision: "accepted",
          recommendationId: "rec_unique_id",
        }),
      ],
      uniqueBy: ["id"],
    });
    expect(result.actionCalls).toEqual([
      {
        name: "data:stack:codex-suggest",
        options: {
          timeoutMs: 30_000,
          codexExecution: {
            model: "example-model",
            provider: "example-provider",
            reasoningEffort: "high",
          },
        },
      },
      {
        name: "data:stack",
        options: expect.objectContaining({
          uniqueBy: ["id"],
        }),
      },
    ]);
    expect(stripAnsi(result.stderr)).toContain("Accepted Codex changes");
    expect(stripAnsi(result.stderr)).toContain("Re-running stack status preview");
    expect(
      result.promptCalls.filter(
        (call) => call.kind === "select" && call.message === "Stack plan action",
      ),
    ).toHaveLength(1);
    expect(
      result.promptCalls.every((call) => !call.message.toLowerCase().includes("timeout")),
    ).toBe(true);
    expect(
      result.promptCalls.filter(
        (call) => call.kind === "select" && call.message === "Codex-powered analysis checkpoint",
      ),
    ).toHaveLength(1);
  });

  test("clears declined interactive Codex report references before successful writing", () => {
    const result = runDataStackInteractiveHarness({
      selectQueue: [
        "data",
        "data:stack",
        "csv",
        "accept",
        "strict",
        "json",
        "codex",
        "accept",
        "write",
      ],
      optionalPathQueue: [undefined],
      confirmQueue: [false, false, true],
      dataStackCodexRecommendations: [
        {
          confidence: 0.91,
          id: "rec_unique_id",
          patches: [{ op: "replace", path: "/duplicates/uniqueBy", value: ["id"] }],
          reasoningSummary: "The id column has unique values in the sampled rows.",
          title: "Use id as the unique key",
        },
      ],
    });

    expect(result.codexReportWrites).toEqual([]);
    expect(result.actionCalls).toEqual([
      {
        name: "data:stack",
        options: expect.objectContaining({
          uniqueBy: ["id"],
        }),
      },
    ]);
    expect(result.stackPlanWrites[0]?.options).toMatchObject({
      acceptedRecommendationIds: ["rec_unique_id"],
      reportPath: null,
      uniqueBy: ["id"],
    });
    expect(result.promptCalls.map((call) => `${call.kind}:${call.message}`)).toContain(
      "confirm:Keep diagnostic/advisory report?",
    );
    expect(result.removedPaths).toEqual([]);
    expect(stripAnsi(result.stderr)).toContain("Skipped diagnostic/advisory report.");
    expect(stripAnsi(result.stderr)).not.toContain("Codex assist: wrote advisory report");
  });

  test("reviews edited interactive data stack Codex patches before writing", () => {
    const result = runDataStackInteractiveHarness({
      selectQueue: [
        "data",
        "data:stack",
        "csv",
        "accept",
        "strict",
        "json",
        "codex",
        "edit",
        "write",
      ],
      optionalPathQueue: [undefined],
      editorQueue: [
        JSON.stringify([{ op: "replace", path: "/duplicates/policy", value: "report" }], null, 2),
      ],
      confirmQueue: [false, true, true],
      dataStackCodexRecommendations: [
        {
          confidence: 0.8,
          id: "rec_duplicate_policy",
          patches: [{ op: "replace", path: "/duplicates/policy", value: "reject" }],
          reasoningSummary: "Duplicate policy should be explicit.",
          title: "Set duplicate policy",
        },
      ],
    });

    expect(result.stackPlanWrites[0]?.options).toMatchObject({
      duplicatePolicy: "report",
      recommendationDecisions: [
        expect.objectContaining({
          decision: "edited",
          recommendationId: "rec_duplicate_policy",
        }),
      ],
    });
    expect(result.promptCalls.map((call) => `${call.kind}:${call.message}`)).toContain(
      "editor:Edit recommendation patches JSON",
    );
  });

  test("saves an accepted interactive Codex recommendation in dry-run-only mode", () => {
    const result = runDataStackInteractiveHarness({
      selectQueue: [
        "data",
        "data:stack",
        "csv",
        "accept",
        "strict",
        "json",
        "codex",
        "accept",
        "dry-run",
      ],
      optionalPathQueue: [undefined, undefined],
      confirmQueue: [false, false, true],
      dataStackCodexRecommendations: [
        {
          confidence: 0.91,
          id: "rec_unique_id",
          patches: [{ op: "replace", path: "/duplicates/uniqueBy", value: ["id"] }],
          reasoningSummary: "The id column has unique values in the sampled rows.",
          title: "Use id as the unique key",
        },
      ],
    });

    expect(result.actionCalls).toEqual([]);
    expect(result.codexReportWrites).toEqual([]);
    expect(result.stackPlanWrites[0]?.options).toMatchObject({
      acceptedRecommendationIds: ["rec_unique_id"],
      reportPath: null,
      uniqueBy: ["id"],
    });
    expect(result.promptCalls.map((call) => `${call.kind}:${call.message}`)).toContain(
      "confirm:Keep diagnostic/advisory report?",
    );
    expect(result.removedPaths).toEqual([]);
    expect(stripAnsi(result.stderr)).toContain("Skipped diagnostic/advisory report.");
    expect(result.stderr).toContain("Dry run: wrote stack plan");
  });

  test("can keep the interactive Codex advisory report separately", () => {
    const result = runDataStackInteractiveHarness({
      selectQueue: [
        "data",
        "data:stack",
        "csv",
        "accept",
        "strict",
        "json",
        "codex",
        "skip",
        "write",
      ],
      optionalPathQueue: [undefined],
      confirmQueue: [false, true, true],
      dataStackCodexRecommendations: [
        {
          confidence: 0.7,
          id: "rec_unique_id",
          patches: [{ op: "replace", path: "/duplicates/uniqueBy", value: ["id"] }],
          reasoningSummary: "Potential unique key.",
          title: "Use id as the unique key",
        },
      ],
    });

    expect(result.stackPlanWrites[0]?.options).toMatchObject({
      acceptedRecommendationIds: [],
      reportPath: expect.stringContaining("data-stack-codex-report-20260225T000000Z-testabcd.json"),
      uniqueBy: [],
    });
    expect(result.codexReportWrites).toEqual([
      {
        path: expect.stringContaining("data-stack-codex-report-20260225T000000Z-testabcd.json"),
        options: { recommendationCount: 1 },
      },
    ]);
    expect(result.removedPaths).toEqual([]);
    expect(stripAnsi(result.stderr)).toContain("Codex assist: wrote advisory report");
  });

  test("keeps deterministic setup when interactive Codex review is cancelled", () => {
    const result = runDataStackInteractiveHarness({
      selectQueue: [
        "data",
        "data:stack",
        "csv",
        "accept",
        "strict",
        "json",
        "codex",
        "cancel",
        "write",
      ],
      optionalPathQueue: [undefined],
      confirmQueue: [false, true, true],
      dataStackCodexRecommendations: [
        {
          confidence: 0.7,
          id: "rec_unique_id",
          patches: [{ op: "replace", path: "/duplicates/uniqueBy", value: ["id"] }],
          reasoningSummary: "Potential unique key.",
          title: "Use id as the unique key",
        },
      ],
    });

    expect(result.actionCalls).toEqual([
      {
        name: "data:stack",
        options: expect.not.objectContaining({
          uniqueBy: ["id"],
        }),
      },
    ]);
    expect(result.stackPlanWrites[0]?.options).toMatchObject({
      acceptedRecommendationIds: [],
      uniqueBy: [],
    });
    expect(stripAnsi(result.stderr)).toContain("No Codex recommendations accepted.");
  });

  test("keeps deterministic setup when interactive Codex recommendation application fails", () => {
    const result = runDataStackInteractiveHarness({
      selectQueue: [
        "data",
        "data:stack",
        "csv",
        "accept",
        "strict",
        "json",
        "codex",
        "accept",
        "write",
      ],
      optionalPathQueue: [undefined],
      confirmQueue: [false, true, true],
      dataStackCodexRecommendations: [
        {
          confidence: 0.7,
          id: "rec_unknown_key",
          patches: [{ op: "replace", path: "/duplicates/uniqueBy", value: ["missing"] }],
          reasoningSummary: "Invalid key in test.",
          title: "Use missing as the unique key",
        },
      ],
    });

    expect(result.actionCalls).toHaveLength(1);
    expect(result.stackPlanWrites[0]?.options).toMatchObject({
      acceptedRecommendationIds: [],
      uniqueBy: [],
    });
    expect(stripAnsi(result.stderr)).toContain("Codex recommendation application failed:");
    expect(stripAnsi(result.stderr)).toContain("Keeping current deterministic stack setup.");
  });

  test("keeps interactive data stack setup when Codex recommendations fail", () => {
    const result = runDataStackInteractiveHarness({
      selectQueue: ["data", "data:stack", "csv", "accept", "strict", "json", "codex", "write"],
      optionalPathQueue: [undefined],
      confirmQueue: [false, true],
      dataStackCodexErrorMessage:
        '{"type":"error","error":{"type":"invalid_request_error","code":"invalid_json_schema","message":"Invalid schema for response_format"}}',
      stdoutIsTTY: true,
    });

    expect(result.codexReportWrites).toHaveLength(0);
    expect(result.actionCalls).toHaveLength(1);
    expect(result.stdout).toBe("");
    expect(stripAnsi(result.stderr)).toContain(
      "Codex stack recommendations unavailable: Codex rejected the structured recommendation schema.",
    );
    expect(stripAnsi(result.stderr)).not.toContain("invalid_json_schema");
    expect(stripAnsi(result.stderr)).not.toContain("invalid_request_error");
    expect(stripAnsi(result.stderr)).not.toContain("response_format");
    expect(stripAnsi(result.stderr)).toContain("Keeping current deterministic stack setup.");
  });

  test("keeps interactive data stack setup when Codex recommendations fail with plain text", () => {
    const result = runDataStackInteractiveHarness({
      captureOutputOrder: true,
      codexTimeoutMs: 150_000,
      selectQueue: ["data", "data:stack", "csv", "accept", "strict", "json", "codex", "write"],
      optionalPathQueue: [undefined],
      confirmQueue: [false, true],
      dataStackCodexDelayMs: 420,
      dataStackCodexErrorMessage: "mocked Codex outage",
      stdoutIsTTY: true,
    });

    expect(result.codexReportWrites).toHaveLength(0);
    expect(result.actionCalls).toContainEqual({
      name: "data:stack:codex-suggest",
      options: { timeoutMs: 150_000 },
    });
    expect(result.actionCalls).toHaveLength(2);
    const transcript = result.outputTranscript ?? "";
    const frame = transcript.indexOf("⠋ Waiting for Codex stack recommendations");
    const diagnostic = transcript.indexOf("Codex stack recommendations unavailable.");
    expect(frame).toBeGreaterThanOrEqual(0);
    expect(diagnostic).toBeGreaterThan(frame);
    expect(transcript.slice(frame, diagnostic).endsWith("\r\x1b[2K\r")).toBe(true);
    expect(stripAnsi(result.stderr)).toContain(
      "Codex stack recommendations unavailable. Review failed before recommendations were returned.",
    );
    expect(stripAnsi(result.stderr)).not.toContain("mocked Codex outage");
    expect(stripAnsi(result.stderr)).toContain("Keeping current deterministic stack setup.");
  });

  test("keeps deterministic stack recovery after a structurally classified timeout", () => {
    const result = runDataStackInteractiveHarness({
      codexTimeoutMs: 90_000,
      selectQueue: ["data", "data:stack", "csv", "accept", "strict", "json", "codex", "write"],
      optionalPathQueue: [undefined],
      confirmQueue: [false, true],
      dataStackCodexErrorMessage: "opaque timeout transport detail",
      dataStackCodexErrorName: "TimeoutError",
      stdoutIsTTY: true,
    });

    expect(stripAnsi(result.stderr)).toContain(
      "Codex data-stack recommendation request timed out after the 90s per-attempt limit.",
    );
    expect(stripAnsi(result.stderr)).toContain("cdx-chores interactive --codex-timeout <duration>");
    expect(stripAnsi(result.stderr)).not.toContain("opaque timeout transport detail");
    expect(stripAnsi(result.stderr)).toContain("Keeping current deterministic stack setup.");
    expect(result.actionCalls.some((call) => call.name === "data:stack")).toBe(true);
  });
});
