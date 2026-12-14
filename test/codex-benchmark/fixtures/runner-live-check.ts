import { runLiveCheck } from "../../../scripts/spikes/codex-benchmark-live-check.ts";

import { requireSyntheticServer } from "./synthetic-launch";

const executable = requireSyntheticServer(
  process.cwd(),
  process.env.CODEX_HOME,
  process.env.CDX_CHORES_CODEX_PATH,
);

await runLiveCheck(process.argv.slice(2), {
  appServer: { executable, args: ["app-server", "--listen", "stdio://"] },
});
