import type { PluginWorkspaceSnapshot, WorkspaceIndicator } from "@getpaseo/plugin";
import {
  useWorkspace,
  useWorkspaces,
  useProject,
  type PluginSidebarViewProps,
  type ProjectRef,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, TextInput } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import { useDrag, useDragHandle, useDragSlot } from "./drag";
import { DecorIcon, decorationColors, entityDefaultColor, useDecorations } from "./decor";
import { useT } from "./i18n";
import { useLook, type Look } from "./look";
import { LabelChip, labelKey, useLabelCatalog } from "./labels";
import { compactTimeAgo, compareWorkspaceTimes, mostUrgent } from "./model";
import { ProjectIcon } from "./project-icon";
import { isPet, RunningSpinner } from "./running-spinner";
import { contextActions, sidebarNavProps } from "./web";
import type { ProjectGroup } from "../shared/settings";

type Theme = PluginSidebarViewProps["theme"];

/** The built-in Other section is not a ProjectGroup, so its decoration uses a reserved key. */
export const UNGROUPED_DECORATION_KEY = "ungrouped";

export function rowStyles(theme: Theme, look: Look) {
  return {
    row: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      minHeight: look.row,
      paddingRight: 8,
      gap: 6,
    },
    header: {
      flexDirection: "row" as const,
      alignItems: "center" as const,
      minHeight: look.header,
      paddingLeft: 8,
      paddingRight: 8,
      // Space between groups comes from spacers in the list, so the first group stays at the top.
      marginTop: 2,
      gap: 6,
    },
    groupName: {
      flex: 1,
      color: theme.colors.foreground,
      fontSize: look.headingText,
      lineHeight: look.headingLine,
      fontWeight: look.boldGroupNames ? ("600" as const) : ("400" as const),
    },
    mutedHeading: {
      flex: 1,
      color: theme.colors.foregroundMuted,
      fontSize: look.small,
      lineHeight: look.smallLine,
      fontWeight: "600" as const,
    },
    // Project and workspace names follow the app's own sidebar rows.
    projectName: {
      flex: 1,
      color: theme.colors.foregroundMuted,
      fontSize: look.projectText,
      lineHeight: look.headingLine,
      fontWeight: "400" as const,
    },
    workspaceName: { flex: 1, color: theme.colors.foreground, fontSize: look.text, lineHeight: look.line, opacity: 0.76 },
    detail: { color: theme.colors.foregroundMuted, fontSize: look.small, lineHeight: look.smallLine },
    hint: {
      color: theme.colors.foregroundMuted,
      fontSize: look.small,
      lineHeight: look.smallLine,
      fontStyle: "italic" as const,
    },
    input: {
      flex: 1,
      color: theme.colors.foreground,
      fontSize: look.text,
      lineHeight: look.line,
      paddingVertical: 2,
      paddingHorizontal: 6,
      borderRadius: 4,
      borderWidth: 1,
      borderColor: theme.colors.accent,
      backgroundColor: theme.colors.surface1,
    },
    rounded: { borderRadius: 6, marginHorizontal: 4 },
  };
}

export function useRowStyles(theme: Theme) {
  const look = useLook();
  return useMemo(() => rowStyles(theme, look), [theme, look]);
}

function ActionButton({
  icon,
  label,
  color,
  size,
  onPress,
  onHoverIn,
}: {
  icon: string;
  label: string;
  color: string;
  size: number;
  onPress: () => void;
  /** Entering a child counts as leaving the row on web, so the button re-asserts the hover. */
  onHoverIn: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      hitSlop={4}
      onPress={onPress}
      onHoverIn={onHoverIn}
      style={{ padding: 3, borderRadius: 4 }}
    >
      <Icon name={icon} size={size} color={color} />
    </Pressable>
  );
}

/**
 * Row buttons stay mounted and only fade, so a click never lands on the row because the
 * button vanished mid-hover. The detail (count or +/−) keeps its place in the layout; the
 * buttons float over it on hover. `slots` reserves room for the buttons when the detail is short.
 */
function RowActions({
  show,
  detail,
  slots,
  iconSize,
  children,
}: {
  show: boolean;
  detail: ReactNode;
  slots: number;
  iconSize: number;
  children: ReactNode;
}) {
  const button = iconSize + 6;
  return (
    <View
      style={{
        minWidth: slots * button,
        minHeight: button,
        alignItems: "flex-end",
        justifyContent: "center",
      }}
    >
      {detail !== null ? <View style={{ opacity: show ? 0 : 1 }}>{detail}</View> : null}
      <View
        style={{
          position: "absolute",
          right: 0,
          top: 0,
          bottom: 0,
          flexDirection: "row",
          alignItems: "center",
          opacity: show ? 1 : 0,
        }}
      >
        {children}
      </View>
    </View>
  );
}

/**
 * True when the browser's main pointer cannot hover, as on phones and tablets. Called on the
 * global object itself because a detached `matchMedia` throws in browsers.
 */
const CANNOT_HOVER = (() => {
  const target = globalThis as { matchMedia?: (query: string) => { matches: boolean } };
  return typeof target.matchMedia === "function" && target.matchMedia("(hover: none)").matches;
})();

/**
 * Hover state for row actions. Wherever hover cannot happen (narrow layouts, the native apps,
 * touch-only browsers such as a tablet) the actions always show, because they stay pressable
 * while faded and would otherwise be invisible buttons.
 */
function useHover(layout: PluginSidebarViewProps["layout"]) {
  const alwaysShow = layout.compact || layout.platform !== "web" || CANNOT_HOVER;
  const [hovered, setHovered] = useState(false);
  const onHoverIn = useCallback(() => setHovered(true), []);
  const onHoverOut = useCallback(() => setHovered(false), []);
  return { show: alwaysShow || hovered, iconShortcut: !alwaysShow, hovered, onHoverIn, onHoverOut };
}

// On touch layouts the palette is always visible. Leave the leading icon in the row's tap area.
function IconShortcut({ enabled, children, label, ...props }: {
  enabled: boolean;
  children: ReactNode;
  label: string;
  onPress: () => void;
  onHoverIn?: () => void;
  hitSlop?: number;
}) {
  if (!enabled) return <>{children}</>;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} {...props}>
      {children}
    </Pressable>
  );
}

/**
 * A group or project name being edited in its row. The field is uncontrolled so IME composition
 * stays native, and it keeps the name it started from if the name changes meanwhile. Submit and
 * blur both save; Escape cancels.
 */
function NameField({
  initial,
  label,
  theme,
  onSubmit,
  onCancel,
}: {
  initial: string;
  label: string;
  theme: Theme;
  onSubmit: (name: string) => void;
  onCancel: () => void;
}) {
  const styles = useRowStyles(theme);
  const [start] = useState(initial);
  const draft = useRef(initial);
  const submit = () => onSubmit(draft.current);
  return (
    <TextInput
      accessibilityLabel={label}
      autoFocus
      selectTextOnFocus
      autoCapitalize="none"
      autoCorrect={false}
      // Avoid sending intermediate IME text back to the native input.
      defaultValue={start}
      onChangeText={(text) => {
        draft.current = text;
      }}
      onSubmitEditing={submit}
      onBlur={submit}
      onKeyPress={(event) => {
        if (event.nativeEvent.key === "Escape") onCancel();
      }}
      placeholder={label}
      placeholderTextColor={theme.colors.foregroundMuted}
      style={styles.input}
    />
  );
}

export function GroupHeader({
  slotPrefix = "",
  group,
  statusKeys,
  matches,
  count,
  collapsed,
  renaming,
  dragging,
  view,
  onToggle,
  onStartRename,
  onRename,
  onCancelRename,
  onDelete,
}: {
  slotPrefix?: string;
  group: ProjectGroup;
  /** Ref keys of the group's projects and their sub-projects. */
  statusKeys: readonly string[];
  matches?: ReadonlyMap<string, string>;
  count: number;
  collapsed: boolean;
  renaming: boolean;
  dragging: boolean;
  view: PluginSidebarViewProps;
  onToggle: (id: string) => void;
  onStartRename: (id: string) => void;
  onRename: (id: string, name: string) => void;
  onCancelRename: () => void;
  onDelete: (id: string) => void;
}) {
  const look = useLook();
  const styles = useRowStyles(view.theme);
  const controller = useDrag();
  const slotRef = useDragSlot(`${slotPrefix}g:${group.id}`, { kind: "group", groupId: group.id });
  const hover = useHover(view.layout);
  const muted = view.theme.colors.foregroundMuted;
  const t = useT();
  const decorations = useDecorations();
  const decoration = decorations.get("groups", group.id);
  const colors = decorationColors(decoration, view.theme);
  const fallback = entityDefaultColor("groups", look, view.theme);
  const groupNameColor = colors.name ?? fallback;
  const decorate = useCallback(() => {
    if (controller.recentlyDropped()) return;
    decorations.open({ kind: "groups", key: group.id, name: group.name });
  }, [controller, decorations, group.id, group.name]);
  const members = useMemo(() => new Set(statusKeys), [statusKeys]);
  const inside = (item: PluginWorkspaceSnapshot) => !!item.project && members.has(item.project.key) && (!matches || matches.has(item.ref.key)) && isListed(item, look);
  const status = useFoldedStatus(collapsed && look.showFoldedStatus ? inside : null);
  const holdsActive = useHoldsActive(view, collapsed ? inside : null);

  const toggle = useCallback(() => {
    if (controller.recentlyDropped()) return;
    onToggle(group.id);
  }, [controller, onToggle, group.id]);
  const handle = useDragHandle({ kind: "group", id: group.id, label: group.name }, toggle);

  const beginRename = useCallback(() => onStartRename(group.id), [group.id, onStartRename]);

  if (renaming) {
    return (
      <View ref={slotRef} style={styles.header}>
        <Icon name="FolderPen" size={look.icon} color={muted} />
        <NameField
          initial={group.name}
          label={t("group.nameLabel")}
          theme={view.theme}
          onSubmit={(name) => onRename(group.id, name)}
          onCancel={onCancelRename}
        />
      </View>
    );
  }

  return (
    <View ref={slotRef} {...handle.pressCapture} style={dragging ? { opacity: 0.4 } : undefined}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t(collapsed ? "common.expand" : "common.collapse", { name: group.name })}
        accessibilityState={{ expanded: !collapsed }}
          {...sidebarNavProps({ pgNav: "" })}
          accessibilityHint={t("group.dragHint")}
        onPress={toggle}
        onLongPress={handle.onLongPress}
        onPressOut={handle.onPressOut}
        onHoverIn={hover.onHoverIn}
        onHoverOut={hover.onHoverOut}
        style={styles.header}
      >
        {holdsActive ? <ActiveFill theme={view.theme} folded inset={4} /> : null}
        <Icon name={collapsed ? "ChevronRight" : "ChevronDown"} size={look.icon - 1} color={muted} />
        {look.showIcons && (
          <Badged status={status} theme={view.theme} reserve={look.showFoldedStatus}>
            {decoration.icon ? (
              <IconShortcut
                enabled={hover.iconShortcut}
                label={t("group.decorate", { name: group.name })}
                onPress={decorate}
              >
                <DecorIcon
                  icon={decoration.icon}
                  fallback={null}
                  color={colors.icon ?? fallback ?? muted}
                  size={look.icon}
                />
              </IconShortcut>
            ) : null}
          </Badged>
        )}
        <Text
          selectable={false}
          numberOfLines={1}
          style={[styles.groupName, groupNameColor ? { color: groupNameColor } : null]}
        >
          {group.name}
        </Text>
        {!look.showIcons && <StatusBadge status={status} theme={view.theme} backdrop={false} />}
        <RowActions
          show={hover.show}
          slots={3}
          iconSize={look.icon}
          detail={
            <Text selectable={false} style={styles.detail}>
              {count}
            </Text>
          }
        >
          <ActionButton
            icon="Palette"
            label={t("group.decorate", { name: group.name })}
            color={muted}
            size={look.icon}
            onPress={decorate}
            onHoverIn={hover.onHoverIn}
          />
          <ActionButton
            icon="Pencil"
            label={t("group.rename", { name: group.name })}
            color={muted}
            size={look.icon}
            onPress={beginRename}
            onHoverIn={hover.onHoverIn}
          />
          <ActionButton
            icon="Trash2"
            label={t("group.delete", { name: group.name })}
            color={muted}
            size={look.icon}
            onPress={() => onDelete(group.id)}
            onHoverIn={hover.onHoverIn}
          />
        </RowActions>
      </Pressable>
    </View>
  );
}

export function HostDetail({ label, theme, hostId }: { label: string; theme: Theme; hostId?: string }) {
  const decorations = useDecorations();
  const look = useLook();
  const color = (hostId && decorationColors(decorations.get("hosts", hostId), theme).icon)
    ?? entityDefaultColor("hosts", look, theme)!;
  const styles = useRowStyles(theme);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3, minWidth: 0, flexShrink: 1 }}>
      {look.showIcons && <Icon name="Server" size={look.small} color={color} />}
      <Text selectable={false} numberOfLines={1} style={[styles.detail, { flexShrink: 1, color }]}>
        {label}
      </Text>
    </View>
  );
}

export function UngroupedHeader({
  projects,
  count,
  collapsed,
  view,
  onToggle,
  hostId = null,
  hostLabel = null,
  matches,
}: {
  /** Ref keys of the projects in no group and their sub-projects. */
  projects: readonly string[];
  count: number;
  collapsed: boolean;
  view: PluginSidebarViewProps;
  onToggle: () => void;
  /** Set when Ungrouped is split by host: this section holds that host's projects. */
  hostId?: string | null;
  hostLabel?: string | null;
  matches?: ReadonlyMap<string, string>;
}) {
  const look = useLook();
  const slotRef = useDragSlot(hostId ? `ungrouped:${hostId}` : "ungrouped", { kind: "ungrouped", hostId });
  const title = hostLabel ? `${look.otherName} · ${hostLabel}` : look.otherName;
  const members = useMemo(() => new Set(projects), [projects]);
  const inside = (item: PluginWorkspaceSnapshot) => !!item.project && members.has(item.project.key) && (!matches || matches.has(item.ref.key)) && isListed(item, look);
  const status = useFoldedStatus(collapsed && look.showFoldedStatus ? inside : null);
  const holdsActive = useHoldsActive(view, collapsed ? inside : null);
  return (
    <View ref={slotRef}>
      <SectionHeader title={title} decorationKey={UNGROUPED_DECORATION_KEY} fallbackIcon="Folder"
        count={count} collapsed={collapsed} view={view} onToggle={onToggle} status={status} holdsActive={holdsActive} />
    </View>
  );
}

export function SectionHeader({
  title, decorationKey, fallbackIcon, count, collapsed, view, onToggle, status = "done", holdsActive,
}: {
  title: string;
  decorationKey: string;
  fallbackIcon: string;
  count: number;
  collapsed: boolean;
  view: PluginSidebarViewProps;
  onToggle: () => void;
  status?: WorkspaceIndicator;
  holdsActive: boolean;
}) {
  const look = useLook();
  const styles = useRowStyles(view.theme);
  const t = useT();
  const controller = useDrag();
  const hover = useHover(view.layout);
  const decorations = useDecorations();
  const decoration = decorations.get("groups", decorationKey);
  const colors = decorationColors(decoration, view.theme);
  const fallback = entityDefaultColor("groups", look, view.theme);
  const groupNameColor = colors.name ?? fallback;
  const muted = view.theme.colors.foregroundMuted;
  const decorate = useCallback(() => {
    decorations.open({ kind: "groups", key: decorationKey, name: title });
  }, [decorations, decorationKey, title]);
  const toggle = useCallback(() => {
    if (controller.recentlyDropped()) return;
    onToggle();
  }, [controller, onToggle]);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t(collapsed ? "common.expand" : "common.collapse", { name: title })}
      accessibilityState={{ expanded: !collapsed }}
      {...sidebarNavProps({ pgNav: "" })}
      onPress={toggle}
      onHoverIn={hover.onHoverIn}
      onHoverOut={hover.onHoverOut}
      style={styles.header}
    >
      {holdsActive ? <ActiveFill theme={view.theme} folded inset={4} /> : null}
      <Icon name={collapsed ? "ChevronRight" : "ChevronDown"} size={look.icon - 1} color={muted} />
      {look.showIcons && (
        <Badged status={status} theme={view.theme} reserve={look.showFoldedStatus}>
          <IconShortcut
            enabled={hover.iconShortcut}
            label={t("group.decorate", { name: title })}
            onPress={decorate}
          >
            <DecorIcon
              icon={decoration.icon}
              fallback={fallbackIcon}
              color={colors.icon ?? fallback ?? muted}
              size={look.icon}
            />
          </IconShortcut>
        </Badged>
      )}
      <Text selectable={false} numberOfLines={1}
        style={[styles.mutedHeading, groupNameColor ? { color: groupNameColor } : null]}>
        {title}
      </Text>
      {!look.showIcons && <StatusBadge status={status} theme={view.theme} backdrop={false} />}
      <RowActions
        show={hover.show}
        slots={1}
        iconSize={look.icon}
        detail={<Text selectable={false} style={styles.detail}>{count}</Text>}
      >
        <ActionButton
          icon="Palette"
          label={t("group.decorate", { name: title })}
          color={muted}
          size={look.icon}
          onPress={decorate}
          onHoverIn={hover.onHoverIn}
        />
      </RowActions>
    </Pressable>
  );
}

export function EmptyGroupRow({ groupId, view }: { groupId: string; view: PluginSidebarViewProps }) {
  const look = useLook();
  const styles = useRowStyles(view.theme);
  const t = useT();
  const slotRef = useDragSlot(`e:${groupId}`, { kind: "empty", groupId });
  return (
    <View ref={slotRef} style={[styles.row, { paddingLeft: look.emptyIndent }]}>
      <Text selectable={false} style={styles.hint}>
        {t("sidebar.dropHere")}
      </Text>
    </View>
  );
}

/** The configured color for a status, falling back to the theme's semantic colors. */
export function statusColor(indicator: string, look: Look, theme: Theme): string {
  switch (indicator) {
    case "running": return look.runningColor ?? theme.colors.accent;
    case "needs_input": return look.statusColors.needsInput ?? theme.colors.statusWarning;
    case "failed": return look.statusColors.failed ?? theme.colors.statusDanger;
    case "attention": return look.statusColors.attention ?? theme.colors.statusSuccess;
    case "waiting": return look.statusColors.waiting ?? theme.colors.statusWarning;
    case "done": return look.statusColors.done ?? theme.colors.statusSuccess;
    default: return theme.colors.foreground;
  }
}

/** The status dot color; done stays invisible like Paseo. */
export function indicatorColor(indicator: WorkspaceIndicator, look: Look, theme: Theme): string {
  return indicator === "done" ? "transparent" : statusColor(indicator, look, theme);
}

export function StatusDot({ color, running = false, theme, inTree = false }: {
  color: string;
  running?: boolean;
  theme: Theme;
  inTree?: boolean;
}) {
  const { runningIndicator, runningColor } = useLook();
  // Use the existing indent in project rows. Tree rows need the indent for their guides.
  const slot = isPet(runningIndicator)
    ? { width: 22, marginLeft: inTree ? 0 : -11, marginRight: 1 }
    : { width: 12 };
  return (
    <View
      pointerEvents="none"
      style={{ ...slot, height: 12, flexShrink: 0, alignItems: "center", justifyContent: "center" }}
    >
      {running ? (
        <RunningSpinner color={runningColor ?? (isPet(runningIndicator) ? theme.colors.foreground : color)} size={12} kind={runningIndicator} />
      ) : (
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      )}
    </View>
  );
}

/** A workspace that appears under its project row. */
export function isListed(
  item: PluginWorkspaceSnapshot,
  look: Pick<Look, "showPinned" | "showBackground">,
): boolean {
  // Pinned workspaces live in the Pinned section unless the user hid it.
  return (!look.showPinned || !item.pinnedAt) && (look.showBackground || !item.background) && !item.archivingAt;
}

/** Whether a project row has any workspaces or sub-projects listed beneath it. */
export function hasListedRows(listedWorkspaces: number, subProjects: number): boolean {
  return listedWorkspaces > 0 || subProjects > 0;
}

const NOOP = () => {};

/**
 * Most urgent workspace status for a folded row, or "done" when `where` is null.
 * Grouping by indicator returns only the statuses present, not every workspace.
 */
function useFoldedStatus(where: ((item: PluginWorkspaceSnapshot) => boolean) | null): WorkspaceIndicator {
  const groups = useWorkspaces({ where: where ?? (() => false), groupBy: (item) => item.indicator });
  return mostUrgent(groups.map((group) => group.key));
}

/** True when the open workspace matches `where`, so a folded row can show it is inside. */
function useHoldsActive(
  view: PluginSidebarViewProps,
  where: ((item: PluginWorkspaceSnapshot) => boolean) | null,
): boolean {
  const key = view.active.workspace?.key;
  const hits = useWorkspaces({ where: (item) => !!where && item.ref.key === key && where(item) });
  return hits.length > 0;
}

/**
 * Tint only the backdrop. Folded ancestors get half strength. `inset` matches
 * the selected workspace row's side margin on rows that have none of their own.
 */
export function ActiveFill({ theme, folded = false, inset = 0 }: { theme: Theme; folded?: boolean; inset?: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: "absolute",
        top: 0,
        bottom: 0,
        left: inset,
        right: inset,
        borderRadius: 6,
        backgroundColor: theme.colors.accent,
        opacity: folded ? 0.09 : 0.18,
      }}
    />
  );
}

/**
 * Paseo's folded-project badge: alert for input, spinner for running, dot otherwise.
 * `backdrop` cuts it out of the icon it sits on.
 */
export function StatusBadge({
  status,
  theme,
  backdrop,
}: {
  status: WorkspaceIndicator;
  theme: Theme;
  backdrop: boolean;
}) {
  const t = useT();
  const look = useLook();
  if (status === "done") return null;
  const color = statusColor(status, look, theme);
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={t(`status.${status}`)}
      pointerEvents="none"
      style={{
        width: 12,
        height: 12,
        borderRadius: 6,
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: backdrop ? theme.colors.surface0 : undefined,
      }}
    >
      {status === "running" ? (
        <RunningSpinner color={look.runningColor ?? (isPet(look.runningIndicator) ? theme.colors.foreground : color)} size={10} kind={look.runningIndicator} />
      ) : status === "needs_input" ? (
        <Icon name="CircleAlert" size={11} color={color} />
      ) : (
        <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: color }} />
      )}
    </View>
  );
}

/**
 * Puts the status badge on the icon's lower right corner, like Paseo. Without an icon the badge
 * takes the icon's place, in a slot kept while `reserve` is on so the name never shifts.
 */
export function Badged({
  status,
  theme,
  reserve,
  children,
}: {
  status: WorkspaceIndicator;
  theme: Theme;
  reserve: boolean;
  children: ReactNode;
}) {
  if (!children) {
    return reserve ? (
      <View style={{ width: 12, height: 12 }}>
        <StatusBadge status={status} theme={theme} backdrop={false} />
      </View>
    ) : null;
  }
  if (status === "done") return <>{children}</>;
  return (
    <View>
      {children}
      <View pointerEvents="none" style={{ position: "absolute", right: -4, bottom: -4 }}>
        <StatusBadge status={status} theme={theme} backdrop />
      </View>
    </View>
  );
}

export interface WorkspaceTabs {
  count: number;
  expanded: boolean;
  selected: boolean;
  toggle(): void;
}

export function TabDisclosure({ tabs, name, theme }: {
  tabs: WorkspaceTabs;
  name: string;
  theme: Theme;
}) {
  const look = useLook();
  const t = useT();
  const styles = useRowStyles(theme);
  return (
    <Pressable
      {...sidebarNavProps({ pgNav: "" })}
      accessibilityRole="button"
      accessibilityLabel={t(tabs.expanded ? "relation.collapseTabs" : "relation.expandTabs", {
        name, count: tabs.count,
      })}
      accessibilityState={{ expanded: tabs.expanded }}
      aria-expanded={tabs.expanded}
      hitSlop={3}
      onPress={(event) => { event?.stopPropagation(); tabs.toggle(); }}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 3,
        paddingHorizontal: 4, minHeight: look.row - 4, minWidth: 30, borderRadius: 5,
        backgroundColor: pressed ? theme.colors.surface2 : undefined,
      })}
    >
      <Text style={styles.detail}>{tabs.count}</Text>
      <Icon name={tabs.expanded ? "ChevronDown" : "ChevronRight"} size={look.icon} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

export function WorkspaceRow({
  reference,
  indent,
  view,
  onMenu,
  relation,
  tabs,
  showProject = false,
}: {
  reference: WorkspaceRef;
  indent: number;
  view: PluginSidebarViewProps;
  onMenu: (reference: WorkspaceRef) => void;
  tabs?: WorkspaceTabs;
  relation?: {
    key: string;
    highlighted: boolean;
    open(): void;
    onHover(hovered: boolean): void;
    trailing: ReactNode;
  };
  showProject?: boolean;
}) {
  const look = useLook();
  const styles = useRowStyles(view.theme);
  const hover = useHover(view.layout);
  const t = useT();
  const decoration = useDecorations().get("workspaces", reference.key);
  const { icon: iconColor, name: nameColor } = decorationColors(decoration, view.theme);
  const fallback = entityDefaultColor("workspaces", look, view.theme);
  const workspaceNameColor = nameColor ?? fallback;
  const workspace = useWorkspace(reference, (item) => ({
    title: (look.workspaceTitle === "branch" ? item.branch : null) ?? item.title ?? item.name,
    indicator: item.indicator,
    indicatorLabel: item.indicatorLabel,
    additions: item.diffStat?.additions ?? 0,
    deletions: item.diffStat?.deletions ?? 0,
    project: showProject ? item.projectDisplayName : null,
    projectRef: showProject && look.grouping === "status" ? item.project : undefined,
    branch: item.branch,
    labels: item.labels,
    enteredAt: item.statusEnteredAt,
  }));
  const open = useCallback(() => view.navigation.openWorkspace(reference), [view.navigation, reference]);
  if (!workspace) return null;
  const project = showProject && workspace.project ? workspace.project : null;
  const branch = look.showBranch && workspace.branch && workspace.branch !== workspace.title ? workspace.branch : null;
  const labels = look.showLabels ? workspace.labels : [];
  const hasMeta = Boolean(look.hostNames?.has(reference.hostId) || project || branch || labels.length);
  const active = view.active.workspace?.key === reference.key && !(tabs?.expanded && tabs.selected);
  const color = indicatorColor(workspace.indicator, look, view.theme);
  const trailing =
    look.trailing === "diff" && (workspace.additions || workspace.deletions) ? (
      <Text selectable={false} numberOfLines={1} style={styles.detail}>
        <Text style={{ color: view.theme.colors.statusSuccess }}>+{workspace.additions}</Text>{" "}
        <Text style={{ color: view.theme.colors.statusDanger }}>−{workspace.deletions}</Text>
      </Text>
    ) : look.trailing === "timestamp" && workspace.enteredAt ? (
      <TimeAgo iso={workspace.enteredAt} style={styles.detail} />
    ) : null;
  const { flex: _fill, ...titleStyle } = styles.workspaceName;
  return (
    <Pressable
      {...sidebarNavProps({ pgNav: "", ...(relation ? { pgAgent: relation.key } : {}) })}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
      accessibilityLabel={
        workspace.indicatorLabel
          ? t("workspace.openWithStatus", { name: workspace.title, status: workspace.indicatorLabel })
          : t("workspace.open", { name: workspace.title })
      }
      {...contextActions(() => onMenu(reference))}
      onPress={relation?.open ?? open}
      onHoverIn={() => { hover.onHoverIn(); relation?.onHover(true); }}
      onHoverOut={() => { hover.onHoverOut(); relation?.onHover(false); }}
      style={[
        styles.row, styles.rounded, { paddingLeft: indent },
        !active && relation?.highlighted && { backgroundColor: view.theme.colors.surface1 },
      ]}
    >
      {active && <ActiveFill theme={view.theme} />}
      {look.showStatusDots ? <StatusDot theme={view.theme} color={color} running={workspace.indicator === "running"} /> : null}
      {look.showIcons && decoration.icon && (
        <DecorIcon icon={decoration.icon} fallback={null} color={iconColor ?? fallback ?? view.theme.colors.foregroundMuted} size={look.icon} />
      )}
      <View style={{ flex: 1, minWidth: 0, paddingVertical: hasMeta ? 3 : 0 }}>
        <Text
          selectable={false}
          numberOfLines={1}
          style={[
            titleStyle,
            workspaceNameColor ? { color: workspaceNameColor } : null,
            look.grouping === "status" || active || hover.hovered ? { opacity: 1 } : null,
          ]}
        >
          {workspace.title}
        </Text>
        {hasMeta ? (
          <MetaLine hostId={reference.hostId} project={project} projectRef={workspace.projectRef}
            branch={branch} labels={labels} theme={view.theme} />
        ) : null}
      </View>
      {tabs && <TabDisclosure tabs={tabs} name={workspace.title} theme={view.theme} />}
      {relation?.trailing}
      <RowActions show={hover.show} slots={1} iconSize={look.icon} detail={trailing}>
        <ActionButton
          icon="Ellipsis"
          label={t("workspace.actions", { name: workspace.title })}
          color={view.theme.colors.foregroundMuted}
          size={look.icon}
          onPress={() => onMenu(reference)}
          onHoverIn={hover.onHoverIn}
        />
      </RowActions>
    </Pressable>
  );
}

function MetaLabelChips({
  hostId,
  labels,
  theme,
}: {
  hostId: string;
  labels: readonly string[];
  theme: Theme;
}) {
  const look = useLook();
  const catalog = useLabelCatalog(hostId);
  return (
    <>
      {labels.map((label) => (
        <LabelChip
          key={`label:${labelKey(label)}`}
          name={label}
          color={catalog.colors.get(labelKey(label))}
          theme={theme}
          fontSize={look.small}
          lineHeight={look.smallLine}
        />
      ))}
    </>
  );
}

/** The line under a workspace name: optional project (pinned rows), branch, and labels. */
export function MetaLine({
  hostId,
  project = null,
  projectRef,
  branch,
  labels,
  theme,
}: {
  hostId: string;
  project?: string | null;
  projectRef?: ProjectRef;
  branch: string | null;
  labels: readonly string[];
  theme: Theme;
}) {
  const look = useLook();
  const styles = useRowStyles(theme);
  const host = look.hostNames?.get(hostId);
  const decorations = useDecorations();
  const custom = projectRef ? decorations.get("projects", projectRef.key) : null;
  const colors = custom && decorationColors(custom, theme);
  const projectFallback = entityDefaultColor("projects", look, theme);
  const projectNameColor = colors?.name ?? projectFallback;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4, minWidth: 0, overflow: "hidden" }}>
      {host && <HostDetail hostId={hostId} label={host} theme={theme} />}
      {host && (project || branch || labels.length) ? <Text style={styles.detail}>·</Text> : null}
      {project ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1, minWidth: 0 }}>
          {projectRef && custom ? (
            look.showIcons && (custom.icon || look.showProjectIcons) ? (
              <ProjectIcon reference={projectRef} icon={custom.icon} size={look.small}
                color={colors?.icon ?? projectFallback ?? theme.colors.foregroundMuted} />
            ) : null
          ) : look.showIcons && <Icon name="Folder" size={look.small} color={theme.colors.foregroundMuted} />}
          <Text selectable={false} numberOfLines={1}
            style={[styles.detail, { flexShrink: 1 }, projectNameColor ? { color: projectNameColor } : null]}>
            {project}
          </Text>
        </View>
      ) : null}
      {project && (branch || labels.length) ? <Text style={styles.detail}>·</Text> : null}
      {branch ? (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 3, flexShrink: 1, minWidth: 0 }}>
          <Icon name="GitBranch" size={look.small} color={theme.colors.foregroundMuted} />
          <Text selectable={false} numberOfLines={1} style={[styles.detail, { flexShrink: 1 }]}>
            {branch}
          </Text>
        </View>
      ) : null}
      {branch && labels.length ? <Text style={styles.detail}>·</Text> : null}
      {labels.length ? <MetaLabelChips hostId={hostId} labels={labels} theme={theme} /> : null}
    </View>
  );
}

const MINUTE_MS = 60_000;
const STATIC_AGE_MS = 7 * 24 * 60 * 60 * 1000;
const minuteListeners = new Set<() => void>();
let minuteTimer: ReturnType<typeof setInterval> | null = null;
let minuteNow = Date.now();

function subscribeMinuteClock(listener: () => void): () => void {
  minuteListeners.add(listener);
  if (minuteTimer === null) {
    minuteTimer = setInterval(() => {
      minuteNow = Date.now();
      for (const notify of minuteListeners) notify();
    }, MINUTE_MS);
  }
  return () => {
    minuteListeners.delete(listener);
    if (minuteListeners.size === 0 && minuteTimer !== null) {
      clearInterval(minuteTimer);
      minuteTimer = null;
    }
  };
}

function needsMinuteTick(iso: string, now: number): boolean {
  const time = Date.parse(iso);
  return Number.isFinite(time) && now - time < STATIC_AGE_MS;
}

/** A compact age that keeps itself current via a shared minute clock while under 7 days old. */
export function TimeAgo({ iso, style }: { iso: string; style: object }) {
  const [state, setState] = useState(() => ({ iso, now: Date.now() }));
  const now = state.iso === iso ? state.now : Date.now();
  if (state.iso !== iso) setState({ iso, now });
  const live = needsMinuteTick(iso, now);
  useEffect(() => {
    if (!live) return;
    return subscribeMinuteClock(() => setState((prev) => ({ iso: prev.iso, now: minuteNow })));
  }, [live]);
  return (
    <Text selectable={false} numberOfLines={1} style={style}>
      {compactTimeAgo(iso, now)}
    </Text>
  );
}

export function ProjectBlock({
  reference,
  groupId,
  nested,
  subProjects,
  collapsed,
  dragging,
  matches,
  pinnedCount = 0,
  view,
  onToggle,
  onMenu,
  renameFrom = null,
  onRename = NOOP,
  onCancelRename = NOOP,
  renderWorkspace,
  children,
}: {
  reference: ProjectRef;
  groupId: string | null;
  /** Shown under its parent project, one indent step in. */
  nested: boolean;
  /** Ref keys of the projects shown under this one; folding rolls their status up. */
  subProjects: readonly string[];
  collapsed: boolean;
  dragging: boolean;
  /** Number of this project's workspaces currently shown in the Pinned section. */
  matches?: ReadonlyMap<string, string>;
  pinnedCount?: number;
  view: PluginSidebarViewProps;
  onToggle: (key: string) => void;
  onMenu: (reference: ProjectRef) => void;
  /**
   * While renaming from the project's ⋯ menu, the name it showed then; the name becomes a text
   * field starting from it. Null otherwise.
   */
  renameFrom?: string | null;
  /** Called with the typed name. Submit and blur both call it. */
  onRename?: (reference: ProjectRef, typed: string) => void;
  onCancelRename?: () => void;
  renderWorkspace: (workspace: WorkspaceRef, indent: number, rowIndex?: number) => ReactNode;
  /** Host name shown after the project name when several hosts are connected; null hides it. */
  /** Sub-project blocks, hidden while folded. */
  children?: ReactNode;
}) {
  const look = useLook();
  const styles = useRowStyles(view.theme);
  const controller = useDrag();
  const project = useProject(reference, (item) => ({ name: item.displayName }));
  const listed = (item: PluginWorkspaceSnapshot) =>
    item.project?.key === reference.key && (!matches || matches.has(item.ref.key)) && isListed(item, look);
  const workspaces = useWorkspaces({
    where: listed,
    orderBy: look.workspaceSort === "name" ? "name" : compareWorkspaceTimes(look.workspaceSort),
  });
  const expandable = hasListedRows(workspaces.length, subProjects.length);
  const rolledUp = (item: PluginWorkspaceSnapshot) =>
    !!item.project && (item.project.key === reference.key || subProjects.includes(item.project.key)) && (!matches || matches.has(item.ref.key)) && isListed(item, look);
  const status = useFoldedStatus(collapsed && look.showFoldedStatus ? rolledUp : null);
  const holdsActive = useHoldsActive(view, collapsed ? rolledUp : null);
  // A sub-project sits where its parent's workspaces start.
  const shift = nested ? look.workspaceIndent - look.projectIndent : 0;
  const name = project?.name ?? reference.id;
  // The name shrinks to fit next to the host tag instead of filling the row, which would push the
  // tag to the far edge. `flex: 0` would collapse it on web, so drop `flex` altogether.
  const { flex: _fill, ...nameBase } = styles.projectName;
  const nameText = { ...nameBase, flexShrink: 1 };
  const slotRef = useDragSlot(`p:${reference.key}`, {
    kind: "project",
    projectKey: reference.key,
    groupId,
  });
  const hover = useHover(view.layout);
  const muted = view.theme.colors.foregroundMuted;
  const t = useT();
  const decorations = useDecorations();
  const decoration = decorations.get("projects", reference.key);
  const colors = decorationColors(decoration, view.theme);
  const fallback = entityDefaultColor("projects", look, view.theme);
  const projectColorName = colors.name ?? fallback;
  const decorate = useCallback(() => {
    if (controller.recentlyDropped()) return;
    decorations.open({ kind: "projects", key: reference.key, name });
  }, [controller, decorations, reference.key, name]);
  const toggle = useCallback(() => {
    if (!expandable || controller.recentlyDropped()) return;
    onToggle(reference.key);
  }, [controller, expandable, onToggle, reference.key]);
  const handle = useDragHandle({ kind: "project", key: reference.key, label: name }, expandable ? toggle : NOOP);
  const create = useCallback(() => view.navigation.openProject(reference), [view.navigation, reference]);

  if (!project) return null;
  return (
    // A sub-project is no drop slot of its own: its parent's slot spans it, so a drop next to it
    // lands next to the parent.
    <View ref={nested ? undefined : slotRef} style={dragging ? { opacity: 0.4 } : undefined}>
      {renameFrom !== null ? (
        <View style={[styles.row, styles.rounded, { paddingLeft: look.projectIndent + shift }]}>
          <View style={{ width: look.icon - 1 }} />
          <Icon name="FolderPen" size={look.icon} color={muted} />
          <NameField
            initial={renameFrom}
            label={t("project.nameLabel")}
            theme={view.theme}
            onSubmit={(typed) => onRename(reference, typed)}
            onCancel={onCancelRename}
          />
        </View>
      ) : (
        <View {...handle.pressCapture}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={expandable ? t(collapsed ? "common.expand" : "common.collapse", { name }) : name}
            accessibilityState={expandable ? { expanded: !collapsed } : undefined}
            {...sidebarNavProps({ pgNav: "" })}
            {...contextActions(() => onMenu(reference))}
            accessibilityHint={t("project.dragHint")}
            onPress={expandable ? toggle : undefined}
            onLongPress={handle.onLongPress}
            onPressOut={handle.onPressOut}
            onHoverIn={hover.onHoverIn}
            onHoverOut={hover.onHoverOut}
            style={[styles.row, styles.rounded, { paddingLeft: look.projectIndent + shift }]}
          >
            {holdsActive ? <ActiveFill theme={view.theme} folded /> : null}
            {expandable ? (
              <Icon name={collapsed ? "ChevronRight" : "ChevronDown"} size={look.icon - 1} color={muted} />
            ) : pinnedCount > 0 ? (
              <View
                accessible
                accessibilityRole="text"
                accessibilityLabel={t("project.pinnedCount", { count: pinnedCount })}
                style={{ width: look.icon - 1, alignItems: "center", justifyContent: "center" }}
              >
                <Icon name="Pin" size={Math.max(9, look.icon - 3)} color={muted} />
              </View>
            ) : (
              <View style={{ width: look.icon - 1 }} />
            )}
            {look.showIcons && (
              <Badged status={status} theme={view.theme} reserve={look.showFoldedStatus}>
                {decoration.icon || look.showProjectIcons ? (
                  <IconShortcut
                    enabled={hover.iconShortcut}
                    label={t("group.decorate", { name })}
                    hitSlop={4}
                    onPress={decorate}
                    onHoverIn={hover.onHoverIn}
                  >
                    <ProjectIcon
                      reference={reference}
                      icon={decoration.icon}
                      color={colors.icon ?? fallback ?? muted}
                      size={look.icon}
                    />
                  </IconShortcut>
                ) : null}
              </Badged>
            )}
            <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minWidth: 0 }}>
              <Text
                selectable={false}
                numberOfLines={1}
                style={[nameText, projectColorName ? { color: projectColorName } : null]}
              >
                {name}
              </Text>
            </View>
            {!look.showIcons && <StatusBadge status={status} theme={view.theme} backdrop={false} />}
            <RowActions
              show={hover.show}
              slots={3}
              iconSize={look.icon}
              detail={
                collapsed && workspaces.length + subProjects.length ? (
                  <Text selectable={false} style={styles.detail}>
                    {workspaces.length + subProjects.length}
                  </Text>
                ) : null
              }
            >
              <ActionButton
                icon="Palette"
                label={t("group.decorate", { name })}
                color={muted}
                size={look.icon}
                onPress={decorate}
                onHoverIn={hover.onHoverIn}
              />
              <ActionButton
                icon="Plus"
                label={t("project.newWorkspace", { name })}
                color={muted}
                size={look.icon}
                onPress={create}
                onHoverIn={hover.onHoverIn}
              />
              <ActionButton
                icon="Ellipsis"
                label={t("project.actions", { name })}
                color={muted}
                size={look.icon}
                onPress={() => onMenu(reference)}
                onHoverIn={hover.onHoverIn}
              />
            </RowActions>
          </Pressable>
        </View>
      )}
      {collapsed
        ? null
        : workspaces.map((workspace, index) => renderWorkspace(workspace, look.workspaceIndent + shift, index))}
      {collapsed ? null : children}
    </View>
  );
}

const STATUS_ICONS: Record<string, string> = {
  needs_input: "CircleAlert", failed: "CircleX", waiting: "Hourglass",
  running: "LoaderCircle", attention: "Eye", done: "CircleCheck",
};

export function StatusHeading({ status, title, count, theme }: {
  status: string; title: string; count: number; theme: Theme;
}) {
  const look = useLook();
  const styles = useRowStyles(theme);
  const color = statusColor(status, look, theme);
  return (
    <View style={styles.header}>
      {look.showIcons && <Icon name={STATUS_ICONS[status] ?? "Circle"} color={color} size={look.icon} />}
      <Text accessibilityRole="header" selectable={false} numberOfLines={1}
        style={[styles.detail, { color, fontWeight: "600", flexShrink: 1 }]}>
        {title}
      </Text>
      <View style={{ height: 1, flex: 1, backgroundColor: color, opacity: 0.25 }} />
      <Text selectable={false} style={[styles.detail, { color, fontWeight: "600" }]}>{count}</Text>
    </View>
  );
}

export function SectionHeading({ title, view }: { title: string; view: PluginSidebarViewProps }) {
  const styles = useRowStyles(view.theme);
  return (
    <View style={styles.header}>
      <Text accessibilityRole="header" selectable={false} style={styles.mutedHeading}>
        {title}
      </Text>
    </View>
  );
}

export function TextButton({
  icon,
  label,
  view,
  onPress,
}: {
  icon: string;
  label: string;
  view: PluginSidebarViewProps;
  onPress: () => void;
}) {
  const look = useLook();
  const styles = useRowStyles(view.theme);
  const muted = view.theme.colors.foregroundMuted;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.row, styles.rounded, { paddingLeft: 8, paddingRight: 8, minWidth: 0 }]}
    >
      <Icon name={icon} size={look.icon} color={muted} />
      <Text selectable={false} numberOfLines={1} style={[styles.detail, { flexShrink: 1 }]}>
        {label}
      </Text>
    </Pressable>
  );
}
