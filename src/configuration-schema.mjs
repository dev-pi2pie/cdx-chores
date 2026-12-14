// Data only. Both the CLI and the standalone Node schema generator import this file.
export const CLI_COLOR_THEMES = /** @type {const} */ (["auto", "light", "dark"]);
export const CODEX_SPEEDS = /** @type {const} */ (["standard", "fast", "ultrafast"]);
export const SESSION_RETENTION_MODES = /** @type {const} */ (["keep", "archive", "delete"]);
export const CODEX_REASONING_EFFORTS = /** @type {const} */ ([
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
  "persistent",
]);

const common = /** @type {const} */ ({
  "codex-provider": "provider",
  "codex-reasoning-effort": "effort",
  "session-retention": "retention",
});
const helper = /** @type {const} */ ({
  ...common,
  "codex-model": "model",
  "codex-speed": "speed",
  "codex-timeout": "timeout",
});

export const sections = /** @type {const} */ ({
  cli: { "color-theme": "theme", ...helper },
  interactive: helper,
  "codex-bench": {
    ...common,
    "codex-model": "models",
    "codex-speed": "speeds",
    case: "cases",
    runs: "integer",
    compact: "boolean",
    "show-token-usage": "boolean",
  },
});

export const comparisonKeys = /** @type {const} */ (["codex-model", "codex-speed", "case"]);
