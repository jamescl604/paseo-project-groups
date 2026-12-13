import { useHosts, useProject, useProjects, useWorkspaces, type ProjectRef, useSettings, type PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { Icon, Modal, useToast } from "@getpaseo/plugin/client/ui";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Modal as NativeModal, Pressable, ScrollView, Text, View, useWindowDimensions } from "react-native";
import {
  appearanceDocument,
  type SidebarMode, sidebarMode, modeSettings,
  WORKSPACE_SORTS,
  WORKSPACE_TITLES,
  type AppearanceValues,
  type RowTrailing,
} from "../shared/settings";
import { decorationColors, entityDefaultColor, HostColorButton, useDecorations, type Decorations } from "./decor";
import { useT } from "./i18n";
import { useLook, useViewActions } from "./look";
import { useSettingsSaver } from "./save";

type Theme = PluginSidebarViewProps["theme"];
type FilterPage = "host" | "project" | "labels";
type Page = FilterPage | "view" | "grouping" | "root" | "sort" | "title" | "show";
type Anchor = { x: number; y: number; width: number; height: number };

/** The app's display menu width. */
const MENU_WIDTH = 232;
const SCREEN_EDGE = 8;

/**
 * The app's display preferences menu: a dropdown under the button on wide layouts, a sheet on
 * compact ones. Settings… opens the full appearance screen.
 */
export function DisplayMenuButton({ view }: { view: PluginSidebarViewProps }) {
  const t = useT();
  const look = useLook();
  // Read here: the compact sheet renders outside the plugin's tree, where context falls back to its default.
  const decorations = useDecorations();
  const { openAppearanceSettings, selectDefault } = useViewActions();
  const triggerRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const [open, setOpen] = useState(false);
  const compact = view.layout.compact;
  const close = useCallback(() => setOpen(false), []);
  const show = () => {
    if (compact) {
      setOpen(true);
      return;
    }
    triggerRef.current?.measureInWindow((x, y, width, height) => {
      setAnchor({ x, y, width, height });
      setOpen(true);
    });
  };

  return (
    <>
      <Pressable
        ref={triggerRef}
        accessibilityRole="button"
        accessibilityLabel={t("display.trigger")}
        hitSlop={4}
        onPress={show}
        style={{ padding: 6, marginRight: 6, borderRadius: 6 }}
      >
        <Icon name="Settings2" size={look.icon} color={view.theme.colors.foregroundMuted} />
      </Pressable>
      {open && compact ? (
        <Modal title={t("display.heading")} open onOpenChange={(next) => (next ? undefined : close())}>
          <Modal.Content contentContainerStyle={{ padding: 8, gap: 0 }}>
            <DisplayMenu decorations={decorations} theme={view.theme} compact onClose={close} onOpenSettings={openAppearanceSettings} selectDefault={selectDefault} />
          </Modal.Content>
        </Modal>
      ) : null}
      {open && !compact && anchor ? (
        <Dropdown anchor={anchor} theme={view.theme} onClose={close}>
          <DisplayMenu decorations={decorations} theme={view.theme} compact={false} onClose={close} onOpenSettings={openAppearanceSettings} selectDefault={selectDefault} />
        </Dropdown>
      ) : null}
    </>
  );
}

export function ViewMenu({ view, mode, select }: {
  view: PluginSidebarViewProps;
  mode: SidebarMode;
  select: (mode: SidebarMode) => void;
}) {
  const t = useT();
  const look = useLook();
  const { theme, layout } = view;
  const trigger = useRef<View>(null);
  const [anchor, setAnchor] = useState<Anchor | null>(null);
  const close = () => setAnchor(null);
  const labels = {
    project: t("relation.projects"),
    relation: t("relation.relationships"),
    host: t("sidebar.hostView"),
  };
  const options = (["project", "relation", "host"] as const).map((key) => (
    <Pressable key={key} accessibilityRole="button" accessibilityLabel={labels[key]}
      accessibilityState={{ selected: key === mode }}
      onPress={() => { close(); if (key !== mode) select(key); }}
      style={({ pressed }) => ({
        flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 10,
        minHeight: layout.compact ? 44 : 34, borderRadius: 6,
        backgroundColor: pressed || key === mode ? theme.colors.surface2 : undefined,
      })}>
      {look.showIcons && <Icon name={key === "host" ? "Server" : key === "project" ? "Folder" : "GitFork"}
        size={15} color={theme.colors.foregroundMuted} />}
      <Text style={{ flex: 1, color: theme.colors.foreground, fontSize: 13 }}>{labels[key]}</Text>
      {key === mode && <Icon name="Check" size={15} color={theme.colors.accent} />}
    </Pressable>
  ));
  return (
    <>
      <Pressable ref={trigger} accessibilityRole="button" accessibilityLabel={t("sidebar.viewMenu")}
        accessibilityValue={{ text: labels[mode] }} accessibilityState={{ expanded: !!anchor }}
        onPress={() => {
          const measure = trigger.current;
          if (layout.compact || !measure?.measureInWindow) {
            setAnchor({ x: 0, y: 0, width: MENU_WIDTH, height: 0 });
          } else {
            measure.measureInWindow((x, y, width, height) => setAnchor({ x, y, width, height }));
          }
        }}
        style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1, marginRight: 4,
          borderWidth: 1, borderColor: theme.colors.border, borderRadius: 6, paddingHorizontal: 9,
          minHeight: layout.compact ? 36 : 28, backgroundColor: theme.colors.surface1 }}>
        <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: look.small, color: theme.colors.foreground }}>
          {labels[mode]}
        </Text>
        <Icon name="ChevronDown" size={look.small} color={theme.colors.foregroundMuted} />
      </Pressable>
      {anchor && (layout.compact ? (
        <Modal title={t("sidebar.viewMenu")} open onOpenChange={(open) => { if (!open) close(); }}>
          <Modal.Content contentContainerStyle={{ padding: 8, gap: 2 }}>{options}</Modal.Content>
        </Modal>
      ) : (
        <Dropdown anchor={anchor} theme={theme} onClose={close}>{options}</Dropdown>
      ))}
    </>
  );
}

function Dropdown({
  anchor,
  theme,
  onClose,
  children,
}: {
  anchor: Anchor;
  theme: Theme;
  onClose: () => void;
  children: ReactNode;
}) {
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  // Right edges line up, like the app's menu under its button at the sidebar's right edge.
  const left = Math.max(
    SCREEN_EDGE,
    Math.min(anchor.x + anchor.width - MENU_WIDTH, screenWidth - MENU_WIDTH - SCREEN_EDGE),
  );
  const top = anchor.y + anchor.height + 4;
  return (
    <NativeModal transparent visible animationType="none" onRequestClose={onClose}>
      <Pressable
        accessible={false}
        onPress={onClose}
        style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0 }}
      />
      <View
        style={{
          position: "absolute",
          top,
          left,
          width: MENU_WIDTH,
          maxHeight: Math.max(0, screenHeight - top - SCREEN_EDGE),
          padding: 4,
          borderRadius: 8,
          borderWidth: 1,
          borderColor: theme.colors.border,
          backgroundColor: theme.colors.surface1,
          shadowColor: "#000",
          shadowOpacity: 0.25,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 8,
        }}
      >
        <ScrollView bounces={false} showsVerticalScrollIndicator={false}>
          {children}
        </ScrollView>
      </View>
    </NativeModal>
  );
}

const filterFields = { host: "hostFilter", project: "projectFilter", labels: "labelFilter" } as const;

function ProjectFilterRow({ reference, host, ...row }: {
  reference: ProjectRef; host?: string; checked: boolean; theme: Theme; compact: boolean; onPress: () => void;
}) {
  const name = useProject(reference, (item) => item.displayName) ?? reference.id;
  return <Item {...row} icon="Folder" label={host ? `${name} · ${host}` : name} />;
}

// Query choices only while the filter page is open. Keep the list independent of active filters.
function FilterChoices({ page, values, update, decorations, onClose, ...row }: {
  decorations: Decorations; onClose: () => void;
  page: FilterPage; values: AppearanceValues; update: (patch: Partial<AppearanceValues>) => void;
  theme: Theme; compact: boolean;
}) {
  const t = useT();
  const look = useLook();
  const hosts = useHosts();
  const projects = useProjects({ orderBy: "displayName" });
  const labels = useWorkspaces({ groupBy: (item) => item.labels ?? [] });
  const field = filterFields[page];
  const selected = values[field];
  const choice = (key: string) => ({
    checked: selected.includes(key),
    onPress: () => update({ [field]: selected.includes(key) ? selected.filter((id) => id !== key) : [...selected, key] }),
  });
  const all = page === "host" ? t("display.allHosts") : page === "project" ? t("display.allProjects") : t("display.allLabels");
  return <>
    <Item {...row} label={all} checked={!selected.length} onPress={() => update({ [field]: [] })} />
    <Separator theme={row.theme} />
    {page === "host" && hosts.map(({ serverId, label }) => {
      const name = label || serverId;
      const color = decorationColors(decorations.get("hosts", serverId), row.theme).icon
        ?? entityDefaultColor("hosts", look, row.theme)!;
      return (
        <View key={serverId} style={{ flexDirection: "row", alignItems: "center" }}>
          <View style={{ flex: 1 }}>
            <Item {...row} {...choice(serverId)} label={name} icon={values.showIcons ? "Server" : undefined} tint={color} />
          </View>
          <HostColorButton theme={row.theme} name={name} onPress={() => {
            onClose();
            decorations.open({ kind: "hosts", key: serverId, name });
          }} />
        </View>
      );
    })}
    {page === "project" && projects.map((project) => (
      <ProjectFilterRow key={project.key} reference={project} {...row} {...choice(project.key)}
        host={hosts.length > 1 ? hosts.find((host) => host.serverId === project.hostId)?.label : undefined} />
    ))}
    {page === "labels" && <>
      {Array.from(new Set([...labels.map((group) => group.key), ...selected])).filter(Boolean).sort().map((label) => (
        <Item key={label} {...row} {...choice(label)} label={label} icon="Tag" />
      ))}
      <Item {...row} {...choice("")} label={t("display.unlabelled")} icon="Circle" />
    </>}
  </>;
}

function DisplayMenu({
  decorations,
  theme,
  compact,
  onClose,
  onOpenSettings,
  selectDefault,
}: {
  theme: Theme;
  compact: boolean;
  onClose: () => void;
  decorations: Decorations;
  onOpenSettings: () => void;
  selectDefault?: () => Promise<void>;
}) {
  const t = useT();
  const toast = useToast();
  const settings = useSettings(appearanceDocument);
  const saver = useSettingsSaver(settings);
  const [page, setPage] = useState<Page>("root");
  // Shows each change at once and lets a second quick change build on the first one.
  const [pending, setPending] = useState<AppearanceValues | null>(null);
  const revision = settings.status === "ready" ? settings.revision : null;
  useEffect(() => {
    if (!saver.busy()) setPending(null);
  }, [revision, saver]);

  const row = { theme, compact };
  const openSettings = (
    <Item
      {...row}
      label={t("display.settings")}
      onPress={() => {
        onClose();
        onOpenSettings();
      }}
    />
  );
  if (settings.status !== "ready") return openSettings;

  const values = pending ?? settings.values;
  const update = (patch: Partial<AppearanceValues>) => {
    const next = { ...values, ...patch };
    setPending(next);
    void saver.save(next).then((saved) => {
      if (!saved) setPending(null);
    });
  };
  const trailing: RowTrailing = values.rowTrailing ?? (values.showDiffStats ? "diff" : "none");
  /** Picking the choice already showing empties the slot, like the app. */
  const toggleTrailing = (choice: RowTrailing) =>
    update({ rowTrailing: trailing === choice ? "none" : choice });
  // A page is titled with its name and goes back to the root, like the app's.
  const back = (
    <Item
      {...row}
      label={page === "root" ? "" : t(`display.${page}`)}
      icon="ChevronLeft"
      onPress={() => setPage("root")}
    />
  );

  const mode = sidebarMode(values);
  const modes = { project: t("relation.projects"), relation: t("relation.relationships"), host: t("sidebar.hostView") };
  if (page === "view") {
    return <>{back}
      {(["project", "relation", "host"] as const).map((key) => (
        <Item key={key} {...row} label={modes[key]} checked={mode === key}
          onPress={() => { update(modeSettings(key)); onClose(); }} />
      ))}
      {selectDefault && <>
        <Separator theme={theme} />
        <Item {...row} label={t("display.defaultView")} onPress={() => {
          onClose();
          void selectDefault().catch(() => toast.error(t("display.switchError")));
        }} />
      </>}
    </>;
  }
  if (page === "grouping") {
    return <>{back}
      {(["project", "status", "none"] as const).map((grouping) => (
        <Item key={grouping} {...row} label={t(`display.${grouping}`)} checked={values.grouping === grouping}
          onPress={() => { update({ grouping }); onClose(); }} />
      ))}
    </>;
  }
  if (page === "project" || page === "host" || page === "labels") {
    return <>{back}<FilterChoices decorations={decorations} onClose={onClose} page={page} values={values} update={update} {...row} /></>;
  }
  if (page === "sort") {
    return (
      <>
        {back}
        {WORKSPACE_SORTS.map((sort) => (
          <Item
            key={sort}
            {...row}
            label={t(`settings.workspaceSorts.${sort}`)}
            checked={values.workspaceSort === sort}
            onPress={() => {
              update({ workspaceSort: sort });
              onClose();
            }}
          />
        ))}
      </>
    );
  }
  if (page === "title") {
    return (
      <>
        {back}
        {WORKSPACE_TITLES.map((title) => (
          <Item
            key={title}
            {...row}
            label={t(`settings.workspaceTitles.${title}`)}
            checked={values.workspaceTitle === title}
            onPress={() => {
              update({ workspaceTitle: title });
              onClose();
            }}
          />
        ))}
      </>
    );
  }
  if (page === "show") {
    return (
      <>
        {back}
        <Item {...row} label={t("display.project")} icon="Folder"
          checked={values.showProjectName ?? (mode === "relation" || values.grouping !== "project")}
          onPress={() => update({ showProjectName: !(values.showProjectName ?? (mode === "relation" || values.grouping !== "project")) })} />
        {mode !== "host" && <Item {...row} label={t("display.host")} icon={values.showIcons ? "Server" : undefined}
          checked={values.showHostTags} onPress={() => update({ showHostTags: !values.showHostTags })} />}
        <Separator theme={theme} />
        <Item
          {...row}
          label={t("display.branch")}
          icon="GitBranch"
          checked={values.showBranch}
          onPress={() => update({ showBranch: !values.showBranch })}
        />
        <Item
          {...row}
          label={t("display.labels")}
          icon="Tag"
          checked={values.showLabels}
          onPress={() => update({ showLabels: !values.showLabels })}
        />
        <Separator theme={theme} />
        <Item
          {...row}
          label={t("display.diff")}
          icon="Diff"
          checked={trailing === "diff"}
          onPress={() => toggleTrailing("diff")}
        />
        <Item
          {...row}
          label={t("display.timestamp")}
          icon="Clock"
          checked={trailing === "timestamp"}
          onPress={() => toggleTrailing("timestamp")}
        />
      </>
    );
  }
  return (
    <>
      <Item {...row} label={t("display.view")} value={modes[mode]} onPress={() => setPage("view")} />
      {mode !== "relation" && <Item {...row} label={t("display.grouping")}
        value={t(`display.${values.grouping}`)} onPress={() => setPage("grouping")} />}
      <Item
        {...row}
        label={t("display.sort")}
        value={t(`settings.workspaceSorts.${values.workspaceSort}`)}
        onPress={() => setPage("sort")}
      />
      <Item
        {...row}
        label={t("display.title")}
        value={t(`settings.workspaceTitles.${values.workspaceTitle}`)}
        onPress={() => setPage("title")}
      />
      <Item {...row} label={t("display.show")} value="" onPress={() => setPage("show")} />
      <Separator theme={theme} />
      {(["host", "project", "labels"] as const).map((key) => (
        <Item key={key} {...row} label={t(`display.${key}`)}
          value={String(values[filterFields[key]].length || "")} onPress={() => setPage(key)} />
      ))}
      <Separator theme={theme} />
      <Item
        {...row}
        label={t("display.showBackground")}
        checked={values.showBackground}
        onPress={() => update({ showBackground: !values.showBackground })}
      />
      <Separator theme={theme} />
      {openSettings}
    </>
  );
}

/**
 * One menu row. `value` makes it open a page: the current value sits left of a chevron.
 * `checked` draws the app's trailing check.
 */
function Item({
  label,
  theme,
  compact,
  onPress,
  icon,
  tint,
  value,
  checked,
}: {
  label: string;
  theme: Theme;
  compact: boolean;
  onPress: () => void;
  icon?: string;
  tint?: string;
  value?: string;
  checked?: boolean;
}) {
  const [hovered, setHovered] = useState(false);
  const muted = theme.colors.foregroundMuted;
  return (
    <Pressable
      accessibilityRole={checked === undefined ? "button" : "checkbox"}
      accessibilityLabel={label}
      accessibilityState={checked === undefined ? undefined : { checked }}
      aria-checked={checked}
      onPress={onPress}
      onHoverIn={() => setHovered(true)}
      onHoverOut={() => setHovered(false)}
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        minHeight: compact ? 40 : 28,
        paddingHorizontal: 8,
        borderRadius: 6,
        backgroundColor: hovered ? theme.colors.surface2 : undefined,
      }}
    >
      {icon ? <Icon name={icon} size={14} color={tint ?? muted} /> : null}
      <Text numberOfLines={1} style={{ flex: 1, color: tint ?? theme.colors.foreground, fontSize: 13 }}>
        {label}
      </Text>
      {value ? (
        <Text numberOfLines={1} style={{ color: muted, fontSize: 13, flexShrink: 1 }}>
          {value}
        </Text>
      ) : null}
      {value !== undefined ? <Icon name="ChevronRight" size={14} color={muted} /> : null}
      {checked ? <Icon name="Check" size={16} color={muted} /> : null}
    </Pressable>
  );
}

function Separator({ theme }: { theme: Theme }) {
  return <View style={{ height: 1, marginVertical: 4, marginHorizontal: 4, backgroundColor: theme.colors.border }} />;
}
