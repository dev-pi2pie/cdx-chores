import { printLine } from "../actions/shared";
import { getCliColors } from "../colors";
import { styleCliDiagnosticLabel } from "../diagnostic-color";
import { createDuckDbExtensionInstallCommand } from "../duckdb/extensions";
import type { CliRuntime } from "../types";
import type { DoctorReport } from "./report";
import { renderConfigurationHealth } from "./configuration/render";
import type { DoctorWorkflowId, DoctorWorkflowProjection } from "./workflow";

function markdownPdfCapabilityStatus(
  requirements: DoctorReport["markdownPdf"],
): "available" | "limited" | "unavailable" | "unsupported" | "unverified" {
  if (requirements.ready) return "available";
  if (requirements.readyWithRemoteAssets) return "limited";
  if (
    requirements.requirements.pandoc.status === "missing" ||
    requirements.requirements.weasyprint.status === "missing"
  ) {
    return "unavailable";
  }
  return requirements.requirements.pandoc.status === "unsupported" ? "unsupported" : "unverified";
}

function markdownPdfCapabilityDetail(
  requirements: DoctorReport["markdownPdf"],
): string | undefined {
  if (!requirements.ready && requirements.readyWithRemoteAssets) {
    const { minimumVersion, status } = requirements.requirements.restrictedAssets;
    const renderer = `WeasyPrint ${minimumVersion}+`;
    const defaultDetail =
      status === "unverified"
        ? `verify ${renderer} protocol support for Interactive and default direct rendering`
        : `PDF rendering in Interactive or default direct mode requires ${renderer}`;
    return `${defaultDetail}. To render directly with remote assets, use md to-pdf --allow-remote-assets`;
  }

  const details: string[] = [];
  const pandoc = requirements.requirements.pandoc;
  if (pandoc.status === "missing") {
    details.push("Pandoc is missing");
  } else if (pandoc.status === "unsupported") {
    details.push(
      `Pandoc ${pandoc.version ?? "unknown"} is below the required ${pandoc.minimumVersion}`,
    );
  } else if (pandoc.status === "unverified") {
    details.push(`Pandoc ${pandoc.minimumVersion} or newer could not be verified`);
  }
  if (requirements.requirements.weasyprint.status === "missing") {
    details.push("WeasyPrint is missing");
  }
  return details.length > 0 ? details.join("; ") : undefined;
}

function renderDoctorState(runtime: CliRuntime, state: string): string {
  switch (state) {
    case "unavailable":
    case "missing":
    case "failed":
    case "required":
      return styleCliDiagnosticLabel(runtime, runtime.stdout, "error", state);
    case "limited":
    case "unknown":
    case "unverified":
    case "unsupported":
    case "recommended":
      return styleCliDiagnosticLabel(runtime, runtime.stdout, "warning", state);
    default:
      return state;
  }
}

function workflowLabels(
  projection: DoctorWorkflowProjection,
  ids: readonly DoctorWorkflowId[],
): string {
  const labels = new Map(projection.workflows.map((workflow) => [workflow.id, workflow.label]));
  return ids.map((id) => labels.get(id) ?? id).join(", ");
}

function formatCount(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}

function renderBenchmarkPrerequisites(
  runtime: CliRuntime,
  check: DoctorReport["codexBenchmark"],
): void {
  const pc = getCliColors(runtime, runtime.stdout);
  const status = renderDoctorState(runtime, check.status);
  const version = check.version ? ` (Codex ${check.version})` : "";
  printLine(
    runtime.stdout,
    `${pc.bold("Codex benchmark local prerequisites")}: ${status}${version}`,
  );
  if (check.status !== "met") printLine(runtime.stdout, `  ${check.detail}`);
}

export function renderCompactDoctorReport(
  runtime: CliRuntime,
  projection: DoctorWorkflowProjection,
  report: DoctorReport,
): void {
  const pc = getCliColors(runtime, runtime.stdout);
  const configurationCount = report.configuration?.issueCount ?? 0;
  const workflows = new Map(projection.workflows.map((workflow) => [workflow.id, workflow]));
  const state = (id: DoctorWorkflowId) => {
    return renderDoctorState(runtime, workflows.get(id)?.state ?? "unknown");
  };

  printLine(runtime.stdout, pc.bold("cdx-chores doctor"));
  printLine(runtime.stdout);
  printLine(
    runtime.stdout,
    `${formatCount(projection.issueCount + configurationCount, "issue")} · ${formatCount(projection.actionCount + configurationCount, "action")}`,
  );
  printLine(runtime.stdout);
  printLine(runtime.stdout, pc.bold("Workflows:"));
  printLine(runtime.stdout, pc.bold("Markdown"));
  printLine(runtime.stdout, `  ${pc.bold("DOCX")}: ${state("markdown.docx")}`);
  printLine(runtime.stdout, `  ${pc.bold("PDF")}: ${state("markdown.pdf")}`);
  printLine(runtime.stdout, `${pc.bold("Video")}: ${state("video")}`);
  printLine(runtime.stdout, `${pc.bold("Data query")}: ${state("data.query")}`);
  printLine(
    runtime.stdout,
    `${pc.bold("Codex-assisted data query")}: ${state("data.query.codex")}`,
  );
  printLine(runtime.stdout, pc.bold("Fonts"));
  printLine(runtime.stdout, `  ${pc.bold("Discovery")}: ${state("font.discovery")}`);
  printLine(runtime.stdout, `  ${pc.bold("Coverage")}: ${state("font.coverage")}`);
  printLine(runtime.stdout);
  renderBenchmarkPrerequisites(runtime, report.codexBenchmark);
  if (report.configuration) {
    printLine(runtime.stdout);
    renderConfigurationHealth(runtime, report.configuration, "summary");
  }

  if (projection.conditions.length > 0) {
    printLine(runtime.stdout);
    printLine(runtime.stdout, pc.bold("Issues:"));
    for (const condition of projection.conditions) {
      printLine(
        runtime.stdout,
        `- ${condition.message} (${workflowLabels(projection, condition.affectedWorkflowIds)})`,
      );
    }
  }

  if (projection.actions.length > 0) {
    printLine(runtime.stdout);
    printLine(runtime.stdout, pc.bold("Actions:"));
    for (const action of projection.actions) {
      const actionClass = renderDoctorState(runtime, action.class);
      printLine(runtime.stdout, `- ${action.message} [${actionClass}]`);
      printLine(
        runtime.stdout,
        `  ${pc.bold("Affects:")} ${workflowLabels(projection, action.affectedWorkflowIds)}`,
      );
      if (action.command) {
        printLine(runtime.stdout, `  ${pc.bold("Command:")} ${action.command}`);
      }
    }
  }

  printLine(runtime.stdout);
  printLine(
    runtime.stdout,
    "Run `cdx-chores doctor --details` for versions and capability evidence.",
  );
}

export function renderDetailedDoctorReport(runtime: CliRuntime, report: DoctorReport): void {
  const pc = getCliColors(runtime, runtime.stdout);
  const {
    capabilities,
    font,
    markdownPdf,
    query: queryExtensions,
    queryCodex,
    tools: { ffmpeg, ffprobe, pandoc, weasyprint },
  } = report;
  const { formats: queryFormats } = queryExtensions;
  const fontconfigDiscovery = font.discovery.fontconfig;
  const fontconfigCoverage = font.coverage.fontconfig;
  const rendererCapabilities = markdownPdf.rendererCapabilities;

  printLine(runtime.stdout, pc.bold("cdx-chores doctor"));
  printLine(runtime.stdout, `${pc.bold("Platform:")} ${report.platform}`);
  printLine(runtime.stdout, `${pc.bold("Node.js:")} ${report.nodeVersion}`);
  if (report.configuration) {
    printLine(runtime.stdout);
    renderConfigurationHealth(runtime, report.configuration, "details");
  }
  printLine(runtime.stdout);
  for (const item of [pandoc, ffmpeg, ffprobe, weasyprint]) {
    const statusText = item.available
      ? `available (${item.version ?? "unknown version"})`
      : renderDoctorState(runtime, "missing");
    printLine(runtime.stdout, `- ${pc.bold(item.name)}: ${statusText}`);
    if (!item.available) {
      printLine(runtime.stdout, `  ${pc.bold("Install suggestion:")} ${item.installHint}`);
    }
  }

  printLine(runtime.stdout);
  renderBenchmarkPrerequisites(runtime, report.codexBenchmark);
  printLine(runtime.stdout);
  printLine(runtime.stdout, pc.bold("Capabilities:"));
  for (const [capability, available] of Object.entries(capabilities)) {
    if (capability === "md.to-pdf") {
      const status = markdownPdfCapabilityStatus(markdownPdf);
      const detail = markdownPdfCapabilityDetail(markdownPdf);
      const statusText = renderDoctorState(runtime, status);
      printLine(
        runtime.stdout,
        `- ${pc.bold(capability)}: ${statusText}${detail ? ` (${detail})` : ""}`,
      );
      continue;
    }
    printLine(
      runtime.stdout,
      `- ${pc.bold(capability)}: ${renderDoctorState(runtime, available ? "available" : "unavailable")}`,
    );
  }

  printLine(runtime.stdout);
  printLine(runtime.stdout, pc.bold("Markdown PDF renderer capabilities:"));
  const rendererVersion = rendererCapabilities.renderer.version ?? "unknown version";
  const rendererAvailability = rendererCapabilities.renderer.available
    ? `installed (${rendererVersion})`
    : renderDoctorState(runtime, "missing");
  printLine(runtime.stdout, `- ${pc.bold("weasyprint")}: ${rendererAvailability}`);
  for (const capability of rendererCapabilities.capabilities) {
    const status = renderDoctorState(runtime, capability.status);
    const diagnostic = capability.diagnosticConditionId
      ? `, diagnostic=${capability.diagnosticConditionId}`
      : "";
    printLine(
      runtime.stdout,
      `- ${pc.bold(capability.id)}: ${status}, minimum=${capability.minimumVersion}${diagnostic}`,
    );
  }

  printLine(runtime.stdout);
  printLine(runtime.stdout, pc.bold("Video frames advertised encoder support:"));
  const encoders = report.videoFrames.encoders;
  const encoderLabels = [
    ["PNG (png)", encoders.png],
    ["JPG (mjpeg)", encoders.jpg],
    ["Still WebP (libwebp)", encoders.webp],
    ["libwebp encoder", encoders.webpEncoder],
    ["WebP BGRA input", encoders.webpBgra],
    ["WebP full (lossless)", encoders.webpLossless],
  ] as const;
  for (const [label, status] of encoderLabels) {
    const statusText = renderDoctorState(runtime, status);
    printLine(runtime.stdout, `- ${pc.bold(label)}: ${statusText}`);
  }
  printLine(runtime.stdout, "Advertised support does not verify source support or image fidelity.");

  printLine(runtime.stdout);
  printLine(runtime.stdout, pc.bold("Font support:"));
  const fontDiscoveryStatus = fontconfigDiscovery.available
    ? `available (${fontconfigDiscovery.version ?? "unknown version"})`
    : renderDoctorState(runtime, "unavailable");
  const fontCoverageStatus = fontconfigCoverage.available
    ? `available (${fontconfigCoverage.version ?? "unknown version"})`
    : renderDoctorState(runtime, "unavailable");
  printLine(runtime.stdout, `- ${pc.bold("fontconfig discovery")}: ${fontDiscoveryStatus}`);
  printLine(runtime.stdout, `- ${pc.bold("fontconfig coverage")}: ${fontCoverageStatus}`);

  printLine(runtime.stdout);
  printLine(runtime.stdout, pc.bold("Data query formats:"));
  if (!queryExtensions.available) {
    printLine(
      runtime.stdout,
      `- ${pc.bold("duckdb")}: ${renderDoctorState(runtime, "unavailable")} ${queryExtensions.detail ? `(${queryExtensions.detail})` : ""}`.trim(),
    );
  } else {
    if (queryExtensions.runtimeVersion) {
      printLine(runtime.stdout, `${pc.bold("DuckDB runtime:")} ${queryExtensions.runtimeVersion}`);
    }
    for (const [format, formatState] of Object.entries(queryFormats)) {
      if (formatState.kind === "core") {
        printLine(
          runtime.stdout,
          `- ${pc.bold(format)}: built-in DuckDB support=${formatState.detectedSupport ? "yes" : "no"}`,
        );
        continue;
      }
      const installability =
        formatState.installability === null
          ? renderDoctorState(runtime, "unknown")
          : formatState.installability
            ? "yes"
            : "no";
      printLine(
        runtime.stdout,
        `- ${pc.bold(format)}: detected support=${formatState.detectedSupport ? "yes" : "no"}, loadability=${formatState.loadability ? "yes" : "no"}, installability=${installability}`,
      );
      if (formatState.detail) {
        printLine(runtime.stdout, `  ${formatState.detail}`);
      }
      if (
        !formatState.loadability &&
        formatState.installability === true &&
        (format === "sqlite" || format === "excel")
      ) {
        printLine(
          runtime.stdout,
          `  ${pc.bold("Try:")} ${createDuckDbExtensionInstallCommand(format)}`,
        );
      }
    }
  }

  printLine(runtime.stdout);
  printLine(runtime.stdout, pc.bold("Data query Codex:"));
  printLine(
    runtime.stdout,
    `- ${pc.bold("codex")}: configured support=${queryCodex.configuredSupport ? "yes" : "no"}, auth/session=${queryCodex.authSessionAvailable ? "yes" : "no"}, ready-to-draft=${queryCodex.readyToDraft ? "yes" : "no"}`,
  );
  if (queryCodex.detail) {
    printLine(runtime.stdout, `  ${queryCodex.detail}`);
  }
}
