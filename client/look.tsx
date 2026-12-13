import { createContext, useContext } from "react";
import {
  appearanceDocument,
  sidebarMode,
  type AppearanceValues,
  type RowTrailing,
  type RunningIndicator,
  type WorkspaceSort,
  type WorkspaceTitle,
} from "../shared/settings";

/** Concrete sizes derived from the appearance settings. Every row reads these. */
export interface Look {
  text: number;
  projectText: number;
  headingText: number;
  headingLine: number;
  line: number;
  small: number;
  smallLine: number;
  icon: number;
  row: number;
  header: number;
  groupGap: number;
  projectIndent: number;
  workspaceIndent: number;
  emptyIndent: number;
  boldGroupNames: boolean;
  showIcons: boolean;
  showProjectIcons: boolean;
  showSearch: boolean;
  byHost: boolean;
  otherName: string;
  showHostTags: boolean;
  hostNames?: ReadonlyMap<string, string>;
  showProjectName?: boolean;
  grouping: AppearanceValues["grouping"];
  showStatusDots: boolean;
  runningIndicator: RunningIndicator;
  runningColor: string | null;
  entityColors: AppearanceValues["entityColors"];
  statusColors: AppearanceValues["statusColors"];
  showFoldedStatus: boolean;
  trailing: RowTrailing;
  showBranch: boolean;
  showLabels: boolean;
  showPinned: boolean;
  showRelations: boolean;
  relationWidth: AppearanceValues["relationWidth"];
  relationColor: string | null;
  workspaceSort: WorkspaceSort;
  workspaceTitle: WorkspaceTitle;
  showBackground: boolean;
}

const ROW = { compact: 24, comfortable: 28, spacious: 34 } as const;
/** Space between groups. "small" matches the spacing before this setting existed. */
export const GROUP_GAP = { none: 0, small: 6, medium: 14, large: 24, xlarge: 36 } as const;
const INDENT = {
  narrow: { project: 10, workspace: 26 },
  normal: { project: 16, workspace: 36 },
  wide: { project: 22, workspace: 46 },
} as const;

export const DEFAULT_APPEARANCE: AppearanceValues = appearanceDocument.schema.parse({});

export function lookFrom(values: AppearanceValues): Look {
  // Paseo 0.21.2 uses the base size for workspace titles, 13 for projects and sm for sections.
  const byHost = sidebarMode(values) === "host";
  const native = values.textSize === "native";
  const text = typeof values.textSize === "number" ? values.textSize : 14;
  const small = native ? 12 : Math.max(9, text - 1);
  const line = native ? 20 : Math.round(text * 1.34);
  // Rows grow with large text so two-line Korean glyphs never clip.
  const row = Math.max(ROW[values.density], line + 8);
  const indent = INDENT[values.indent];
  return {
    text,
    projectText: native ? 13 : text,
    headingText: native ? 12 : text,
    headingLine: native ? 16 : line,
    line,
    small,
    smallLine: native ? 16 : Math.round(small * 1.4),
    icon: text + 1,
    row,
    header: row + 2,
    groupGap: GROUP_GAP[values.groupSpacing],
    projectIndent: indent.project,
    workspaceIndent: indent.workspace,
    emptyIndent: indent.project + 12,
    boldGroupNames: values.boldGroupNames,
    showIcons: values.showIcons,
    showProjectIcons: values.showIcons && values.showProjectIcons,
    showSearch: values.showSearch,
    byHost,
    otherName: values.otherName.trim() || "Other",
    showHostTags: values.showHostTags,
    showProjectName: values.showProjectName,
    grouping: sidebarMode(values) === "relation" ? "project" : values.grouping,
    showStatusDots: values.showStatusDots,
    runningIndicator: values.runningIndicator,
    runningColor: values.runningColor,
    entityColors: values.entityColors,
    statusColors: values.statusColors,
    showFoldedStatus: values.showFoldedStatus,
    trailing: values.rowTrailing ?? (values.showDiffStats ? "diff" : "none"),
    showBranch: values.showBranch,
    showLabels: values.showLabels,
    showPinned: values.showPinned && !byHost,
    showRelations: values.showRelations,
    relationWidth: values.relationWidth,
    relationColor: values.relationColor,
    workspaceSort: values.workspaceSort,
    workspaceTitle: values.workspaceTitle,
    showBackground: values.showBackground,
  };
}

export const LookContext = createContext<Look>(lookFrom(DEFAULT_APPEARANCE));
export const useLook = () => useContext(LookContext);

/** Actions the sidebar needs from the client context, which the view props do not carry. */
export interface ViewActions {
  openAppearanceSettings(): void;
  selectDefault?: () => Promise<void>;
  openSubagent?(workspaceId: string, parentAgentId: string, subagentId: string): void;
}
export const ViewActionsContext = createContext<ViewActions>({ openAppearanceSettings: () => {} });
export const useViewActions = () => useContext(ViewActionsContext);
