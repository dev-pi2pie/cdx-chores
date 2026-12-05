import { selectInteractiveMenuChoice } from "./menu-prompt";
import type { MenuPresentation } from "./menu-prompt";

export type InteractiveActionKey =
  | "doctor"
  | "data:preview"
  | "data:convert"
  | "data:extract"
  | "data:stack"
  | "data:query"
  | "data:parquet-preview"
  | "data:json-to-csv"
  | "data:json-to-tsv"
  | "data:csv-to-json"
  | "data:csv-to-tsv"
  | "data:tsv-to-csv"
  | "data:tsv-to-json"
  | "md:to-pdf"
  | "md:pdf-recipes"
  | "md:to-docx"
  | "md:frontmatter-to-json"
  | "rename:file"
  | "rename:batch"
  | "rename:cleanup"
  | "rename:apply"
  | "video:convert"
  | "video:resize"
  | "video:gif"
  | "video:frames";

export type DataInteractiveActionKey = Extract<InteractiveActionKey, `data:${string}`>;
export type MarkdownInteractiveActionKey = Extract<InteractiveActionKey, `md:${string}`>;
export type RenameInteractiveActionKey = Extract<InteractiveActionKey, `rename:${string}`>;
export type VideoInteractiveActionKey = Extract<InteractiveActionKey, `video:${string}`>;

type InteractiveRootChoice = "doctor" | "data" | "md" | "rename" | "video" | "cancel";
type InteractiveSubmenuGroup = Exclude<InteractiveRootChoice, "doctor" | "cancel">;
type InteractiveSubmenuChoice = InteractiveActionKey | "back" | "cancel";

type InteractiveMenuChoice<T extends string> = {
  name: string;
  value: T;
  description?: string;
};

type InteractiveSubmenuConfig = {
  message: string;
  choices: Array<InteractiveMenuChoice<InteractiveActionKey>>;
};

interface SelectInteractiveActionOptions {
  initialGroup?: InteractiveSubmenuGroup;
  stdin?: NodeJS.ReadStream;
  stdout?: NodeJS.WritableStream;
  presentation?: MenuPresentation;
  selectMenuChoiceImpl?: typeof selectInteractiveMenuChoice;
}

const INTERACTIVE_ROOT_CHOICES: Array<InteractiveMenuChoice<InteractiveRootChoice>> = [
  { name: "doctor", value: "doctor", description: "Check dependencies and capabilities" },
  { name: "data", value: "data", description: "Preview and convert tabular data" },
  { name: "md", value: "md", description: "Markdown utilities" },
  { name: "rename", value: "rename", description: "File/batch rename workflows" },
  { name: "video", value: "video", description: "Video conversion tools" },
  { name: "cancel", value: "cancel" },
];

const INTERACTIVE_SUBMENUS: Record<InteractiveSubmenuGroup, InteractiveSubmenuConfig> = {
  data: {
    message: "Choose a data command",
    choices: [
      { name: "preview", value: "data:preview" },
      { name: "extract", value: "data:extract" },
      { name: "stack", value: "data:stack" },
      { name: "query", value: "data:query" },
      { name: "parquet preview", value: "data:parquet-preview" },
      { name: "convert", value: "data:convert" },
    ],
  },
  md: {
    message: "Choose a markdown command",
    choices: [
      { name: "to-pdf", value: "md:to-pdf", description: "Create a PDF" },
      {
        name: "pdf-recipes",
        value: "md:pdf-recipes",
        description: "Prepare reusable PDF recipes",
      },
      { name: "to-docx", value: "md:to-docx" },
      { name: "frontmatter-to-json", value: "md:frontmatter-to-json" },
    ],
  },
  rename: {
    message: "Choose a rename command",
    choices: [
      { name: "file", value: "rename:file" },
      { name: "batch", value: "rename:batch" },
      { name: "cleanup", value: "rename:cleanup" },
      { name: "apply", value: "rename:apply" },
    ],
  },
  video: {
    message: "Choose a video command",
    choices: [
      { name: "convert", value: "video:convert" },
      { name: "resize", value: "video:resize" },
      { name: "gif", value: "video:gif" },
      { name: "frames", value: "video:frames", description: "Export still images from video" },
    ],
  },
};

export async function selectInteractiveAction(
  options: SelectInteractiveActionOptions = {},
): Promise<InteractiveActionKey | "cancel"> {
  const stdin = options.stdin ?? process.stdin;
  const stdout = options.stdout ?? process.stdout;
  const selectMenuChoice = options.selectMenuChoiceImpl ?? selectInteractiveMenuChoice;
  let initialGroup = options.initialGroup;
  let firstPrompt = true;

  while (true) {
    const rootChoice =
      initialGroup ??
      (await selectMenuChoice<InteractiveRootChoice>({
        message: "Choose a command",
        choices: INTERACTIVE_ROOT_CHOICES,
        exitValue: "cancel",
        input: stdin,
        output: stdout,
        presentation: options.presentation,
        preserveQueuedInput: firstPrompt,
      }));
    initialGroup = undefined;
    firstPrompt = false;

    if (rootChoice === "cancel") {
      return "cancel";
    }

    if (rootChoice === "doctor") {
      return "doctor";
    }

    const submenu = INTERACTIVE_SUBMENUS[rootChoice];
    const submenuChoice = await selectMenuChoice<InteractiveSubmenuChoice>({
      message: submenu.message,
      choices: [
        ...submenu.choices,
        { name: "Back", value: "back", description: "Return to the main command menu" },
        { name: "Cancel", value: "cancel", description: "Exit interactive mode" },
      ],
      exitValue: "cancel",
      input: stdin,
      output: stdout,
      presentation: options.presentation,
    });

    if (submenuChoice === "back") {
      continue;
    }

    if (submenuChoice === "cancel") {
      return "cancel";
    }

    return submenuChoice;
  }
}
