import {
  useAgents,
  useHosts,
  useProjects,
  useRpc,
  useSettings,
  useWorkspaces,
  type AgentRef,
  type PluginSidebarViewProps,
  type ProjectRef,
  type WorkspaceRef,
} from "@getpaseo/plugin/client";
import { Icon, ScrollView, TextInput, useToast } from "@getpaseo/plugin/client/ui";
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Animated, Platform, Pressable, Text, View, type ScrollView as NativeScrollView } from "react-native";
import { projectIdsRpc, removeProjectRpc, renameProjectRpc } from "../shared/rpc";
import {
  appearanceDocument,
  type AppearanceValues, type SidebarMode, modeSettings, sidebarMode,
  decorationsDocument,
  groupsDocument,
  layoutDocument,
  type Decoration,
  type DecorationKind,
  type DecorationsValues,
  type ProjectGroup,
} from "../shared/settings";
import {
  DecorateDialog,
  entityDefaultColor,
  HostColorButton,
  DecorationsContext,
  DecorIcon,
  decorationColors,
  EMPTY_DECORATION,
  isEmptyDecoration,
  useDecorations,
  type DecorateTarget,
  type Decorations,
} from "./decor";
import { DeleteGroupDialog, ProjectMenuDialog, RemoveProjectDialog, WorkspaceMenuDialog } from "./dialogs";
import { DragProvider, useDragController } from "./drag";
import type { Hit } from "./hit";
import { useT } from "./i18n";
import { DisplayMenuButton, ViewMenu } from "./display-menu";
import { DEFAULT_APPEARANCE, LookContext, lookFrom, useLook, useViewActions } from "./look";
import { useProviderSubagents } from "./provider-subagents";
import { ProjectIcon } from "./project-icon";
import {
  compareWorkspaceTimes,
  addGroup,
  canNest,
  dropProjects,
  foldAllKeys,
  groupOfProject,
  moveGroup,
  nestProject,
  nextGroupName,
  placeProject,
  parseProjectKey,
  projectSettingsPath,
  removeGroup,
  renameGroup,
  sectionOf,
  sidebarLayout,
  type DragSubject,
  type DropTarget,
  type Parents,
  type Placement,
} from "./model";
import {
  ActiveFill,
  EmptyGroupRow,
  GroupHeader,
  ProjectBlock,
  SectionHeader,
  WorkspaceRow,
  StatusHeading,
  TextButton,
  UngroupedHeader,
  hasListedRows,
  isListed,
  useRowStyles,
} from "./rows";
import { useOptimisticSettings, type SettingsTransform } from "./save";
import { agentRelationships, relationshipFamilies } from "./relationship-model";
import { useRelationshipRail } from "./relationship-rail";
import {
  LiveRelationshipRail,
  RelationshipWorkspace,
  RelationshipsList,
  createRelationshipHoverStore,
  type RelationshipActions,
} from "./relationships";
import { bindSidebarKeys } from "./web";

const UNGROUPED_KEY = "u";
// Project keys are JSON tuples. Keep projectless workspaces in a separate host bucket.
const noProjectKey = (host: string | null) => "n:" + (host ?? "");

const WEB = Platform.OS === "web";

/** No plugin API opens it; on web the app's router follows a pushed URL without a reload. */
function navigateTo(path: string) {
  // The plugin builds without DOM types.
  const browser = globalThis as unknown as {
    history: { pushState(state: null, unused: string, url: string): void };
    dispatchEvent(event: unknown): void;
    PopStateEvent: new (type: string) => unknown;
  };
  browser.history.pushState(null, "", path);
  browser.dispatchEvent(new browser.PopStateEvent("popstate"));
}
// Paseo 0.22's native New workspace route. Replace when sidebar navigation supports
// projectless creation. The public paseo://new link rejects query parameters.
function openProjectlessChat(hostId: string) {
  navigateTo(`/new?serverId=${encodeURIComponent(hostId)}&noProject=1`);
}

const EMPTY_GROUPS: readonly ProjectGroup[] = [];
const EMPTY_KEYS: readonly string[] = [];
const EMPTY_PARENTS: Parents = {};
/** Startup and reconnects settle before a missing parent is checked with the daemon. */
const PARENT_CHECK_DELAY_MS = 3000;
const PARENT_CHECK_RETRY_MS = 30_000;
const EMPTY_DECORATIONS: DecorationsValues = { hosts: {}, groups: {}, projects: {}, workspaces: {} };

type Theme = PluginSidebarViewProps["theme"];

type Dialog =
  | { kind: "project"; reference: ProjectRef }
  | { kind: "remove-project"; reference: ProjectRef }
  | { kind: "workspace"; reference: WorkspaceRef }
  | { kind: "delete-group"; group: ProjectGroup }
  | { kind: "decorate"; target: DecorateTarget };

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function DropIndicator({ hit, theme }: { hit: Hit; theme: Theme }) {
  const indicator = hit.indicator;
  if (indicator.kind === "line") {
    return (
      <View
        style={{
          position: "absolute",
          left: 8,
          right: 8,
          top: indicator.y - 1,
          height: 2,
          borderRadius: 1,
          backgroundColor: theme.colors.accent,
          pointerEvents: "none",
        }}
      />
    );
  }
  return (
    <View
      style={{
        position: "absolute",
        left: 4,
        right: 4,
        top: indicator.y,
        height: indicator.height,
        borderRadius: 6,
        borderWidth: 1.5,
        borderColor: theme.colors.accent,
        pointerEvents: "none",
      }}
    />
  );
}

function Ghost({ subject, reference, y, theme }: {
  subject: DragSubject;
  reference?: ProjectRef;
  y: Animated.Value;
  theme: Theme;
}) {
  const look = useLook();
  const decoration = useDecorations().get(
    subject.kind === "group" ? "groups" : "projects",
    subject.kind === "group" ? subject.id : subject.key,
  );
  const colors = decorationColors(decoration, theme);
  return (
    <Animated.View
      style={{
        position: "absolute",
        left: 20,
        right: 8,
        top: 0,
        minHeight: look.row,
        // Opaque with a shadow so rows underneath never show through the dragged row.
        shadowColor: "#000",
        shadowOpacity: 0.18,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 3 },
        elevation: 6,
        paddingHorizontal: 10,
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        borderRadius: 6,
        borderWidth: 1,
        borderColor: theme.colors.accent,
        backgroundColor: theme.colors.surface1,
        pointerEvents: "none",
        transform: [{ translateY: y }],
      }}
    >
      {look.showIcons && (reference ? (
        <ProjectIcon
          reference={reference}
          icon={decoration.icon}
          color={colors.icon ?? theme.colors.foregroundMuted}
          size={look.icon}
        />
      ) : (
        <DecorIcon
          icon={decoration.icon}
          fallback={subject.kind === "group" ? "Layers" : "Folder"}
          color={colors.icon ?? theme.colors.foregroundMuted}
          size={look.icon}
        />
      ))}
      <Text
        numberOfLines={1}
        style={{
          color: colors.name ?? theme.colors.foreground,
          fontSize: subject.kind === "group" ? look.headingText : look.projectText,
          lineHeight: look.headingLine,
        }}
      >
        {subject.label}
      </Text>
    </Animated.View>
  );
}

function StatusMessage({
  message,
  view,
  actions,
}: {
  message: string;
  view: PluginSidebarViewProps;
  actions?: { label: string; icon: string; onPress: () => void }[];
}) {
  const styles = useRowStyles(view.theme);
  return (
    <View style={{ padding: 12, gap: 4 }}>
      <Text style={styles.detail}>{message}</Text>
      {actions?.map((action) => (
        <TextButton
          key={action.label}
          icon={action.icon}
          label={action.label}
          view={view}
          onPress={action.onPress}
        />
      ))}
    </View>
  );
}

const FOLD_BUTTON_PADDING = 6;

function ToolbarRow({
  view,
  allFolded,
  onCreateGroup,
  onFoldAll,
  mode,
  select,
}: {
  view: PluginSidebarViewProps;
  allFolded: boolean;
  onCreateGroup: () => void;
  onFoldAll?: () => void;
  mode: SidebarMode;
  select: (value: SidebarMode) => void;
}) {
  const t = useT();
  const look = useLook();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 4,
        paddingVertical: 4,
        borderBottomWidth: 1,
        borderBottomColor: view.theme.colors.border,
      }}
    >
      <Pressable accessibilityRole="button" accessibilityLabel={t("sidebar.newGroup")}
        onPress={onCreateGroup} hitSlop={4} style={{ padding: view.layout.compact ? 10 : 7, marginLeft: 4 }}>
        <Icon name="FolderPlus" size={look.icon + 1} color={view.theme.colors.foregroundMuted} />
      </Pressable>
      <ViewMenu view={view} mode={mode} select={select} />
      {mode !== "relation" && onFoldAll && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={allFolded ? t("sidebar.expandAll") : t("sidebar.collapseAll")}
          hitSlop={4}
          onPress={onFoldAll}
          style={{ padding: FOLD_BUTTON_PADDING, borderRadius: 6 }}
        >
          <Icon
            name={allFolded ? "ChevronsUpDown" : "ChevronsDownUp"}
            size={look.icon}
            color={view.theme.colors.foregroundMuted}
          />
        </Pressable>
      )}
      <DisplayMenuButton view={view} />
    </View>
  );
}

export function GroupsView(view: PluginSidebarViewProps) {
  const { values, save } = useOptimisticSettings(useSettings(appearanceDocument));
  const appearance = values ?? DEFAULT_APPEARANCE;
  const hosts = useHosts();
  const projects = useProjects({ orderBy: "displayName" });
  const look = useMemo(() => {
    const base = lookFrom(appearance);
    const ids = new Set(projects.map((project) => project.hostId));
    const hostNames = base.showHostTags && !base.byHost && ids.size > 1
      ? new Map([...ids].map((id) => [id, hosts.find((host) => host.serverId === id)?.label || id]))
      : undefined;
    return { ...base, hostNames };
  }, [appearance, hosts, projects]);
  const select = useCallback((mode: SidebarMode) => {
    void save((current) => ({ ...current, ...modeSettings(mode) }));
  }, [save]);
  return (
    <LookContext.Provider value={look}>
      <GroupsList {...view} mode={sidebarMode(appearance)} select={select}
        filters={appearance} projects={projects}
        clearFilters={() => void save((current) => ({ ...current, hostFilter: [], projectFilter: [], labelFilter: [] }))}
        prepareGroup={() => void save((current) => ({
          ...current, ...modeSettings(look.byHost ? "host" : "project"), grouping: "project",
          hostFilter: [], projectFilter: [], labelFilter: [],
        }))} />
    </LookContext.Provider>
  );
}

function WorkspaceList({ view, host, matches, render }: {
  view: PluginSidebarViewProps;
  host: string | null;
  matches: ReadonlyMap<string, string>;
  render: (reference: WorkspaceRef, indent: number, index: number, showProject: boolean) => ReactNode;
}) {
  const look = useLook();
  const t = useT();
  const groups = useWorkspaces({
    where: (item) => (!host || item.ref.hostId === host) && matches.has(item.ref.key) && isListed(item, look),
    orderBy: look.workspaceSort === "name" ? "name" : compareWorkspaceTimes(look.workspaceSort),
    groupBy: (item) => look.grouping === "status" ? item.indicator : "all",
  });
  const titles: Record<string, string> = {
    needs_input: t("status.needs_input"), failed: t("status.failed"), waiting: t("display.waiting"),
    running: t("status.running"), attention: t("status.attention"), done: t("display.done"),
  };
  const order = Object.keys(titles);
  return <>{[...groups].sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key)).map(({ key, items }) => (
    <View key={key}>
      {look.grouping === "status" && <StatusHeading status={key} title={titles[key] ?? key} count={items.length} theme={view.theme} />}
      {items.map((ref, index) => render(ref, 12, index, true))}
    </View>
  ))}</>;
}

function GroupsList(view: PluginSidebarViewProps & {
  projects: readonly ProjectRef[];
  filters: AppearanceValues;
  clearFilters: () => void;
  prepareGroup: () => void;
  mode: SidebarMode; select: (mode: SidebarMode) => void }) {
  const groupsState = useSettings(groupsDocument);
  const layoutState = useSettings(layoutDocument);
  const decorationsState = useSettings(decorationsDocument);
  const removeProjectCall = useRpc(removeProjectRpc);
  const projectIdsCall = useRpc(projectIdsRpc);
  const renameProjectCall = useRpc(renameProjectRpc);
  const toast = useToast();
  const t = useT();
  const look = useLook();
  const styles = useRowStyles(view.theme);

  const { values: placement, save: saveGroupsDocument } = useOptimisticSettings(groupsState);
  const { values: layoutValues, save: saveLayout } = useOptimisticSettings(layoutState);
  const { values: looks, save: saveDecorationsDocument } = useOptimisticSettings(decorationsState);
  const decorationValues = looks ?? EMPTY_DECORATIONS;
  const groups = placement?.groups ?? EMPTY_GROUPS;
  const parents = placement?.parents ?? EMPTY_PARENTS;
  const [query, setQuery] = useState("");
  const search = look.showSearch ? query.trim().toLowerCase() : "";
  const { hostFilter, projectFilter, labelFilter } = view.filters;
  const filtered = Boolean(hostFilter.length || projectFilter.length || labelFilter.length);
  const filtering = filtered || !!search;
  const flat = look.grouping !== "project";
  const matchesProject = (host: string, key: string) =>
    (!hostFilter.length || hostFilter.includes(host)) && (!projectFilter.length || projectFilter.includes(key));
  const [searchFolds, setSearchFolds] = useState<string[]>([]);
  const collapsedList = filtering ? searchFolds : layoutValues?.collapsed ?? EMPTY_KEYS;
  const hosts = useHosts();
  const matchesText = (...fields: (string | null | undefined)[]) =>
    fields.some((field) => field?.toLowerCase().includes(search));
  const matchingProjects = useProjects({
    where: (item) => filtering && matchesProject(item.hostId, item.ref.key) && matchesText(item.displayName, item.hostId,
      hosts.find((host) => host.serverId === item.hostId)?.label),
  });
  const projectHits = new Set(matchingProjects.map((item) => item.key));
  const matchesWorkspace = (item: import("@getpaseo/plugin").PluginWorkspaceSnapshot) =>
    matchesProject(item.ref.hostId, item.project?.key ?? "") &&
    (!labelFilter.length || (item.labels?.length ? item.labels.some((label) => labelFilter.includes(label)) : labelFilter.includes(""))) &&
    (!search || (item.project ? projectHits.has(item.project.key) : matchesText(t("sidebar.noProject"),
      item.ref.hostId, hosts.find((host) => host.serverId === item.ref.hostId)?.label)) ||
    matchesText(item.name, item.title, item.branch, ...(item.labels ?? [])));
  const collapsed = useMemo(() => new Set(collapsedList), [collapsedList]);

  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameHost, setRenameHost] = useState<string | null>(null);
  const renamingRef = useRef<string | null>(null);
  renamingRef.current = renamingId;
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [removing, setRemoving] = useState(false);
  /** The project whose name is being edited, with the name it showed when editing began. */
  const [renamingProject, setRenamingProject] = useState<{ key: string; name: string } | null>(null);
  const renamingProjectRef = useRef<string | null>(null);
  renamingProjectRef.current = renamingProject?.key ?? null;
  /**
   * The server id of the daemon running the plugin, the only host whose projects can be renamed
   * here. Undefined until a project menu first asks; null when asking failed, and then the menu
   * leaves it to the server.
   */
  const [pluginHost, setPluginHost] = useState<string | null | undefined>(undefined);
  const closeDialog = useCallback(() => setDialog(null), []);

  const projects = view.projects;
  const pinsAscending = useWorkspaces({
    where: (item) =>
      matchesWorkspace(item) && look.showPinned && !!item.pinnedAt && (look.showBackground || !item.background) && !item.archivingAt,
    orderBy: "pinnedAt",
  });
  // Native Paseo lists the most recently pinned workspace first.
  const pinned = useMemo(() => [...pinsAscending].reverse(), [pinsAscending]);
  const pinsFolded = collapsed.has("pinned");
  const pinnedLook = useMemo(() => {
    if (!look.byHost || !look.showHostTags) return look;
    return { ...look, hostNames: new Map(pinned.map(({ hostId }) =>
      [hostId, hosts.find((host) => host.serverId === hostId)?.label || hostId])) };
  }, [hosts, look, pinned]);
  const byRelation = view.mode === "relation";
  const hoverStore = useMemo(() => createRelationshipHoverStore(), []);
  const visibleWorkspaces = useWorkspaces({
    where: (item) => matchesWorkspace(item) && (look.showBackground || !item.background) && !item.archivingAt,
    orderBy: look.workspaceSort === "name" ? "name" : compareWorkspaceTimes(look.workspaceSort),
    groupBy: (item) => `${isListed(item, look) ? "l" : "p"}:${item.project?.key ?? noProjectKey(null)}`,
  });
  const { workspaceProjects, listedProjects, projectless } = useMemo(() => {
    const chats: WorkspaceRef[] = [];
    const projectsByWorkspace = new Map<string, string>();
    const listed = new Set<string>();
    for (const group of visibleWorkspaces) {
      const isListedGroup = group.key.startsWith("l:");
      const projectKey =
        isListedGroup || group.key.startsWith("p:") ? group.key.slice(2) : group.key;
      if (projectKey === noProjectKey(null)) {
        for (const workspace of group.items) {
          projectsByWorkspace.set(workspace.key, noProjectKey(workspace.hostId));
          if (isListedGroup) chats.push(workspace);
        }
        continue;
      }
      if (isListedGroup && group.items.length > 0) listed.add(projectKey);
      for (const workspace of group.items) projectsByWorkspace.set(workspace.key, projectKey);
    }
    return { workspaceProjects: projectsByWorkspace, listedProjects: listed, projectless: chats };
  }, [visibleWorkspaces]);
  const pinnedCountByProject = useMemo(() => {
    const counts = new Map<string, number>();
    for (const workspace of pinned) {
      const projectKey = workspaceProjects.get(workspace.key);
      if (projectKey) counts.set(projectKey, (counts.get(projectKey) ?? 0) + 1);
    }
    return counts;
  }, [pinned, workspaceProjects]);
  const agentGroups = useAgents({
    where: (agent) => !agent.background && workspaceProjects.has(agent.workspace.key),
    orderBy: ["createdAt", "asc"],
    groupBy: (agent) => [
      `w:${agent.workspace.key}`,
      ...(agent.parentAgent ? [`a:${agent.parentAgent.key}`] : []),
      agent.status === "running" || (agent.backgroundWork?.count ?? 0) > 0 ? "live" : "idle",
    ],
  });
  const providerRows = useProviderSubagents(agentGroups);
  const relationships = useMemo(
    () => agentRelationships(agentGroups, byRelation ? "relation" : "project", providerRows),
    [agentGroups, byRelation, providerRows],
  );
  const families = useMemo(() => relationshipFamilies(relationships), [relationships]);
  const activeAgentKey = useMemo(() => {
    const activeKey = view.active.agent?.key;
    if (activeKey) {
      const resolved = relationships.rootOf.get(activeKey);
      if (resolved && relationships.agents.has(resolved.key)) return resolved.key;
    }
    const workspaceKey = view.active.workspace?.key;
    if (!workspaceKey) return null;
    const agents = relationships.byWorkspace.get(workspaceKey);
    return agents?.length === 1 ? agents[0].key : null;
  }, [relationships.agents, relationships.byWorkspace, relationships.rootOf, view.active.agent, view.active.workspace]);

  const byKey = useMemo(() => new Map(projects.map((project) => [project.key, project])), [projects]);
  const order = useMemo(() => projects.map((project) => project.key), [projects]);
  const layout = useMemo(() => sidebarLayout(groups, parents, order), [groups, order, parents]);
  const refsOf = useCallback(
    (keys: readonly string[]) =>
      keys.map((key) => byKey.get(key)).filter((item): item is ProjectRef => item !== undefined),
    [byKey],
  );
  const hostIds = useMemo(() => {
    const seen: string[] = [];
    for (const { hostId: id } of [...projects, ...projectless]) {
      if (id && !seen.includes(id)) seen.push(id);
    }
    // The app's host order keeps the sections steady while hosts connect.
    const rank = (id: string) => {
      const index = hosts.findIndex((host) => host.serverId === id);
      return index < 0 ? hosts.length : index;
    };
    return seen.sort((left, right) => rank(left) - rank(right));
  }, [hosts, projects, projectless]);
  const hostLabel = useCallback(
    (id: string) => hosts.find((host) => host.serverId === id)?.label || id,
    [hosts],
  );
  const ungroupedKeyOf = useCallback(
    (key: string) => look.byHost ? `u:${byKey.get(key)?.hostId}` : UNGROUPED_KEY,
    [byKey, look.byHost],
  );
  const sections = useMemo(() => {
    const ids = look.byHost && hostIds.length ? hostIds : [null];
    return ids.map((id) => {
      // A parent on another host stays in storage. Its child appears on its own host.
      const tree = id ? sidebarLayout(groups, parents, order.filter((key) => byKey.get(key)?.hostId === id)) : layout;
      const chats = id ? projectless.filter((chat) => chat.hostId === id) : projectless;
      return { id, tree, chats, foldKey: id ? `u:${id}` : UNGROUPED_KEY };
    });
  }, [byKey, groups, hostIds, layout, look.byHost, order, parents, projectless]);

  /**
   * `quiet` is for the automatic cleanup of removed parents. Another device may run the same
   * cleanup first; its save then wins and this one conflicts, though the groups are already right.
   */
  const savePlacement = useCallback(
    async (transform: SettingsTransform<Placement>, { quiet = false }: { quiet?: boolean } = {}) => {
      const saved = await saveGroupsDocument(transform);
      if (!saved && !quiet) toast.error(t("toast.groupsSaveFailed"));
      return saved;
    },
    [saveGroupsDocument, t, toast],
  );
  const saveGroups = useCallback(
    (transform: SettingsTransform<ProjectGroup[]>) =>
      savePlacement((current) => {
        const next = transform(current.groups);
        return next ? { ...current, groups: next } : null;
      }),
    [savePlacement],
  );

  const saveDecorations = useCallback(
    async (transform: SettingsTransform<DecorationsValues>) => {
      if (latest.current.decorationsStatus !== "ready") {
        toast.error(t("toast.looksNotLoaded"));
        return;
      }
      if (!(await saveDecorationsDocument(transform))) toast.error(t("toast.looksSaveFailed"));
    },
    [saveDecorationsDocument, t, toast],
  );

  /** Returns the document with one entry replaced, or removed when it is back to defaults. */
  const withDecoration = useCallback(
    (kind: DecorationKind, key: string, decoration: Decoration) =>
      saveDecorations((current) => {
        const bucket = { ...current[kind] };
        if (isEmptyDecoration(decoration)) {
          if (!(key in bucket)) return null;
          delete bucket[key];
        } else {
          bucket[key] = decoration;
        }
        return { ...current, [kind]: bucket };
      }),
    [saveDecorations],
  );

  const withoutDecorations = useCallback(
    (removals: readonly [DecorationKind, readonly string[]][]) => {
      if (latest.current.decorationsStatus !== "ready") return;
      return saveDecorations((current) => {
        let changed = false;
        const next = { ...current };
        for (const [kind, keys] of removals) {
          const bucket = { ...next[kind] };
          for (const key of keys) {
            if (!(key in bucket)) continue;
            delete bucket[key];
            changed = true;
          }
          next[kind] = bucket;
        }
        return changed ? next : null;
      });
    },
    [saveDecorations],
  );

  const decorations = useMemo<Decorations>(
    () => ({
      values: decorationValues,
      get: (kind, key) => decorationValues[kind]?.[key] ?? EMPTY_DECORATION,
      open: (target) => setDialog({ kind: "decorate", target }),
    }),
    [decorationValues],
  );

  const toggle = useCallback(
    (key: string) => {
      if (filtering) {
        setSearchFolds((keys) => keys.includes(key) ? keys.filter((k) => k !== key) : [...keys, key]);
        return;
      }
      void saveLayout(({ collapsed }) => ({
        collapsed: collapsed.includes(key) ? collapsed.filter((item) => item !== key) : [...collapsed, key],
      }));
    },
    [saveLayout, filtering],
  );
  const workspaceFoldKeys = useMemo(
    () => [...(pinned.length ? ["pinned"] : []), ...[...relationships.tabRows.keys()].map((key) => `w:${key}`)],
    [relationships.tabRows, pinned.length],
  );
  /** Every visible level, including pinned workspaces with local subagents. */
  const foldKeys = useMemo(
    () => byRelation ? workspaceFoldKeys : flat ? [...sections.flatMap(({ id }) => id ? [`h:${id}`] : []), ...workspaceFoldKeys] : [
      ...groups.map((group) => `g:${group.id}`),
      ...sections.flatMap(({ id, foldKey, chats }) => [foldKey, ...(id ? [`h:${id}`] : []), ...(chats.length ? [noProjectKey(id)] : [])]),
      ...order.map((key) => `p:${key}`),
      ...workspaceFoldKeys,
    ],
    [byRelation, flat, groups, order, workspaceFoldKeys, sections],
  );
  /** Rows that currently have a chevron and can be folded. */
  const foldableKeys = useMemo(
    () => byRelation || flat ? foldKeys : [
      ...groups.map((group) => `g:${group.id}`),
      ...sections.flatMap(({ id, foldKey, chats }) => [foldKey, ...(id ? [`h:${id}`] : []), ...(chats.length ? [noProjectKey(id)] : [])]),
      ...order
        .filter((key) => hasListedRows(listedProjects.has(key) ? 1 : 0, layout.children.get(key)?.length ?? 0))
        .map((key) => `p:${key}`),
      ...workspaceFoldKeys,
    ],
    [byRelation, flat, foldKeys, groups, layout.children, listedProjects, order, workspaceFoldKeys, sections],
  );
  const allFolded = foldableKeys.every((key) => collapsed.has(key));
  const toggleGroup = useCallback((id: string) => toggle(`g:${id}`), [toggle]);
  const toggleProject = useCallback((key: string) => toggle(`p:${key}`), [toggle]);

  /** Unfolds sections so a project the user just moved is visible where it landed. */
  const reveal = useCallback(
    (keys: readonly string[]) => {
      if (filtering) return setSearchFolds((current) => current.filter((key) => !keys.includes(key)));
      void saveLayout(({ collapsed }) => {
        const next = collapsed.filter((item) => !keys.includes(item));
        return next.length < collapsed.length ? { collapsed: next } : null;
      });
    },
    [saveLayout, filtering],
  );
  const foldAll = useCallback(() => {
    if (filtering) return setSearchFolds(allFolded ? [] : [...foldableKeys]);
    if (allFolded) reveal(foldKeys);
    else void saveLayout(({ collapsed }) =>
      foldableKeys.every((key) => collapsed.includes(key))
        ? null
        : { collapsed: foldAllKeys(collapsed, foldableKeys) },
    );
  }, [filtering, allFolded, foldKeys, foldableKeys, reveal, saveLayout]);

  const onDrop = useCallback(
    (subject: DragSubject, target: DropTarget) => {
      if (subject.kind === "project") {
        if (target.kind === "group-before" || target.kind === "group-after") return;
        void savePlacement(({ groups, parents }) =>
          target.kind === "ungroup" || groups.some((group) => group.id === target.groupId)
            ? placeProject(groups, parents, subject.key, target)
            : null,
        );
        return;
      }
      if (target.kind !== "group-before" && target.kind !== "group-after") return;
      void saveGroups((current) => moveGroup(current, subject.id, target));
    },
    [saveGroups, savePlacement],
  );

  const viewportRef = useRef<View>(null);
  const contentRef = useRef<View>(null);
  const scrollRef = useRef<NativeScrollView>(null);
  const drag = useDragController(viewportRef, scrollRef, onDrop);
  const railFamilies = useMemo(
    () => (byRelation || !look.showRelations ? [] : families),
    [byRelation, families, look.showRelations],
  );
  const pinnedKeys = useMemo(() => new Set(pinned.map((workspace) => workspace.key)), [pinned]);
  const hasVisibleFamily = useMemo(() => {
    if (!railFamilies.length) return false;
    const isAgentVisible = (agentKey: string): boolean => {
      const workspace = relationships.workspaces.get(agentKey);
      if (!workspace) return false;
      if (pinnedKeys.has(workspace)) return !collapsed.has("pinned");
      const project = workspaceProjects.get(workspace);
      if (!project || (!flat && collapsed.has(`p:${project}`))) return false;
      const hostId = project.startsWith("n:") ? project.slice(2) : byKey.get(project)?.hostId;
      if (look.byHost && collapsed.has(`h:${hostId}`)) return false;
      if (flat) return true;
      if (project.startsWith("n:")) return !collapsed.has(look.byHost ? project : noProjectKey(null));
      const tree = sections.find((section) => section.id === hostId)?.tree ?? layout;
      const containingProject = parents[project];
      const nestedUnder =
        containingProject && tree.children.get(containingProject)?.includes(project) ? containingProject : undefined;
      if (nestedUnder && collapsed.has(`p:${nestedUnder}`)) return false;
      const section = sectionOf(tree, project);
      if (section === undefined) return false;
      const sectionFoldKey = section === null ? ungroupedKeyOf(nestedUnder ?? project) : `g:${section}`;
      return !collapsed.has(sectionFoldKey);
    };
    return railFamilies.some(
      (item) => isAgentVisible(item.parent.key) && item.children.some((child) => isAgentVisible(child.key)),
    );
  }, [flat, byKey, sections, look.byHost, collapsed, layout, parents, pinnedKeys, railFamilies, relationships.workspaces, ungroupedKeyOf, workspaceProjects]);
  const railLayoutKey = useMemo(() => {
    const ready = groupsState.status === "ready" && layoutState.status === "ready" ? 1 : 0;
    const collapsedPart = [...collapsedList].sort().join(",");
    const groupsPart = [...layout.groups.entries()].map(([id, keys]) => `${id}:${keys.join(",")}`).join(";");
    const childrenPart = [...layout.children.entries()].map(([parent, keys]) => `${parent}>${keys.join(",")}`).join(";");
    const ungroupedPart = layout.ungrouped.join(",");
    const pinnedPart = pinned.map((workspace) => workspace.key).join(",");
    const lookPart = [
      look.row,
      look.line,
      look.smallLine,
      look.groupGap,
      look.showBranch ? 1 : 0,
      look.showLabels ? 1 : 0,
      look.showPinned ? 1 : 0,
      look.projectIndent,
      look.workspaceIndent,
      look.workspaceSort,
      look.workspaceTitle,
      look.showBackground ? 1 : 0,
    ].join(":");
    return `${ready}|${collapsedPart}|${groupsPart}|${childrenPart}|${ungroupedPart}|${pinnedPart}|${lookPart}`;
  }, [
    collapsedList,
    groupsState.status,
    layout,
    layoutState.status,
    look.groupGap,
    look.line,
    look.projectIndent,
    look.row,
    look.showBackground,
    look.showBranch,
    look.showLabels,
    look.showPinned,
    look.smallLine,
    look.workspaceIndent,
    look.workspaceSort,
    look.workspaceTitle,
    pinned,
  ]);
  const {
    register,
    refresh,
    refreshSync,
    revealAgent,
    onScroll: onRailScroll,
    onViewportHeight,
    onContentLayout,
    rails,
    laneCount,
    gutterExtra,
  } = useRelationshipRail(railFamilies, contentRef, scrollRef, {
    layoutKey: railLayoutKey,
    hasVisibleFamily,
  });

  const { openSubagent } = useViewActions();
  const openAgent = useCallback((agent: AgentRef) => {
    const worker = relationships.providers.get(agent.key);
    if (!worker || !openSubagent) {
      view.navigation.openAgent(worker?.owner ?? agent);
      return;
    }
    const key = relationships.workspaces.get(worker.owner.key);
    for (const group of visibleWorkspaces) {
      const workspace = group.items.find((ref) => ref.key === key && ref.hostId === worker.hostId);
      if (!workspace) continue;
      try {
        // Reveal the native panel first. Navigating to the parent agent here
        // would immediately focus its chat instead of the subagent.
        openSubagent(workspace.id, worker.owner.id, worker.id);
        view.navigation.openWorkspace(workspace);
        return;
      } catch {
        break;
      }
    }
    toast.error(t("relation.openFailed"));
  }, [openSubagent, relationships, visibleWorkspaces, view.navigation, toast, t]);

  /** Explicit keyboard jump unfolds collapsed sections and minimally scrolls only when off-screen. */
  const jumpToAgent = useCallback((agent: AgentRef) => {
    const folds: string[] = [];
    const workspace = relationships.workspaces.get(agent.key);
    const project = workspace ? workspaceProjects.get(workspace) : undefined;
    const isPinnedVisible = !!workspace && look.showPinned && pinnedKeys.has(workspace);
    if (isPinnedVisible) folds.push("pinned");
    else if (project?.startsWith("n:") && !byRelation) {
      const host = project.slice(2);
      if (look.byHost) folds.push(`h:${host}`);
      if (!flat) folds.push(noProjectKey(look.byHost ? host : null));
    } else if (flat && project && look.byHost) folds.push(`h:${byKey.get(project)?.hostId}`);
    else if (!flat && !byRelation && project && !isPinnedVisible) {
      const hostId = byKey.get(project)?.hostId;
      const tree = sections.find((section) => section.id === hostId)?.tree ?? layout;
      if (look.byHost) folds.push(`h:${hostId}`);
      const section = sectionOf(tree, project);
      const containingProject = parents[project];
      const nestedUnder =
        containingProject && tree.children.get(containingProject)?.includes(project) ? containingProject : undefined;
      folds.push(`p:${project}`);
      if (nestedUnder) folds.push(`p:${nestedUnder}`);
      if (section !== undefined) folds.push(section === null ? ungroupedKeyOf(nestedUnder ?? project) : `g:${section}`);
    }
    if (workspace && relationships.tabParents.has(agent.key)) folds.push(`w:${workspace}`);
    const wasCollapsed = folds.some((foldKey) => collapsed.has(foldKey));
    if (wasCollapsed) reveal(folds);
    revealAgent(agent.key, { focus: true, wasCollapsed });
    openAgent(agent);
  }, [
    flat, byRelation, byKey, sections, look.byHost,
    openAgent,
    collapsed,
    layout,
    look.showPinned,
    parents,
    pinnedKeys,
    relationships,
    reveal,
    revealAgent,
    ungroupedKeyOf,
    view.navigation,
    workspaceProjects,
  ]);

  useEffect(() => bindSidebarKeys(viewportRef.current, (key, direction) => {
    const localParent = relationships.tabParents.get(key);
    const parent = localParent ?? relationships.parents.get(key);
    if (direction === "parent") {
      if (!parent) return false;
      jumpToAgent(parent);
      return true;
    }
    if (parent) {
      const siblings = (localParent ? relationships.tabChildren : relationships.children).get(parent.key);
      if (!siblings || siblings.length < 2) return false;
      const index = siblings.findIndex((agent) => agent.key === key);
      const step = direction === "next" ? 1 : siblings.length - 1;
      jumpToAgent(siblings[(index + step) % siblings.length]);
      return true;
    }
    const children = relationships.children.get(key) ?? relationships.tabChildren.get(key);
    if (!children?.length) return false;
    jumpToAgent(direction === "next" ? children[0] : children[children.length - 1]);
    return true;
  }), [jumpToAgent, relationships, groupsState.status, layoutState.status]);

  const previousMode = useRef(view.mode);
  useEffect(() => {
    if (previousMode.current === view.mode) return;
    previousMode.current = view.mode;
    hoverStore.clear();
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [view.mode, hoverStore]);

  const createGroup = useCallback(() => {
    // Allocate the ID once so the draft and a rebased write refer to the same group.
    const { id } = addGroup([], "");
    setQuery("");
    setRenameHost(look.byHost ? hostIds[0] ?? null : null);
    if (look.byHost && hostIds.length) reveal([`h:${hostIds[0]}`]);
    setRenamingId(id);
    void saveGroups((current) => [
      { id, name: nextGroupName(current, (number) => t("group.defaultName", { number })), projects: [] },
      ...current,
    ]);
  }, [hostIds, look.byHost, reveal, saveGroups, t]);

  const rename = useCallback(
    (id: string, name: string) => {
      // Submit and blur both arrive; only the first one counts.
      if (renamingRef.current !== id) return;
      renamingRef.current = null;
      setRenamingId(null);
      void saveGroups((current) => renameGroup(current, id, name));
    },
    [saveGroups],
  );
  const cancelRename = useCallback(() => {
    renamingRef.current = null;
    setRenamingId(null);
  }, []);

  const currentSettings = { groupsState, decorationsStatus: decorationsState.status, order, savePlacement };
  const latest = useRef(currentSettings);
  latest.current = currentSettings;
  const deleteGroup = useCallback(
    async (id: string, confirmed: boolean) => {
      const saved = await saveGroups((current) => {
        const group = current.find((item) => item.id === id);
        return group && (confirmed || group.projects.length === 0) ? removeGroup(current, id) : null;
      });
      const state = latest.current.groupsState;
      if (!saved || state.status !== "ready") return;
      const remaining = state.values.groups.find((item) => item.id === id);
      if (!remaining) await withoutDecorations([["groups", [id]]]);
      else if (!confirmed && remaining.projects.length > 0) {
        // An empty group can gain members on another device while the delete is queued.
        setDialog((current) => current ?? { kind: "delete-group", group: remaining });
      }
    },
    [saveGroups, withoutDecorations],
  );

  const requestDelete = useCallback(
    (id: string) => {
      const group = groups.find((item) => item.id === id);
      if (!group) return;
      if (group.projects.length > 0) {
        setDialog({ kind: "delete-group", group });
        return;
      }
      void deleteGroup(id, false);
    },
    [deleteGroup, groups],
  );

  const openProjectMenu = useCallback(
    (reference: ProjectRef) => setDialog({ kind: "project", reference }),
    [],
  );
  const openWorkspaceMenu = useCallback(
    (reference: WorkspaceRef) => setDialog({ kind: "workspace", reference }),
    [],
  );
  // Ask once a project menu opens, again on the next opening if it failed.
  const projectMenuOpen = dialog?.kind === "project";
  const pluginHostKnown = typeof pluginHost === "string";
  useEffect(() => {
    if (!projectMenuOpen || pluginHostKnown) return;
    let cancelled = false;
    projectIdsCall({}).then(
      (daemon) => {
        if (!cancelled) setPluginHost(daemon.serverId);
      },
      () => {
        if (!cancelled) setPluginHost(null);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [pluginHostKnown, projectIdsCall, projectMenuOpen]);

  const startProjectRename = useCallback((reference: ProjectRef, name: string) => {
    setDialog(null);
    renamingProjectRef.current = reference.key;
    setRenamingProject({ key: reference.key, name });
  }, []);
  const cancelProjectRename = useCallback(() => {
    renamingProjectRef.current = null;
    setRenamingProject(null);
  }, []);
  const renameProject = useCallback(
    (reference: ProjectRef, typed: string) => {
      // Submit and blur both arrive; only the first one counts.
      if (renamingProjectRef.current !== reference.key) return;
      const shown = renamingProject?.key === reference.key ? renamingProject.name : null;
      renamingProjectRef.current = null;
      setRenamingProject(null);
      // An empty name goes back to the name Paseo picks. Saving the shown name unchanged would pin
      // an automatic name as a fixed one.
      const name = typed.trim() || null;
      if (name === shown) return;
      renameProjectCall({ projectId: reference.id, hostId: reference.hostId, name }).then(
        (result) => {
          if (result.done) toast.show(t("project.renamed"));
          else toast.error(t("project.renameOtherHost"));
        },
        (error: unknown) => toast.error(t("project.renameFailed", { reason: errorText(error) })),
      );
    },
    [renameProjectCall, renamingProject, t, toast],
  );

  const openProjectSettings = useCallback(
    (reference: ProjectRef) => {
      setDialog(null);
      navigateTo(projectSettingsPath(reference));
      view.dismiss();
    },
    [view],
  );

  const chooseGroup = useCallback(
    (reference: ProjectRef, groupId: string | null) => {
      setDialog(null);
      void savePlacement(({ groups, parents }) => {
        // Picking the same group keeps the project's place in it.
        if (!(reference.key in parents) && groupOfProject(groups, reference.key) === groupId) return null;
        if (groupId !== null && !groups.some((group) => group.id === groupId)) return null;
        return placeProject(
          groups, parents, reference.key, groupId === null ? { kind: "ungroup" } : { kind: "into-group", groupId },
        );
      });
      reveal([groupId === null ? ungroupedKeyOf(reference.key) : `g:${groupId}`]);
    },
    [reveal, savePlacement, ungroupedKeyOf],
  );

  const chooseParent = useCallback(
    (reference: ProjectRef, parentKey: string) => {
      setDialog(null);
      void savePlacement(({ groups, parents }) => nestProject(groups, parents, reference.key, parentKey));
      const parentGroup = groupOfProject(groups, parentKey);
      reveal([`p:${parentKey}`, parentGroup === null ? ungroupedKeyOf(parentKey) : `g:${parentGroup}`]);
    },
    [groups, reveal, savePlacement, ungroupedKeyOf],
  );

  /** Back to the top level, right after its parent so it stays where the user was looking. */
  const unnest = useCallback(
    (reference: ProjectRef) => {
      setDialog(null);
      const parent = parents[reference.key];
      if (parent === undefined) return;
      const groupId = groupOfProject(groups, parent);
      void savePlacement(({ groups, parents }) => {
        const currentParent = parents[reference.key];
        if (currentParent === undefined) return null;
        const currentGroup = groupOfProject(groups, currentParent);
        return placeProject(
          groups, parents, reference.key,
          currentGroup === null ? { kind: "ungroup" } : { kind: "project-after", groupId: currentGroup, projectKey: currentParent },
        );
      });
      reveal([groupId === null ? ungroupedKeyOf(reference.key) : `g:${groupId}`]);
    },
    [groups, parents, reveal, savePlacement, ungroupedKeyOf],
  );

  // A parent missing from the list may still be loading or on a reconnecting host. Only the
  // daemon's own answer that it has no such project counts as a removal; any failure keeps the
  // links and tries again later.
  const missingParents = layout.missingParents.join("\n");
  const [parentCheck, setParentCheck] = useState(0);
  useEffect(() => {
    if (!missingParents || groupsState.status !== "ready") return;
    let cancelled = false;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const timer = setTimeout(() => {
      projectIdsCall({}).then(
        (daemon) => {
          if (cancelled) return;
          const listed = new Set(daemon.projectIds);
          const gone = missingParents.split("\n").filter((key) => {
            const parsed = parseProjectKey(key);
            return parsed !== null && parsed.hostId === daemon.serverId && !listed.has(parsed.projectId);
          });
          if (!gone.length) return;
          const { order, savePlacement } = latest.current;
          void savePlacement(
            ({ groups, parents }) => dropProjects(groups, parents, gone, order),
            { quiet: true },
          );
        },
        () => {
          if (!cancelled) retry = setTimeout(() => setParentCheck((count) => count + 1), PARENT_CHECK_RETRY_MS);
        },
      );
    }, PARENT_CHECK_DELAY_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearTimeout(retry);
    };
  }, [groupsState.status, missingParents, parentCheck, projectIdsCall]);

  const confirmRemoveProject = useCallback(
    async (reference: ProjectRef, workspaceKeys: readonly string[]) => {
      setRemoving(true);
      try {
        const result = await removeProjectCall({ projectId: reference.id, hostId: reference.hostId });
        setDialog((current) =>
          current?.kind === "remove-project" && current.reference.key === reference.key ? null : current,
        );
        toast.show(
          result.removedWorkspaceIds.length
            ? t("project.removedWithWorkspaces", { count: result.removedWorkspaceIds.length })
            : t("project.removed"),
        );
        // Drop the removed project and its look so no stale key stays behind. Its sub-projects
        // take its place.
        const removedKeys = result.removedWorkspaceIds.map((id) => JSON.stringify([reference.hostId, id]));
        const { order, savePlacement } = latest.current;
        void savePlacement(({ groups, parents }) => dropProjects(groups, parents, [reference.key], order));
        void withoutDecorations([
          ["projects", [reference.key]],
          ["workspaces", [...workspaceKeys, ...removedKeys]],
        ]);
      } catch (error) {
        toast.error(t("project.removeFailed", { reason: errorText(error) }));
      } finally {
        setRemoving(false);
      }
    },
    [removeProjectCall, t, toast, withoutDecorations],
  );

  const sidebar = useMemo<RelationshipActions>(
    () => ({
      view,
      model: relationships,
      activeAgentKey,
      hoverStore,
      open: openAgent,
      workspaceMenu: openWorkspaceMenu,
      register,
      refresh,
      refreshSync,
    }),
    [activeAgentKey, hoverStore, openAgent, openWorkspaceMenu, refresh, refreshSync, register, relationships, view],
  );
  const renderWorkspace = useCallback(
    (reference: WorkspaceRef, indent: number, rowIndex?: number, showProject = false) => (
      <RelationshipWorkspace
        key={reference.key}
        reference={reference}
        indent={indent}
        rowIndex={rowIndex}
        sidebar={sidebar}
        folded={collapsed.has(`w:${reference.key}`)}
        onToggle={() => toggle(`w:${reference.key}`)}
        onMenu={openWorkspaceMenu}
        showProject={look.showProjectName ?? showProject}
      />
    ),
    [collapsed, openWorkspaceMenu, sidebar, toggle, look.showProjectName],
  );

  if (groupsState.status === "loading" || layoutState.status === "loading") {
    return <StatusMessage message={t("sidebar.loading")} view={view} />;
  }
  if (groupsState.status === "error") {
    return (
      <StatusMessage
        message={t("sidebar.loadFailed", { reason: groupsState.error })}
        view={view}
        actions={[{ label: t("common.reload"), icon: "RefreshCw", onPress: () => void groupsState.reload() }]}
      />
    );
  }
  if (groupsState.status === "invalid") {
    return (
      <StatusMessage
        message={t("sidebar.invalid", { reason: groupsState.error })}
        view={view}
        actions={[
          { label: t("common.reload"), icon: "RefreshCw", onPress: () => void groupsState.reload() },
          { label: t("sidebar.resetGroups"), icon: "RotateCcw", onPress: () => void groupsState.reset() },
        ]}
      />
    );
  }

  /**
   * Projects `reference` can go under: the other top-level projects of the section it shows in (its
   * parent's section for a sub-project), in sidebar order.
   */
  const parentChoices = (reference: ProjectRef): ProjectRef[] => {
    const parent = parents[reference.key];
    const section = sectionOf(layout, reference.key);
    if (section === undefined) return [];
    const keys = section === null ? layout.ungrouped : (layout.groups.get(section) ?? []);
    return refsOf(keys).filter(
      (item) => item.key === parent || canNest(parents, reference.key, item.key),
    );
  };

  const draggingKey =
    drag.subject?.kind === "project"
      ? drag.subject.key
      : drag.subject?.kind === "group"
        ? drag.subject.id
        : null;

  const hits = filtering ? new Set([...(labelFilter.length || flat ? [] : projectHits), ...workspaceProjects.values()]) : projectHits;
  const trees = byRelation ? null : sections.map(({ id, tree, foldKey, chats }) => {
    const chatKey = noProjectKey(id);
    const folded = collapsed.has(chatKey);
    // Only target online hosts already represented in this filtered section.
    const activeHost = view.active.workspace?.hostId ?? view.active.agent?.hostId;
    const canCreate = (host: string) => hosts.some((h) => h.serverId === host && h.status === "online");
    const createHost = WEB && !flat && chats.length
      ? (activeHost && chats.some((chat) => chat.hostId === activeHost) && canCreate(activeHost)
        ? activeHost : chats.find((chat) => canCreate(chat.hostId))?.hostId)
      : undefined;
    if (flat && id && !chats.length && ![...listedProjects].some((key) => byKey.get(key)?.hostId === id)) return null;
    const withSubProjects = (keys: readonly string[]) =>
      keys.flatMap((key) => [key, ...(tree.children.get(key) ?? [])]);
    const visible = (key: string) => !filtering || hits.has(key) ||
      tree.children.get(key)?.some((child) => hits.has(child));
    const keys = tree.ungrouped.filter(visible);
    const membersOf = (groupId: string) => refsOf((tree.groups.get(groupId) ?? []).filter(visible));
    const visibleGroups = groups.filter((group) =>
      membersOf(group.id).length || (!filtering && (!id || (!group.projects.length && id === hostIds[0]))));
    if (filtering && !chats.length && !visibleGroups.length && !keys.length) return null;
    const hostKey = `h:${id}`;
    const hostColor = (id && decorationColors(decorations.get("hosts", id), view.theme).icon)
      ?? entityDefaultColor("hosts", look, view.theme)!;
    const projectBlock = (reference: ProjectRef, groupId: string | null, nested = false): ReactNode => {
      const children = nested
        ? []
        : refsOf((tree.children.get(reference.key) ?? []).filter(visible));
      return (
        <ProjectBlock
          key={reference.key}
          reference={reference}
          groupId={groupId}
          nested={nested}
          subProjects={children.map((child) => child.key)}
          collapsed={collapsed.has(`p:${reference.key}`)}
          dragging={draggingKey === reference.key}
          matches={filtering ? workspaceProjects : undefined}
          pinnedCount={pinnedCountByProject.get(reference.key) ?? 0}
          view={view}
          onToggle={toggleProject}
          onMenu={openProjectMenu}
          renameFrom={renamingProject?.key === reference.key ? renamingProject.name : null}
          onRename={renameProject}
          onCancelRename={cancelProjectRename}
          renderWorkspace={renderWorkspace}
        >
          {children.map((child) => projectBlock(child, groupId, true))}
        </ProjectBlock>
      );
    };

    return (
      <View key={hostKey}>
        {id && <View style={styles.header}>
          <Pressable accessibilityRole="button" accessibilityLabel={hostLabel(id)}
            accessibilityState={{ expanded: !collapsed.has(hostKey) }}
            onPress={() => toggle(hostKey)}
            style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 6, minHeight: look.header }}>
            <Icon name={collapsed.has(hostKey) ? "ChevronRight" : "ChevronDown"} size={look.icon} color={hostColor} />
            {look.showIcons && <Icon name="Server" size={look.icon} color={hostColor} />}
            <Text numberOfLines={1} style={[styles.groupName, { color: hostColor }]}>{hostLabel(id)}</Text>
          </Pressable>
          <HostColorButton name={hostLabel(id)} theme={view.theme} size={look.icon}
            onPress={() => decorations.open({ kind: "hosts", key: id, name: hostLabel(id) })} />
        </View>}
        {(!id || !collapsed.has(hostKey)) && <View style={{ paddingLeft: id ? 10 : 0 }}>
          {flat ? <WorkspaceList view={view} host={id} matches={workspaceProjects} render={renderWorkspace} /> : <>
          {chats.length > 0 && <View>
            <View style={{ flexDirection: "row", alignItems: "center" }}>
              <Pressable accessibilityRole="button" accessibilityLabel={t("sidebar.noProject")}
                accessibilityState={{ expanded: !folded }} onPress={() => toggle(chatKey)} style={[styles.header, { flex: 1 }]}>
                {folded && chats.some((chat) => chat.key === view.active.workspace?.key) &&
                  <ActiveFill theme={view.theme} folded inset={4} />}
                <Icon name={folded ? "ChevronRight" : "ChevronDown"} size={look.icon - 1} color={view.theme.colors.foregroundMuted} />
                {look.showIcons && <Icon name="FolderMinus" size={look.icon} color={view.theme.colors.foregroundMuted} />}
                <Text numberOfLines={1} style={[styles.groupName, { color: view.theme.colors.foregroundMuted }]}>{t("sidebar.noProject")}</Text>
                <Text style={styles.detail}>{chats.length}</Text>
              </Pressable>
              {createHost && <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("sidebar.newProjectlessChat", { host: hostLabel(createHost) })}
                style={{ padding: view.layout.compact ? 10 : 7, marginRight: 4 }}
                onPress={() => {
                  try {
                    openProjectlessChat(createHost);
                    view.dismiss();
                  } catch {
                    toast.error(t("sidebar.newChatFailed"));
                  }
                }}>
                <Icon name="Plus" size={look.icon} color={view.theme.colors.foregroundMuted} />
              </Pressable>}
            </View>
            {!folded && chats.map((chat, index) => renderWorkspace(chat, look.projectIndent, index))}
          </View>}
          {!filtering && !id && groups.length === 0 && !chats.length ? (
            <View style={{ paddingHorizontal: 12, paddingTop: 10 }}>
              <Text style={styles.detail}>{t("sidebar.emptyHint")}</Text>
            </View>
          ) : null}

          {visibleGroups.map((group, index) => {
            const members = membersOf(group.id);
            const folded = collapsed.has(`g:${group.id}`);
            return (
              <Fragment key={group.id}>
                {index > 0 || pinned.length || chats.length ? <View style={{ height: look.groupGap }} /> : null}
                <GroupHeader
                  slotPrefix={id ? hostKey : ""}
                  group={group}
                  matches={filtering ? workspaceProjects : undefined}
                  statusKeys={withSubProjects(members.map((reference) => reference.key))}
                  count={members.length}
                  collapsed={folded}
                  renaming={renamingId === group.id && renameHost === id}
                  dragging={draggingKey === group.id}
                  view={view}
                  onToggle={toggleGroup}
                  onStartRename={(key) => { setRenameHost(id); setRenamingId(key); }}
                  onRename={rename}
                  onCancelRename={cancelRename}
                  onDelete={requestDelete}
                />
                {folded ? null : members.length ? (
                  members.map((reference) => projectBlock(reference, group.id))
                ) : (
                  <EmptyGroupRow groupId={group.id} view={view} />
                )}
              </Fragment>
            );
          })}

          {keys.length || (!filtering && !id) ? (
            <View style={{ marginTop: visibleGroups.length || pinned.length || chats.length ? look.groupGap : 0 }}>
              <UngroupedHeader projects={withSubProjects(keys)} count={keys.length}
                collapsed={collapsed.has(foldKey)} view={view} onToggle={() => toggle(foldKey)}
                hostId={id} matches={filtering ? workspaceProjects : undefined} />
              {!collapsed.has(foldKey) && refsOf(keys).map((reference) => projectBlock(reference, null))}
            </View>
          ) : null}
        </>}
        </View>}
      </View>
    );
  });

  return (
    <DecorationsContext.Provider value={decorations}>
      <DragProvider value={drag.controller}>
        <View style={{ flex: 1 }}>
          <ToolbarRow
            view={view}
            allFolded={allFolded}
            onFoldAll={foldableKeys.length ? foldAll : undefined}
            mode={view.mode}
            select={view.select}
            onCreateGroup={() => { if (byRelation || flat || filtered) view.prepareGroup(); setQuery(""); createGroup(); }}
          />
          {look.showSearch && <View style={{ flexDirection: "row", alignItems: "center", margin: 8,
            paddingHorizontal: 8, borderRadius: 8, backgroundColor: view.theme.colors.surface2 }}>
            <Icon name="Search" size={14} color={view.theme.colors.foregroundMuted} />
            <TextInput accessibilityLabel={t("sidebar.search")} placeholder={t("sidebar.search")}
              placeholderTextColor={view.theme.colors.foregroundMuted} autoCapitalize="none" autoCorrect={false}
              style={{ flex: 1, padding: 7, color: view.theme.colors.foreground, fontSize: look.text }}
              value={query} onChangeText={(text) => { setQuery(text); setSearchFolds([]); }} />
            {!!query && <Pressable accessibilityLabel={t("sidebar.clearSearch")} accessibilityRole="button"
              hitSlop={6} onPress={() => setQuery("")}>
              <Icon name="X" size={15} color={view.theme.colors.foregroundMuted} />
            </Pressable>}
          </View>}
          {filtered && <Pressable accessibilityRole="button" accessibilityLabel={t("display.clearFilters")}
            style={{ padding: 8 }} onPress={view.clearFilters}>
            <Text style={[styles.detail, { color: view.theme.colors.accent }]}>{t("display.clearFilters")}</Text>
          </Pressable>}
          {filtering && !pinned.length && (byRelation ? !relationships.agents.size : !hits.size) && <Text style={styles.detail}>{t("sidebar.noResults")}</Text>}
          <View
            ref={viewportRef}
            {...drag.surfaceHandlers}
            onLayout={(event) => onViewportHeight(event.nativeEvent.layout.height)}
            style={{ flex: 1 }}
          >
            <ScrollView
              ref={scrollRef}
              scrollEnabled={!drag.scrollLocked}
              scrollEventThrottle={16}
              onScroll={(event) => {
                const y = event.nativeEvent.contentOffset.y;
                drag.controller.onScroll(y);
                onRailScroll(y);
              }}
              onContentSizeChange={(width, height) => {
                drag.controller.onContentHeight(height);
                if (width > 0 && height > 0) refresh();
              }}
              contentContainerStyle={{ paddingBottom: 24 }}
            >
              <View
                ref={contentRef}
                collapsable={false}
                onLayout={(event) => {
                  const rect = event?.nativeEvent?.layout;
                  if (rect) onContentLayout(rect.width, rect.height);
                  else refresh();
                }}
                style={gutterExtra ? { paddingLeft: gutterExtra } : undefined}
              >
                {pinned.length > 0 && (
                  <LookContext.Provider value={pinnedLook}>
                    <SectionHeader title={t("sidebar.pinned")} decorationKey="pinned" fallbackIcon="Pin"
                      count={pinned.length} collapsed={pinsFolded} view={view} onToggle={() => toggle("pinned")}
                      holdsActive={pinsFolded && pinnedKeys.has(view.active.workspace?.key ?? "")} />
                    {!pinsFolded && pinned.map((reference, index) => byRelation
                      ? <WorkspaceRow key={reference.key} reference={reference} indent={18} view={view}
                          onMenu={openWorkspaceMenu} showProject={look.showProjectName ?? true} />
                      : renderWorkspace(reference, 18, index, true))}
                  </LookContext.Provider>
                )}
                {byRelation ? <RelationshipsList sidebar={sidebar} pinnedKeys={pinnedKeys} /> : trees}
                <LiveRelationshipRail
                  rails={rails}
                  laneCount={laneCount}
                  model={relationships}
                  activeAgentKey={activeAgentKey}
                  hoverStore={hoverStore}
                  theme={view.theme}
                />
              </View>
              {drag.hit ? <DropIndicator hit={drag.hit} theme={view.theme} /> : null}
            </ScrollView>
            {drag.subject ? (
              <Ghost
                subject={drag.subject}
                reference={drag.subject.kind === "project" ? byKey.get(drag.subject.key) : undefined}
                y={drag.ghostY}
                theme={view.theme}
              />
            ) : null}
          </View>
        </View>

        {dialog?.kind === "project" ? (
          <ProjectMenuDialog
            reference={dialog.reference}
            groups={groups}
            parents={parents}
            parentChoices={parentChoices(dialog.reference)}
            theme={view.theme}
            onChooseGroup={(groupId) => chooseGroup(dialog.reference, groupId)}
            onChooseParent={(parentKey) => chooseParent(dialog.reference, parentKey)}
            onUnnest={() => unnest(dialog.reference)}
            onNewWorkspace={() => {
              setDialog(null);
              view.navigation.openProject(dialog.reference);
            }}
            onOpenSettings={WEB ? () => openProjectSettings(dialog.reference) : undefined}
            rename={
              pluginHost === undefined
                ? "checking"
                : pluginHost !== null && pluginHost !== dialog.reference.hostId
                  ? "otherHost"
                  : "available"
            }
            onRename={(name) => startProjectRename(dialog.reference, name)}
            onDecorate={(name) =>
              setDialog({ kind: "decorate", target: { kind: "projects", key: dialog.reference.key, name } })
            }
            onRemove={() => setDialog({ kind: "remove-project", reference: dialog.reference })}
            onClose={closeDialog}
          />
        ) : null}
        {dialog?.kind === "remove-project" ? (
          <RemoveProjectDialog
            reference={dialog.reference}
            theme={view.theme}
            busy={removing}
            onConfirm={(workspaceKeys) => void confirmRemoveProject(dialog.reference, workspaceKeys)}
            onClose={closeDialog}
          />
        ) : null}
        {dialog?.kind === "workspace" ? (
          <WorkspaceMenuDialog
            reference={dialog.reference}
            theme={view.theme}
            onDecorate={(name) =>
              setDialog({ kind: "decorate", target: { kind: "workspaces", key: dialog.reference.key, name } })
            }
            onArchived={() => {
              void withoutDecorations([["workspaces", [dialog.reference.key]]]);
            }}
            onClose={closeDialog}
          />
        ) : null}
        {dialog?.kind === "decorate" ? (
          <DecorateDialog
            target={dialog.target}
            initial={decorations.get(dialog.target.kind, dialog.target.key)}
            theme={view.theme}
            onSave={(decoration) => {
              const target = dialog.target;
              setDialog(null);
              void withDecoration(target.kind, target.key, decoration);
            }}
            onClose={closeDialog}
          />
        ) : null}
        {dialog?.kind === "delete-group" ? (
          <DeleteGroupDialog
            group={dialog.group}
            theme={view.theme}
            onConfirm={() => {
              const id = dialog.group.id;
              setDialog(null);
              void deleteGroup(id, true);
            }}
            onClose={closeDialog}
          />
        ) : null}
      </DragProvider>
    </DecorationsContext.Provider>
  );
}
