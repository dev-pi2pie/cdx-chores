import { configurationReport } from "../doctor/configuration/report";
import { renderConfigurationReport } from "../doctor/configuration/render";
import { serializeCliJson } from "../json";
import type { CliRuntime } from "../types";
import { printLine } from "./shared";

// Both views inspect the original startup snapshot. Only the standalone command sets an exit status.
export function showDoctorConfiguration(runtime: CliRuntime, json = false) {
  if (!runtime.configuration) throw Error("Configuration snapshot is unavailable.");
  const configuration = configurationReport(runtime.configuration, json ? "json" : "text");
  if (json) printLine(runtime.stdout, serializeCliJson({ configuration }));
  else renderConfigurationReport(runtime, configuration);
  return configuration.status === "healthy" ? 0 : 2;
}
