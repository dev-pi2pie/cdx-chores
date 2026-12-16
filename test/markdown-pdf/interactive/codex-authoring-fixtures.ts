export const RECIPES_ENTRY = ["md", "md:pdf-recipes"];
export const TO_PDF_ENTRY = ["md", "md:to-pdf"];

export const PROJECT_HEADER_REVISION_CHOICES = [
  "none",
  "edit",
  "repeating",
  "continue",
  "continue",
  "change-setup",
  "page-information",
  "repeating",
  "continue",
  "continue",
  "cancel",
] as const;

export type CodexArtifact = "profile" | "template-bundle" | "project-bundle";

export function recipesCodexSelections(artifact: CodexArtifact): string[] {
  return [
    ...RECIPES_ENTRY,
    artifact,
    ...(artifact === "project-bundle" ? [] : ["codex-assistant"]),
    "none",
    ...(artifact === "template-bundle" ? [] : ["skip"]),
  ];
}
