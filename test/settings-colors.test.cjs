const assert = require("node:assert/strict");
const { test } = require("node:test");
const React = require("react");
const { act, create } = require("react-test-renderer");
const { createLoader, theme } = require("./helpers/loader.cjs");

function settingsScreen(t, initial) {
  const { appearanceDocument } = createLoader()("shared/settings.ts");
  const values = appearanceDocument.schema.parse(initial);
  const saves = [];
  const load = createLoader({
    "@getpaseo/plugin/client": {
      useSettings: () => ({
        status: "ready", revision: "r1", values, saving: false, saveError: null,
        save: async (next) => { saves.push(next); return true; },
      }),
    },
  });
  const { AppearanceSettings } = load("client/settings-screen.tsx");
  let renderer;
  act(() => {
    renderer = create(React.createElement(AppearanceSettings, { theme, layout: { compact: false } }));
  });
  t.after(() => act(() => renderer.unmount()));
  const press = (label) => act(() => renderer.root.findByProps({ accessibilityLabel: label }).props.onPress());
  const swatch = (index, label) => renderer.root.findAllByProps({ accessibilityLabel: label })[index];
  const pressSwatch = (index, label) => act(() => swatch(index, label).props.onPress());
  return { renderer, saves, press, swatch, pressSwatch };
}

test("new color settings default to theme fallbacks and parse through the schema", () => {
  const load = createLoader();
  const { appearanceDocument } = load("shared/settings.ts");
  const parsed = appearanceDocument.schema.parse({});
  assert.deepEqual(parsed.entityColors, { host: null, group: null, project: null, workspace: null });
  assert.deepEqual(parsed.statusColors, { needsInput: null, failed: null, attention: null, waiting: null, done: null });

  const { lookFrom } = load("client/look.tsx");
  const look = lookFrom(parsed);
  assert.deepEqual(look.entityColors, parsed.entityColors);
  assert.deepEqual(look.statusColors, parsed.statusColors);
});

test("entity default colors use host accent and null fallbacks for the rest", () => {
  const load = createLoader();
  const { appearanceDocument } = load("shared/settings.ts");
  const { lookFrom } = load("client/look.tsx");
  const { entityDefaultColor } = load("client/decor.tsx");
  let look = lookFrom(appearanceDocument.schema.parse({}));
  assert.equal(entityDefaultColor("hosts", look, theme), theme.colors.accent);
  assert.equal(entityDefaultColor("groups", look, theme), null);
  assert.equal(entityDefaultColor("projects", look, theme), null);
  assert.equal(entityDefaultColor("workspaces", look, theme), null);

  look = lookFrom(appearanceDocument.schema.parse({
    entityColors: { host: "#111111", group: "#222222", project: "#333333", workspace: "#444444" },
  }));
  assert.equal(entityDefaultColor("hosts", look, theme), "#111111");
  assert.equal(entityDefaultColor("groups", look, theme), "#222222");
  assert.equal(entityDefaultColor("projects", look, theme), "#333333");
  assert.equal(entityDefaultColor("workspaces", look, theme), "#444444");
});

test("status colors fall back to Paseo semantic colors", () => {
  const load = createLoader();
  const { appearanceDocument } = load("shared/settings.ts");
  const { lookFrom } = load("client/look.tsx");
  const { statusColor } = load("client/rows.tsx");
  const look = lookFrom(appearanceDocument.schema.parse({}));
  assert.equal(statusColor("running", look, theme), theme.colors.accent);
  assert.equal(statusColor("needs_input", look, theme), theme.colors.statusWarning);
  assert.equal(statusColor("failed", look, theme), theme.colors.statusDanger);
  assert.equal(statusColor("attention", look, theme), theme.colors.statusSuccess);
  assert.equal(statusColor("waiting", look, theme), theme.colors.statusWarning);
  assert.equal(statusColor("done", look, theme), theme.colors.statusSuccess);
});

test("entity and status color pickers save the right keys without losing other choices", async (t) => {
  const { press, pressSwatch, saves } = settingsScreen(t, { textSize: 14 });
  press("Colors");
  pressSwatch(0, "Pink");
  await act(async () => {});
  assert.equal(saves.at(-1).entityColors.host, "#D6409F");
  assert.equal(saves.at(-1).textSize, 14);

  pressSwatch(9, "Pink");
  await act(async () => {});
  assert.equal(saves.at(-1).statusColors.done, "#D6409F");
  assert.equal(saves.at(-1).entityColors.host, "#D6409F");
  assert.equal(saves.at(-1).textSize, 14);
});

