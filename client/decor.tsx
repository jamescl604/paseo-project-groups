import type { PluginSidebarViewProps } from "@getpaseo/plugin/client";
import { Icon, Modal, ScrollView, TextInput } from "@getpaseo/plugin/client/ui";
import { createContext, useContext, useState, type ReactNode } from "react";
import { Pressable, Text, View } from "react-native";
import type { Decoration, DecorationKind, DecorationsValues } from "../shared/settings";
import { useLook, type Look } from "./look";
import { useT } from "./i18n";
import { searchIcons } from "./lucide-names";
import { firstGraphemes } from "./text";

type Theme = PluginSidebarViewProps["theme"];

/** Shared presets for the editors and appearance settings. */
export const PALETTE = [
  { color: "#E5484D", name: "red" },
  { color: "#F76B15", name: "orange" },
  { color: "#D6A100", name: "yellow" },
  { color: "#30A46C", name: "green" },
  { color: "#12A594", name: "teal" },
  { color: "#0090FF", name: "blue" },
  { color: "#3E63DD", name: "indigo" },
  { color: "#8E4EC6", name: "purple" },
  { color: "#D6409F", name: "pink" },
  { color: "#AD7F58", name: "brown" },
  { color: "#8B8D98", name: "gray" },
  { color: "#000000", name: "black" },
  { color: "#FFFFFF", name: "white" },
] as const;

/**
 * Lucide names offered in the picker: development first, then everyday ones. Search reaches the
 * rest; any emoji works as well.
 */
export const ICONS: readonly string[] = [
  "Folder", "FolderGit2", "Code", "CodeXml", "Braces", "Terminal", "SquareTerminal", "FileCode",
  "FileBraces", "GitBranch", "GitPullRequest", "GitMerge", "Bug", "TestTube", "FlaskConical",
  "Wrench", "Settings", "Cpu", "Server", "Database", "Cloud", "Container", "Boxes", "Package",
  "Blocks", "Puzzle", "Plug", "Webhook", "Workflow", "Network", "Globe", "AppWindow",
  "LayoutDashboard", "Smartphone", "Monitor", "Laptop", "Bot", "Brain", "Sparkles", "Atom", "Gem",
  "Coffee", "Rocket", "Shield", "KeyRound", "Lock", "ChartLine", "Activity", "Gauge", "BookOpen",
  "FileText", "NotebookPen",
  "PenTool", "Palette", "Briefcase", "BuildingComplex", "House", "Users", "Heart", "Star", "Zap",
  "GraduationCap", "Gamepad2", "Music", "Camera", "Leaf", "Anchor", "WavesHorizontal", "Flag", "Lightbulb",
];

/** Five rows of 36px icon cells with 4px gaps, so typing a search never resizes the dialog. */
const ICON_GRID_HEIGHT = 5 * 36 + 4 * 4;

export const EMPTY_DECORATION: Decoration = { color: null, icon: null };

export function isEmptyDecoration(decoration: Decoration): boolean {
  return !decoration.matchAccent && !decoration.nameColor && decoration.color === null && decoration.icon === null;
}

/** Draws a stored icon (`lucide:` or `emoji:`), else the fallback Lucide icon, else nothing. */
export function DecorIcon({
  icon,
  fallback,
  color,
  size,
}: {
  icon: string | null;
  fallback: string | null;
  color: string;
  size: number;
}) {
  if (icon?.startsWith("emoji:")) {
    return (
      <Text
        selectable={false}
        // Older versions stored up to 8 characters; keep those on one line instead of wrapping.
        numberOfLines={1}
        style={{ fontSize: size - 1, lineHeight: size + 3, width: size + 2, textAlign: "center" }}
      >
        {icon.slice("emoji:".length)}
      </Text>
    );
  }
  const name = icon?.startsWith("lucide:") ? icon.slice("lucide:".length) : fallback;
  return name ? <Icon name={name} size={size} color={color} /> : null;
}

export interface DecorateTarget {
  kind: DecorationKind;
  key: string;
  name: string;
}

export interface Decorations {
  values: DecorationsValues;
  get(kind: DecorationKind, key: string): Decoration;
  open(target: DecorateTarget): void;
}

const EMPTY_VALUES: DecorationsValues = { hosts: {}, groups: {}, projects: {}, workspaces: {} };

export const DecorationsContext = createContext<Decorations>({
  values: EMPTY_VALUES,
  get: () => EMPTY_DECORATION,
  open: () => {},
});
export const useDecorations = () => useContext(DecorationsContext);

export function HostColorButton({ name, theme, onPress, size = 14 }: {
  name: string; theme: Theme; onPress: () => void; size?: number;
}) {
  const t = useT();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={t("decorate.hostColor", { name })}
      onPress={onPress} style={{ padding: 6 }}>
      <Icon name="Palette" size={size} color={theme.colors.foregroundMuted} />
    </Pressable>
  );
}

export function Swatch({
  color,
  label,
  selected,
  theme,
  onPress,
}: {
  color: string | null;
  label: string;
  selected: boolean;
  theme: Theme;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      hitSlop={2}
      style={{
        width: 30,
        height: 30,
        borderRadius: 15,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 2,
        borderColor: selected ? theme.colors.foreground : "transparent",
      }}
    >
      <View
        style={{
          width: 22,
          height: 22,
          borderRadius: 11,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: color ?? "transparent",
          borderWidth: !color || color === "#000000" || color === "#FFFFFF" ? 1 : 0,
          borderColor: theme.colors.border,
        }}
      >
        {color ? null : <Icon name="Ban" size={13} color={theme.colors.foregroundMuted} />}
      </View>
    </Pressable>
  );
}

function IconCell({
  label,
  selected,
  theme,
  onPress,
  children,
}: {
  label: string;
  selected: boolean;
  theme: Theme;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected }}
      onPress={onPress}
      style={{
        width: 36,
        height: 36,
        borderRadius: 8,
        alignItems: "center",
        justifyContent: "center",
        borderWidth: 1.5,
        borderColor: selected ? theme.colors.accent : "transparent",
        backgroundColor: selected ? theme.colors.surface2 : undefined,
      }}
    >
      {children}
    </Pressable>
  );
}

export function entityDefaultColor(kind: DecorationKind, look: Look, theme: Theme): string | null {
  switch (kind) {
    case "hosts": return look.entityColors.host ?? theme.colors.accent;
    case "groups": return look.entityColors.group;
    case "projects": return look.entityColors.project;
    case "workspaces": return look.entityColors.workspace;
  }
}

export function decorationColors(item: Decoration, theme: Theme) {
  const icon = item.matchAccent ? theme.colors.accent : item.color;
  const name = item.nameColor === "accent" ? theme.colors.accent : item.nameColor ?? icon;
  return { icon, name };
}

// HSV around the circle, saturation from center to edge.
export function wheelColor(hue: number, saturation: number, brightness: number) {
  const channel = (offset: number) => {
    const k = (offset + hue * 6) % 6;
    const value = brightness * (1 - saturation * Math.max(0, Math.min(k, 4 - k, 1)));
    return Math.round(value * 255).toString(16).padStart(2, "0").toUpperCase();
  };
  return "#" + channel(5) + channel(3) + channel(1);
}

const WHEEL_SIZE = 152;

type WheelPress = {
  nativeEvent: {
    locationX?: number; locationY?: number;
    clientX?: number; clientY?: number;
    offsetX?: number; offsetY?: number;
  };
  currentTarget?: unknown;
};

function wheelPosition({ nativeEvent, currentTarget }: WheelPress) {
  const { clientX, clientY, locationX, locationY, offsetX, offsetY } = nativeEvent;
  // Web presses are viewport-relative. Measure the wheel itself, even when a child was hit.
  const target = currentTarget as { getBoundingClientRect?(): {
    left: number; top: number; width: number; height: number;
  } } | null;
  const rect = target?.getBoundingClientRect?.();
  if (rect && rect.width > 0 && rect.height > 0 && clientX != null && clientY != null) {
    const x = (clientX - rect.left) * WHEEL_SIZE / rect.width;
    const y = (clientY - rect.top) * WHEEL_SIZE / rect.height;
    if (Number.isFinite(x) && Number.isFinite(y)) return { x, y };
  }
  for (const [x, y] of [[locationX, locationY], [offsetX, offsetY]]) {
    if (x != null && y != null && Number.isFinite(x) && Number.isFinite(y)) return { x, y };
  }
  return null;
}

function ColorWheel({ theme, choose }: { theme: Theme; choose: (color: string) => void }) {
  const t = useT();
  const [value, setValue] = useState(1);
  const [point, setPoint] = useState([0, 1]);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
      <Pressable accessibilityLabel={t("sidebar.wheel")} style={{ width: WHEEL_SIZE, height: WHEEL_SIZE }}
        onPress={(event) => {
          const position = wheelPosition(event);
          if (!position) return;
          const x = position.x - WHEEL_SIZE / 2;
          const y = position.y - WHEEL_SIZE / 2;
          const hue = (Math.atan2(y, x) / (2 * Math.PI) + 1) % 1;
          const saturation = Math.min(1, Math.hypot(x, y) / 70);
          setPoint([hue, saturation]);
          choose(wheelColor(hue, saturation, value));
        }}>
        <View pointerEvents="none">
          {Array.from({ length: 8 }, (_, ring) => {
            const count = Math.max(1, ring * 7);
            return Array.from({ length: count }, (_, i) => {
              const angle = i / count * 2 * Math.PI;
              return <View key={ring + "-" + i} style={{ position: "absolute",
                left: 69 + Math.cos(angle) * ring * 10, top: 69 + Math.sin(angle) * ring * 10,
                width: 14, height: 14, borderRadius: 7, backgroundColor: wheelColor(i / count, ring / 7, value) }} />;
            });
          })}
          <View style={{ position: "absolute", width: 12, height: 12, borderWidth: 2, borderColor: "white",
            borderRadius: 6, left: 70 + Math.cos(point[0] * Math.PI * 2) * point[1] * 70,
            top: 70 + Math.sin(point[0] * Math.PI * 2) * point[1] * 70 }} />
        </View>
      </Pressable>
      <View style={{ gap: 2 }}>
        <SectionTitle title={t("sidebar.brightness")} theme={theme} />
        {[1, .8, .6, .4, .2, 0].map((level) => (
          <Pressable key={level} accessibilityRole="button" accessibilityLabel={level * 100 + "%"}
            onPress={() => { setValue(level); choose(wheelColor(point[0], point[1], level)); }}
            style={{ height: 20, width: 64, borderRadius: 4, borderWidth: 1,
              borderColor: value === level ? theme.colors.foreground : theme.colors.border,
              backgroundColor: wheelColor(point[0], point[1], level) }} />
        ))}
      </View>
    </View>
  );
}

function SectionTitle({ title, theme }: { title: string; theme: Theme }) {
  return <Text style={{ color: theme.colors.foregroundMuted, fontSize: 12 }}>{title}</Text>;
}

/**
 * Picks an icon and colors for any sidebar item. Changes preview in the dialog and are
 * saved once with Done, so quick taps never race each other.
 */
export function DecorateDialog({
  target,
  initial,
  theme,
  onSave,
  onClose,
}: {
  target: DecorateTarget;
  initial: Decoration;
  theme: Theme;
  onSave: (decoration: Decoration) => void;
  onClose: () => void;
}) {
  const t = useT();
  const { showIcons } = useLook();
  const [draft, setDraft] = useState<Decoration>(initial);
  // The emoji field is uncontrolled so phone keyboards can compose text undisturbed. Picking a
  // listed icon clears it by remounting it with an empty seed.
  const [emojiSeed, setEmojiSeed] = useState(
    initial.icon?.startsWith("emoji:") ? initial.icon.slice(6) : "",
  );
  const [emojiField, setEmojiField] = useState(0);
  const clearEmojiField = () => {
    setEmojiSeed("");
    setEmojiField((field) => field + 1);
  };
  // Uncontrolled like the emoji field; the state only mirrors what was typed.
  const [query, setQuery] = useState("");
  const host = target.kind === "hosts";
  const fallback = host ? "Server" : target.kind === "projects" ? "Folder" : null;
  const colors = decorationColors(draft, theme);
  const iconColor = colors.icon ?? (host ? theme.colors.accent : theme.colors.foregroundMuted);
  const [nameMode, setNameMode] = useState(false);
  const [wheel, setWheel] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const selected = nameMode ? draft.nameColor ?? null : draft.matchAccent ? "accent" : draft.color;
  const invalid = typed !== null && !/^#?[0-9a-f]{6}$/i.test(typed);
  const choose = (color: string | null) => {
    setTyped(null);
    setDraft((current) => {
      // Paseo validates settings as JSON. Omit cleared options instead of assigning undefined.
      const next = { ...current };
      if (nameMode) {
        if (color === null) delete next.nameColor;
        else next.nameColor = color;
      } else {
        next.color = color === "accent" ? null : color;
        if (color === "accent") next.matchAccent = true;
        else delete next.matchAccent;
      }
      return next;
    });
  };
  // Keep an icon picked from search in view when the dialog opens again.
  const picked = initial.icon?.startsWith("lucide:") ? initial.icon.slice("lucide:".length) : null;
  const listed = picked && !ICONS.includes(picked) ? [picked, ...ICONS] : ICONS;
  const shown = query.trim() ? searchIcons(query, 48) : listed.filter((name) => name !== fallback);
  const title = t(host ? "decorate.hostColor" : "decorate.titleWithIcon", { name: target.name });

  const setEmojiIcon = (text: string) => {
    // The icon slot holds one character, so keep the first whole emoji or letter.
    const value = firstGraphemes(text.trim(), 1);
    setDraft((current) => ({
      ...current,
      icon: value ? `emoji:${value}` : current.icon?.startsWith("emoji:") ? null : current.icon,
    }));
  };

  return (
    <Modal title={title} open onOpenChange={(open) => (open ? undefined : onClose())}>
      <Modal.Content>
        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            gap: 8,
            paddingVertical: 10,
            paddingHorizontal: 12,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: theme.colors.border,
            backgroundColor: theme.colors.surface1,
          }}
        >
          {(!host || showIcons) && <DecorIcon icon={draft.icon} fallback={fallback} color={iconColor} size={16} />}
          <Text
            numberOfLines={1}
            style={{ flex: 1, fontSize: 14, color: colors.name ?? (host ? theme.colors.accent : theme.colors.foreground) }}
          >
            {target.name}
          </Text>
        </View>

        <View style={{ gap: 8 }}>
          {!host && <View style={{ flexDirection: "row", gap: 6 }}>
            {[false, true].map((mode) => (
              <Pressable key={String(mode)} accessibilityRole="tab" accessibilityState={{ selected: nameMode === mode }}
                onPress={() => { setNameMode(mode); setTyped(null); }}
                style={{ padding: 7, borderRadius: 6, backgroundColor: mode === nameMode ? theme.colors.surface2 : undefined }}>
                <Text style={{ color: theme.colors.foreground }}>{t(mode ? "sidebar.nameTint" : "sidebar.iconTint")}</Text>
              </Pressable>
            ))}
          </View>}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
            <Swatch
              color={null}
              label={t(nameMode ? "sidebar.linked" : "decorate.defaultColor")}
              selected={selected === null}
              theme={theme}
              onPress={() => choose(null)}
            />
            {PALETTE.map((item) => (
              <Swatch
                key={item.color}
                color={item.color}
                label={t(`decorate.colors.${item.name}`)}
                selected={selected === item.color}
                theme={theme}
                onPress={() => choose(item.color)}
              />
            ))}
          </View>
          <View style={{ flexDirection: "row", gap: 12, flexWrap: "wrap" }}>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: selected === "accent" }}
              onPress={() => choose("accent")}>
              <Text style={{ color: theme.colors.accent }}>{selected === "accent" ? "✓ " : "● "}{t("sidebar.matchTheme")}</Text>
            </Pressable>
            {nameMode && <Pressable onPress={() => choose(null)}>
              <Text style={{ color: theme.colors.foreground }}>{!selected ? "✓ " : ""}{t("sidebar.linked")}</Text>
            </Pressable>}
          </View>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <TextInput accessibilityLabel="#RRGGBB" placeholder="#RRGGBB" autoCorrect={false}
              value={typed ?? (selected === "accent" ? "" : selected ?? "")}
              onChangeText={(text) => {
                if (/^#?[0-9a-f]{6}$/i.test(text)) choose("#" + text.replace("#", "").toUpperCase());
                else if (!text) choose(null);
                else setTyped(text);
              }}
              style={{ flex: 1, padding: 8, borderRadius: 6, borderWidth: 1, color: theme.colors.foreground,
                borderColor: invalid ? theme.colors.statusDanger : theme.colors.border }} />
            <Pressable accessibilityRole="button" onPress={() => setWheel(!wheel)}>
              <Text style={{ color: theme.colors.foreground }}>{t("sidebar.wheel")}</Text>
            </Pressable>
          </View>
          {invalid && <Text style={{ color: theme.colors.statusDanger }}>{t("sidebar.invalidHex")}</Text>}
          {wheel && <ColorWheel key={String(nameMode)} theme={theme} choose={choose} />}
        </View>

        {!host && <View style={{ gap: 8 }}>
          <SectionTitle title={t("decorate.icon")} theme={theme} />
          <TextInput
            accessibilityLabel={t("decorate.iconSearchLabel")}
            onChangeText={setQuery}
            placeholder={t("decorate.iconSearchPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            autoCapitalize="none"
            autoCorrect={false}
            style={{
              color: theme.colors.foreground,
              fontSize: 14,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }}
          />
          <ScrollView style={{ height: ICON_GRID_HEIGHT }} nestedScrollEnabled>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 4 }}>
              <IconCell
                label={fallback ? t("decorate.defaultIcon") : t("decorate.noIcon")}
                selected={draft.icon === null}
                theme={theme}
                onPress={() => {
                  clearEmojiField();
                  setDraft((current) => ({ ...current, icon: null }));
                }}
              >
                {fallback ? (
                  <Icon name={fallback} size={17} color={iconColor} />
                ) : (
                  <Icon name="Ban" size={15} color={theme.colors.foregroundMuted} />
                )}
              </IconCell>
              {shown.map((name) => (
                <IconCell
                  key={name}
                  label={name}
                  selected={draft.icon === `lucide:${name}`}
                  theme={theme}
                  onPress={() => {
                    clearEmojiField();
                    setDraft((current) => ({ ...current, icon: `lucide:${name}` }));
                  }}
                >
                  <Icon name={name} size={17} color={iconColor} />
                </IconCell>
              ))}
            </View>
            {shown.length === 0 ? (
              <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>
                {t("decorate.noIconMatch")}
              </Text>
            ) : null}
          </ScrollView>
          <TextInput
            key={emojiField}
            accessibilityLabel={t("decorate.emojiLabel")}
            defaultValue={emojiSeed}
            onChangeText={setEmojiIcon}
            placeholder={t("decorate.emojiPlaceholder")}
            placeholderTextColor={theme.colors.foregroundMuted}
            style={{
              color: theme.colors.foreground,
              fontSize: 14,
              paddingVertical: 8,
              paddingHorizontal: 10,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: draft.icon?.startsWith("emoji:") ? theme.colors.accent : theme.colors.border,
              backgroundColor: theme.colors.surface1,
            }}
          />
        </View>}

        <View style={{ flexDirection: "row", gap: 8, justifyContent: "flex-end" }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("decorate.reset")}
            onPress={() => {
              clearEmojiField();
              setTyped(null);
              setDraft({ color: null, icon: null });
            }}
            style={{ paddingHorizontal: 12, paddingVertical: 8, borderRadius: 6, marginRight: "auto" }}
          >
            <Text style={{ color: theme.colors.foregroundMuted, fontSize: 13 }}>{t("decorate.reset")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.cancel")}
            onPress={onClose}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 6,
              backgroundColor: theme.colors.surface2,
            }}
          >
            <Text style={{ color: theme.colors.foreground, fontSize: 13 }}>{t("common.cancel")}</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("common.done")}
            disabled={invalid}
            onPress={() => onSave(draft)}
            style={{
              paddingHorizontal: 12,
              paddingVertical: 8,
              borderRadius: 6,
              backgroundColor: theme.colors.accent,
            }}
          >
            <Text style={{ color: theme.colors.accentForeground, fontSize: 13 }}>{t("common.done")}</Text>
          </Pressable>
        </View>
      </Modal.Content>
    </Modal>
  );
}
