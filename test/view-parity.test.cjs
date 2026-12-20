const { selectView } = require("./helpers/loader.cjs");
const assert = require("node:assert/strict");
const { test } = require("node:test");
const React = require("react");
const { act, create } = require("react-test-renderer");
const { createLoader, flattenStyle, makeHarness, ref, textOf, theme } = require("./helpers/loader.cjs");

/**
 * One shared fixture mounted in both By project and By relation modes:
 * - Two projects ("Alpha" and "Beta") in one group.
 * - Four workspaces with distinct name / createdAt / lastPromptAt orders so every sort mode
 *   produces a different ordering, plus a parent/child family spanning both projects,
 *   mixed statuses (done, attention/finished-unread, running), labels, and branches.
 */
function parityFixture() {
  const pAlpha = ref("project", "host-a", "prj-alpha");
  const pBeta = ref("project", "host-a", "prj-beta");

  const wZeta = ref("workspace", "host-a", "w-zeta");
  const wAlpha = ref("workspace", "host-a", "w-alpha");
  const wMid = ref("workspace", "host-a", "w-mid");
  const wBeta = ref("workspace", "host-a", "w-beta");

  const aZeta = ref("agent", "host-a", "a-zeta");
  const aAlpha = ref("agent", "host-a", "a-alpha");
  const aMid = ref("agent", "host-a", "a-mid");
  const aBeta = ref("agent", "host-a", "a-beta");

  const projects = [
    { ref: pAlpha, hostId: "host-a", displayName: "Alpha", rootPath: "/alpha", iconRevision: null },
    { ref: pBeta, hostId: "host-a", displayName: "Beta", rootPath: "/beta", iconRevision: null },
  ];

  // Orders inside Alpha:
  //   name:       Alpha task, Mid task, Zeta task
  //   created:    Mid task (Jan 4), Alpha task (Jan 3), Zeta task (Jan 1)
  //   lastPrompt: Zeta task (Jan 5), Mid task (Jan 3), Alpha task (Jan 2)
  // Orders across By relation roots (Zeta, Mid) and Zeta's children (Alpha, Beta):
  //   name:       roots [Mid, Zeta], children [Alpha, Beta]
  //   created:    roots [Mid (Jan 4), Zeta (Jan 1)], children [Alpha (Jan 3), Beta (Jan 2)]
  //   lastPrompt: roots [Zeta (Jan 5), Mid (Jan 3)], children [Beta (Jan 4), Alpha (Jan 2)]
  const workspaces = [
    {
      ref: wZeta, hostId: "host-a", project: pAlpha, pinnedAt: null, labels: ["urgent"], background: false,
      branch: "feat/zeta-branch", createdAt: "2026-01-01T10:00:00Z", lastPromptAt: "2026-01-05T10:00:00Z",
      parentAgent: null, indicator: "done", indicatorLabel: null, id: "w-zeta", projectId: "prj-alpha",
      projectDisplayName: "Alpha", name: "Zeta task", title: "Zeta task", status: "done",
      statusEnteredAt: null, archivingAt: null, diffStat: null,
    },
    {
      ref: wAlpha, hostId: "host-a", project: pAlpha, pinnedAt: null, labels: ["backend"], background: false,
      branch: "fix/alpha-branch", createdAt: "2026-01-03T10:00:00Z", lastPromptAt: "2026-01-02T10:00:00Z",
      parentAgent: aZeta, indicator: "attention", indicatorLabel: null, id: "w-alpha", projectId: "prj-alpha",
      projectDisplayName: "Alpha", name: "Alpha task", title: "Alpha task", status: "attention",
      statusEnteredAt: null, archivingAt: null, diffStat: null,
    },
    {
      ref: wMid, hostId: "host-a", project: pAlpha, pinnedAt: null, labels: ["frontend"], background: false,
      branch: "chore/mid-branch", createdAt: "2026-01-04T10:00:00Z", lastPromptAt: "2026-01-03T10:00:00Z",
      parentAgent: null, indicator: "running", indicatorLabel: null, id: "w-mid", projectId: "prj-alpha",
      projectDisplayName: "Alpha", name: "Mid task", title: "Mid task", status: "running",
      statusEnteredAt: null, archivingAt: null, diffStat: null,
    },
    {
      ref: wBeta, hostId: "host-a", project: pBeta, pinnedAt: null, labels: ["docs"], background: false,
      branch: "feat/beta-branch", createdAt: "2026-01-02T10:00:00Z", lastPromptAt: "2026-01-04T10:00:00Z",
      parentAgent: aZeta, indicator: "done", indicatorLabel: null, id: "w-beta", projectId: "prj-beta",
      projectDisplayName: "Beta", name: "Beta task", title: "Beta task", status: "done",
      statusEnteredAt: null, archivingAt: null, diffStat: null,
    },
  ];

  const agents = [
    {
      ref: aZeta, hostId: "host-a", workspace: wZeta, parentAgent: null, id: "a-zeta", workspaceId: "w-zeta",
      status: "idle", background: false, createdAt: "2026-01-01T10:00:00Z", title: "Zeta task",
      requiresAttention: false,
    },
    {
      ref: aBeta, hostId: "host-a", workspace: wBeta, parentAgent: aZeta, id: "a-beta", workspaceId: "w-beta",
      status: "idle", background: false, createdAt: "2026-01-02T10:00:00Z", title: "Beta task",
      requiresAttention: false,
    },
    {
      ref: aAlpha, hostId: "host-a", workspace: wAlpha, parentAgent: aZeta, id: "a-alpha", workspaceId: "w-alpha",
      status: "idle", background: false, createdAt: "2026-01-03T10:00:00Z", title: "Alpha task",
      requiresAttention: true,
    },
    {
      ref: aMid, hostId: "host-a", workspace: wMid, parentAgent: null, id: "a-mid", workspaceId: "w-mid",
      status: "running", background: false, createdAt: "2026-01-04T10:00:00Z", title: "Mid task",
      requiresAttention: false,
    },
  ];

  const groups = [{ id: "g1", name: "Work", projects: [pAlpha.key, pBeta.key] }];
  return { projects, workspaces, agents, groups };
}

function mountFixture(t, appearance = {}, { byRelation = false } = {}) {
  const data = parityFixture();
  const harness = makeHarness({
    locale: "en",
    projects: data.projects,
    workspaces: data.workspaces,
    agents: data.agents,
    groups: data.groups,
    appearance: byRelation ? { ...appearance, sidebarView: "relation" } : appearance,
  });
  const renderer = harness.mount();
  t.after(() => harness.unmount());
  return { harness, renderer };
}

function workspaceRowTitles(renderer) {
  return renderer.root
    .findAll((node) => node.type === "Pressable" && String(node.props.accessibilityLabel ?? "").startsWith("Open "))
    .map((node) => node.props.accessibilityLabel.slice("Open ".length));
}

function statusOfRow(renderer, load, title) {
  const { StatusDot } = load("client/rows.tsx");
  const row = renderer.root.findByProps({ accessibilityLabel: `Open ${title}`, accessibilityRole: "button" });
  const dot = row.findByType(StatusDot);
  return { color: dot.props.color, running: Boolean(dot.props.running) };
}

// --- Sort (name, created, lastPrompt) ---

test("By project honours workspaceSort: name, created, and lastPrompt", (t) => {
  const byName = mountFixture(t, { workspaceSort: "name" });
  assert.deepEqual(workspaceRowTitles(byName.renderer), ["Alpha task", "Mid task", "Zeta task", "Beta task"]);

  const byCreated = mountFixture(t, { workspaceSort: "created" });
  assert.deepEqual(workspaceRowTitles(byCreated.renderer), ["Mid task", "Alpha task", "Zeta task", "Beta task"]);

  const byLastPrompt = mountFixture(t, { workspaceSort: "lastPrompt" });
  assert.deepEqual(workspaceRowTitles(byLastPrompt.renderer), ["Zeta task", "Mid task", "Alpha task", "Beta task"]);
});

test(
  "By relation honours workspaceSort: name, created, and lastPrompt",
  (t) => {
    const byName = mountFixture(t, { workspaceSort: "name" }, { byRelation: true });
    assert.deepEqual(workspaceRowTitles(byName.renderer), ["Mid task", "Zeta task", "Alpha task", "Beta task"]);

    const byCreated = mountFixture(t, { workspaceSort: "created" }, { byRelation: true });
    assert.deepEqual(workspaceRowTitles(byCreated.renderer), ["Mid task", "Zeta task", "Alpha task", "Beta task"]);

    const byLastPrompt = mountFixture(t, { workspaceSort: "lastPrompt" }, { byRelation: true });
    assert.deepEqual(workspaceRowTitles(byLastPrompt.renderer), ["Zeta task", "Beta task", "Alpha task", "Mid task"]);
  },
);

// --- Workspace title (title vs branch) ---

test("both modes show workspace titles when workspaceTitle is title", (t) => {
  const expected = ["Alpha task", "Beta task", "Mid task", "Zeta task"];
  const byProject = mountFixture(t, { workspaceTitle: "title" });
  const byRelation = mountFixture(t, { workspaceTitle: "title" }, { byRelation: true });
  assert.deepEqual([...workspaceRowTitles(byProject.renderer)].sort(), expected);
  assert.deepEqual([...workspaceRowTitles(byRelation.renderer)].sort(), expected);
});

test("By project shows branch names when workspaceTitle is branch", (t) => {
  const { renderer } = mountFixture(t, { workspaceTitle: "branch" });
  assert.deepEqual([...workspaceRowTitles(renderer)].sort(), [
    "chore/mid-branch",
    "feat/beta-branch",
    "feat/zeta-branch",
    "fix/alpha-branch",
  ]);
});

test(
  "By relation shows branch names when workspaceTitle is branch",
  (t) => {
    const { renderer } = mountFixture(t, { workspaceTitle: "branch" }, { byRelation: true });
    assert.deepEqual([...workspaceRowTitles(renderer)].sort(), [
      "chore/mid-branch",
      "feat/beta-branch",
      "feat/zeta-branch",
      "fix/alpha-branch",
    ]);
  },
);

// --- Show labels ---

test("By project honours showLabels on and off", (t) => {
  const shown = mountFixture(t, { showLabels: true });
  const shownText = textOf(shown.renderer.toJSON());
  for (const label of ["urgent", "backend", "frontend", "docs"]) {
    assert.ok(shownText.includes(label), `expected label "${label}" when showLabels is true`);
  }

  const hidden = mountFixture(t, { showLabels: false });
  const hiddenText = textOf(hidden.renderer.toJSON());
  for (const label of ["urgent", "backend", "frontend", "docs"]) {
    assert.ok(!hiddenText.includes(label), `expected label "${label}" hidden when showLabels is false`);
  }
});

test("By relation hides labels when showLabels is false", (t) => {
  const hidden = mountFixture(t, { showLabels: false }, { byRelation: true });
  const hiddenText = textOf(hidden.renderer.toJSON());
  for (const label of ["urgent", "backend", "frontend", "docs"]) {
    assert.ok(!hiddenText.includes(label));
  }
});

test(
  "By relation shows labels when showLabels is true",
  (t) => {
    const shown = mountFixture(t, { showLabels: true }, { byRelation: true });
    const shownText = textOf(shown.renderer.toJSON());
    for (const label of ["urgent", "backend", "frontend", "docs"]) {
      assert.ok(shownText.includes(label), `expected label "${label}" in By relation when showLabels is true`);
    }
  },
);

// --- Show branch ---

test("By project honours showBranch on and off", (t) => {
  const shown = mountFixture(t, { workspaceTitle: "title", showBranch: true });
  const shownText = textOf(shown.renderer.toJSON());
  for (const branch of ["feat/zeta-branch", "fix/alpha-branch", "chore/mid-branch", "feat/beta-branch"]) {
    assert.ok(shownText.includes(branch), `expected branch "${branch}" when showBranch is true`);
  }

  const hidden = mountFixture(t, { workspaceTitle: "title", showBranch: false });
  const hiddenText = textOf(hidden.renderer.toJSON());
  for (const branch of ["feat/zeta-branch", "fix/alpha-branch", "chore/mid-branch", "feat/beta-branch"]) {
    assert.ok(!hiddenText.includes(branch), `expected branch "${branch}" hidden when showBranch is false`);
  }
});

test("By relation hides branch subtitles when showBranch is false", (t) => {
  const hidden = mountFixture(t, { workspaceTitle: "title", showBranch: false }, { byRelation: true });
  const hiddenText = textOf(hidden.renderer.toJSON());
  for (const branch of ["feat/zeta-branch", "fix/alpha-branch", "chore/mid-branch", "feat/beta-branch"]) {
    assert.ok(!hiddenText.includes(branch));
  }
});

test(
  "By relation shows branch subtitles when showBranch is true",
  (t) => {
    const shown = mountFixture(t, { workspaceTitle: "title", showBranch: true }, { byRelation: true });
    const shownText = textOf(shown.renderer.toJSON());
    for (const branch of ["feat/zeta-branch", "fix/alpha-branch", "chore/mid-branch", "feat/beta-branch"]) {
      assert.ok(shownText.includes(branch), `expected branch "${branch}" in By relation when showBranch is true`);
    }
  },
);

// --- Status icons per workspace ---

test("both modes render matching running and done status indicators", (t) => {
  const byProject = mountFixture(t);
  const byRelation = mountFixture(t, {}, { byRelation: true });

  assert.deepEqual(statusOfRow(byProject.renderer, byProject.harness.load, "Mid task"), {
    color: theme.colors.accent,
    running: true,
  });
  assert.deepEqual(statusOfRow(byRelation.renderer, byRelation.harness.load, "Mid task"), {
    color: theme.colors.accent,
    running: true,
  });

  assert.deepEqual(statusOfRow(byProject.renderer, byProject.harness.load, "Zeta task"), {
    color: "transparent",
    running: false,
  });
  assert.deepEqual(statusOfRow(byRelation.renderer, byRelation.harness.load, "Zeta task"), {
    color: "transparent",
    running: false,
  });
});

test("By project renders green statusSuccess dot for finished-unread (attention) workspace", (t) => {
  const byProject = mountFixture(t);
  assert.deepEqual(statusOfRow(byProject.renderer, byProject.harness.load, "Alpha task"), {
    color: theme.colors.statusSuccess,
    running: false,
  });
});

test(
  "By relation renders green statusSuccess dot for finished-unread (attention) workspace",
  (t) => {
    const byRelation = mountFixture(t, {}, { byRelation: true });
    assert.deepEqual(statusOfRow(byRelation.renderer, byRelation.harness.load, "Alpha task"), {
      color: theme.colors.statusSuccess,
      running: false,
    });
  },
);

// --- Trailing timestamp, workspace color, status a11y, and host tag parity ---

test("both modes render TimeAgo when rowTrailing is timestamp", (t) => {
  const data = parityFixture();
  const fiveMinutesAgo = new Date(Date.now() - 5 * 60_000).toISOString();
  data.workspaces[1].statusEnteredAt = fiveMinutesAgo;

  const mountMode = (byRelation) => {
    const harness = makeHarness({
      locale: "en",
      projects: data.projects,
      workspaces: data.workspaces,
      agents: data.agents,
      groups: data.groups,
      appearance: { rowTrailing: "timestamp", sidebarView: byRelation ? "relation" : "project" },
    });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    return { harness, renderer };
  };

  const byProject = mountMode(false);
  const byRelation = mountMode(true);
  const { TimeAgo: ProjectTimeAgo } = byProject.harness.load("client/rows.tsx");
  const { TimeAgo: RelationTimeAgo } = byRelation.harness.load("client/rows.tsx");

  const projectTimers = byProject.renderer.root.findAllByType(ProjectTimeAgo);
  const relationTimers = byRelation.renderer.root.findAllByType(RelationTimeAgo);
  assert.equal(projectTimers.length, 1);
  assert.equal(relationTimers.length, 1);
  assert.equal(projectTimers[0].props.iso, fiveMinutesAgo);
  assert.equal(relationTimers[0].props.iso, fiveMinutesAgo);
  assert.ok(textOf(byRelation.renderer.toJSON()).includes("5m"), "By relation displays compact relative age");
});

test("By relation matches By project for custom workspace text color, openWithStatus a11y, and multi-host tag", (t) => {
  const projectRef = (hostId, id) => ({ kind: "project", hostId, id, key: JSON.stringify([hostId, id]) });
  const pAlpha = projectRef("host-a", "prj-alpha");
  const pRemote = projectRef("host-b", "prj-remote");
  const wAlpha = ref("workspace", "host-a", "w-alpha");
  const wRemote = ref("workspace", "host-b", "w-remote");
  const aAlpha = ref("agent", "host-a", "a-alpha");
  const aRemote = ref("agent", "host-b", "a-remote");

  const projects = [
    { ref: pAlpha, hostId: "host-a", displayName: "Alpha", rootPath: "/alpha", iconRevision: null },
    { ref: pRemote, hostId: "host-b", displayName: "Remote", rootPath: "/remote", iconRevision: null },
  ];
  const workspaces = [
    {
      ref: wAlpha, hostId: "host-a", project: pAlpha, pinnedAt: null, labels: [], background: false,
      branch: "main", createdAt: "2026-01-01T10:00:00Z", lastPromptAt: null, parentAgent: null,
      indicator: "running", indicatorLabel: "Working", id: "w-alpha", projectId: "prj-alpha",
      projectDisplayName: "Alpha", name: "Alpha task", title: "Alpha task", status: "running",
      statusEnteredAt: null, archivingAt: null, diffStat: null,
    },
    {
      ref: wRemote, hostId: "host-b", project: pRemote, pinnedAt: null, labels: [], background: false,
      branch: "feat/remote", createdAt: "2026-01-02T10:00:00Z", lastPromptAt: null, parentAgent: aAlpha,
      indicator: "done", indicatorLabel: null, id: "w-remote", projectId: "prj-remote",
      projectDisplayName: "Remote", name: "Remote task", title: "Remote task", status: "done",
      statusEnteredAt: null, archivingAt: null, diffStat: null,
    },
  ];
  const agents = [
    {
      ref: aAlpha, hostId: "host-a", workspace: wAlpha, parentAgent: null, id: "a-alpha", workspaceId: "w-alpha",
      status: "running", background: false, createdAt: "2026-01-01T10:00:00Z", title: "Alpha task",
      requiresAttention: false,
    },
    {
      ref: aRemote, hostId: "host-b", workspace: wRemote, parentAgent: aAlpha, id: "a-remote", workspaceId: "w-remote",
      status: "idle", background: false, createdAt: "2026-01-02T10:00:00Z", title: "Remote task",
      requiresAttention: false,
    },
  ];
  const customColor = "#e11d48";

  const load = createLoader({
    "@getpaseo/plugin/client": {
      useTranslation: () => ({ locale: "en" }),
      useSettings: (doc) => {
        if (doc.id === "groups") {
          return {
            status: "ready", revision: "g1",
            values: { groups: [{ id: "g1", name: "Work", projects: [pAlpha.key, pRemote.key] }], parents: {} },
            saving: false, saveError: null, save: async () => true, reset: async () => true, reload: async () => {},
          };
        }
        if (doc.id === "layout") {
          return {
            status: "ready", revision: "l1", values: { collapsed: [] },
            saving: false, saveError: null, save: async () => true, reset: async () => true, reload: async () => {},
          };
        }
        if (doc.id === "decorations") {
          return {
            status: "ready", revision: "d1",
            values: { groups: {}, projects: {}, workspaces: { [wAlpha.key]: { color: customColor } } },
            saving: false, saveError: null, save: async () => true, reset: async () => true, reload: async () => {},
          };
        }
        return {
          status: "ready", revision: "a1", values: doc.schema.parse({ showHostTags: true, sidebarView: "relation" }),
          saving: false, saveError: null, save: async () => true, reset: async () => true, reload: async () => {},
        };
      },
      useHosts: () => [
        { serverId: "host-a", label: "MacBook", status: "online" },
        { serverId: "host-b", label: "Linux Box", status: "online" },
      ],
      useProjects: () => projects.map((p) => p.ref),
      useWorkspaces: (query = {}) => {
        const filtered = query.where ? workspaces.filter(query.where) : workspaces;
        if (!query.groupBy) return filtered.map((w) => w.ref);
        const grouped = new Map();
        for (const item of filtered) {
          const key = query.groupBy(item);
          if (!grouped.has(key)) grouped.set(key, []);
          grouped.get(key).push(item.ref);
        }
        return [...grouped.entries()].map(([key, items]) => ({ key, title: null, color: null, items }));
      },
      useAgents: (query = {}) => {
        const filtered = query.where ? agents.filter(query.where) : agents;
        if (!query.groupBy) return filtered.map((a) => a.ref);
        const grouped = new Map();
        for (const item of filtered) {
          const raw = query.groupBy(item);
          const keys = Array.isArray(raw) ? raw : [raw];
          for (const key of keys) {
            if (!grouped.has(key)) grouped.set(key, []);
            grouped.get(key).push(item.ref);
          }
        }
        return [...grouped.entries()].map(([key, items]) => ({ key, title: null, color: null, items }));
      },
      useProject: (pRef, selector) => {
        const snap = projects.find((p) => p.ref.key === pRef.key) ?? null;
        return snap && selector ? selector(snap) : snap;
      },
      useWorkspace: (wsRef, selector) => {
        const snap = workspaces.find((w) => w.ref.key === wsRef.key) ?? null;
        return snap && selector ? selector(snap) : snap;
      },
      useAgent: (aRef, selector) => {
        const snap = agents.find((a) => a.ref.key === aRef.key) ?? null;
        return snap && selector ? selector(snap) : snap;
      },
      useRpc: () => async () => ({ serverId: "host-a", projectIds: [] }),
      usePaseo: () => ({}),
    },
  });

  let SidebarComponent = null;
  load("index.client.tsx").default({
    openSettings() {},
    addSettingsScreen() { return () => {}; },
    addSidebarView(contribution) { SidebarComponent = contribution.Component; return () => {}; },
  });

  let renderer;
  act(() => {
    renderer = create(
      React.createElement(SidebarComponent, {
        theme,
        layout: { compact: false, platform: "web" },
        active: { workspace: null, agent: null },
        navigation: { openWorkspace() {}, openAgent() {}, openTerminal() {}, openProject() {} },
        dismiss() {},
      }),
      {
        createNodeMock: (el) =>
          el.type === "ScrollView"
            ? { scrollTo() {} }
            : { addEventListener() {}, removeEventListener() {}, querySelectorAll: () => [] },
      },
    );
  });
  t.after(() => act(() => renderer.unmount()));


  // 1) openWithStatus accessibility label matches By project.
  const alphaRow = renderer.root.findByProps({
    accessibilityLabel: "Open Alpha task, Working",
    accessibilityRole: "button",
  });
  // 2) Custom workspace color applies to single-root workspace title in By relation.
  const alphaTitleText = alphaRow.findAllByType("Text").find((node) => textOf(node) === "Alpha task");
  assert.equal(flattenStyle(alphaTitleText.props.style).color, customColor, "By relation applies custom workspace color");

  // 3) Multi-host project host tags render beside project names when showHostTags is on.
  const relText = textOf(renderer.toJSON());
  assert.ok(relText.includes("MacBook"), "By relation displays host-a label when multiHost && showHostTags");
  assert.ok(relText.includes("Linux Box"), "By relation displays host-b label when multiHost && showHostTags");
});

// --- Toolbar ---

test("toolbar controls stay together on the left without a spare fold slot", async (t) => {
  const { renderer } = mountFixture(t);
  for (const mode of ["By project", "By relation", "By host"]) {
    await selectView(renderer, mode);
    const picker = renderer.root.findByProps({ accessibilityLabel: "Sidebar view", accessibilityRole: "button" }).parent;
    const toolbar = picker.parent;
    assert.equal(toolbar.children[0].props.accessibilityLabel, "New group");
    assert.equal(toolbar.children[1], picker);
    assert.equal(toolbar.children.length, mode === "By relation" ? 3 : 4);
    if (mode !== "By relation") assert.equal(toolbar.children[2].props.accessibilityLabel, "Collapse all");
    assert.ok(toolbar.props.style.gap > 0);
  }
});

test("the chosen activity color applies to running marks only in both views", (t) => {
  for (const byRelation of [false, true]) {
    for (const runningIndicator of ["cat", "spinner", "rocket"]) {
      const runningColor = "#D6409F";
      const { harness, renderer } = mountFixture(t, { runningColor, runningIndicator }, { byRelation });
      const row = renderer.root.findByProps({ accessibilityLabel: "Open Mid task", accessibilityRole: "button" });
      const { RunningSpinner } = harness.load("client/running-spinner.tsx");
      assert.equal(row.findByType(RunningSpinner).props.color, runningColor);
      assert.equal(statusOfRow(renderer, harness.load, "Alpha task").color, theme.colors.statusSuccess);
    }
  }
});

test("whole animals have room before the name without shifting text when a task finishes", (t) => {
  for (const byRelation of [false, true]) {
    const { renderer, harness } = mountFixture(t, { runningIndicator: "cat" }, { byRelation });
    const { StatusDot } = harness.load("client/rows.tsx");
    const slots = ["Mid task", "Zeta task"].map((title) => {
      const row = renderer.root.findByProps({ accessibilityLabel: `Open ${title}`, accessibilityRole: "button" });
      const slot = flattenStyle(row.findByType(StatusDot).findByType("View").props.style);
      assert.ok(slot.width >= 22);
      assert.ok(flattenStyle(row.props.style).gap + slot.marginRight >= 6);
      if (byRelation) assert.ok(slot.marginLeft >= 0, "clear of the relationship line");
      return slot.width + slot.marginLeft + slot.marginRight;
    });
    assert.equal(slots[0], slots[1]);
    if (!byRelation) assert.equal(slots[0], 12, "workspace names keep their original indent");
  }
});

test("line width and color reach both the project rail and the relation tree", async (t) => {
  const color = "#D6409F";
  for (const width of [1, 3]) {
    const { renderer, harness } = mountFixture(t, { relationWidth: width, relationColor: color });
    await act(async () => { await new Promise((resolve) => setTimeout(resolve, 30)); });
    const { withAlpha } = harness.load("client/relationship-rail.tsx");
    const rail = renderer.root.findByProps({ accessibilityElementsHidden: true, pointerEvents: "none" });
    const styles = (root) => root.findAllByType("View").map((node) => flattenStyle(node.props.style));
    assert.ok(styles(rail).some((s) => s.width === width && s.backgroundColor === withAlpha(color, 0.9)));
    const badge = renderer.root.findByProps({ accessibilityLabel: "2 child agents" });
    assert.equal(badge.findByType("Icon").props.color, withAlpha(color, 0.85));
    await selectView(renderer, "By relation");
    assert.ok(styles(renderer.root).some((s) => s.borderBottomLeftRadius && s.borderColor === color &&
      s.borderLeftWidth === width && s.borderBottomWidth === width));
  }
});

for (const byRelation of [false, true]) {
  test("sidebar search filters titles, branches, labels, projects and hosts, relation=" + byRelation, async (t) => {
    const { renderer } = mountFixture(t, {}, { byRelation });
    const search = (text) => act(() => renderer.root.findByProps({ accessibilityLabel: "Search sidebar" }).props.onChangeText(text));
    for (const term of ["urgent", "feat/zeta", "ZETA TASK"]) {
      search(term);
      assert.deepEqual(workspaceRowTitles(renderer), ["Zeta task"]);
    }
    search("Beta");
    assert.deepEqual(workspaceRowTitles(renderer), ["Beta task"]);
    search("MacBook");
    assert.equal(workspaceRowTitles(renderer).length, 4);
    search("missing");
    assert.equal(workspaceRowTitles(renderer).length, 0);
    act(() => renderer.root.findByProps({ accessibilityLabel: "Clear search" }).props.onPress());
    assert.equal(workspaceRowTitles(renderer).length, 4);
  });
}

test("global icon preference hides folders in both views without hiding workspace rows", (t) => {
  for (const byRelation of [false, true]) {
    const { renderer } = mountFixture(t, { showIcons: false, showProjectIcons: true }, { byRelation });
    assert.equal(renderer.root.findAllByProps({ name: "Folder" }).length, 0);
    assert.equal(workspaceRowTitles(renderer).length, 4);
  }
});

test("search reveals folded matches, then restores folds without a settings write", (t) => {
  const harness = makeHarness({ ...parityFixture(), locale: "en", collapsed: ["g:g1"] });
  const renderer = harness.mount();
  t.after(() => harness.unmount());
  const search = (text) => act(() => renderer.root.findByProps({ accessibilityLabel: "Search sidebar" }).props.onChangeText(text));
  assert.deepEqual(workspaceRowTitles(renderer), []);
  search("urgent");
  assert.deepEqual(workspaceRowTitles(renderer), ["Zeta task"]);
  search("");
  assert.deepEqual(workspaceRowTitles(renderer), []);
  assert.deepEqual(harness.savedLayouts, []);
});

test("host sections keep projects on their own host and respect the configured fallback", (t) => {
  const data = parityFixture();
  const other = ref("project", "host-b", "other");
  data.projects.push({ ref: other, displayName: "Gamma", hostId: "host-b", rootPath: "/gamma" });
  const harness = makeHarness({ ...data, locale: "en", appearance: { byHost: true, otherName: "Personal", showSearch: false } });
  const renderer = harness.mount();
  t.after(() => harness.unmount());
  const button = (accessibilityLabel) => renderer.root.findByProps({ accessibilityLabel });
  assert.equal(renderer.root.findAllByProps({ accessibilityLabel: "Search sidebar" }).length, 0);
  assert.ok(button("MacBook"));
  assert.ok(button("Collapse Personal"));
  assert.ok(button("Gamma"));
  act(() => button("Linux Box").props.onPress());
  assert.equal(renderer.root.findAllByProps({ accessibilityLabel: "Gamma" }).length, 0);
  assert.equal(workspaceRowTitles(renderer).length, 4);
});

test("desktop project and workspace context actions suppress the browser menu", async (t) => {
  for (const accessibilityLabel of ["Collapse Alpha", "Open Zeta task"]) {
    const { renderer } = mountFixture(t);
    const row = renderer.root.findByProps({ accessibilityLabel });
    let prevented = false;
    await act(async () => row.props.onContextMenu({ preventDefault() { prevented = true; }, stopPropagation() {} }));
    assert.equal(prevented, true);
    assert.ok(renderer.root.findAll((node) => node.props.open === true).length);
  }
});

test("group color controls persist independent hex and theme values", (t) => {
  const load = createLoader();
  const { DecorateDialog, decorationColors, wheelColor } = load("client/decor.tsx");
  const { decorationSchema } = load("shared/settings.ts");
  let saved, renderer;
  act(() => { renderer = create(React.createElement(DecorateDialog, {
    theme, target: { kind: "groups", name: "Work", key: "g" },
    initial: { color: null, icon: "lucide:Folder" }, onSave: (value) => { saved = decorationSchema.parse(value); }, onClose() {},
  })); });
  t.after(() => act(() => renderer.unmount()));
  const hex = () => renderer.root.findByProps({ accessibilityLabel: "#RRGGBB" });
  const done = () => renderer.root.findByProps({ accessibilityLabel: "Done" });
  act(() => hex().props.onChangeText("bad"));
  assert.equal(done().props.disabled, true);
  act(() => hex().props.onChangeText("12ab34"));
  act(() => renderer.root.findAllByProps({ accessibilityRole: "tab" })[1].props.onPress());
  act(() => renderer.root.findByProps({ accessibilityRole: "checkbox" }).props.onPress());
  act(() => done().props.onPress());
  assert.equal(saved.color, "#12AB34");
  assert.equal(decorationColors(saved, theme).name, theme.colors.accent);
  assert.equal(decorationColors(saved, { colors: { accent: "#FFA000" } }).name, "#FFA000");
  assert.equal(decorationColors(saved, theme).icon, "#12AB34");
  const wheel = renderer.root.findAllByType("Pressable").find((node) => textOf(node) === "Color wheel");
  act(() => wheel.props.onPress());
  act(() => renderer.root.findByProps({ accessibilityLabel: "Color wheel" }).props.onPress({
    nativeEvent: { locationX: 146, locationY: 76 },
  }));
  assert.equal(hex().props.value, "#FF0000");
  act(() => renderer.root.findByProps({ accessibilityLabel: "60%" }).props.onPress());
  assert.equal(hex().props.value, "#990000");
  assert.equal(wheelColor(0, 1, 1), "#FF0000");
  assert.equal(wheelColor(1 / 3, 1, 1), "#00FF00");
  assert.equal(wheelColor(0, 0, 1), "#FFFFFF");
});

test("mobile folder taps fold rows and only the palette edits colors", async (t) => {
  for (const layout of [{ platform: "ios" }, { platform: "web", compact: true }]) {
    const harness = makeHarness({
      ...parityFixture(), ...layout, locale: "en", groups: [],
      appearance: { showProjectIcons: true },
    });
    const { root } = harness.mount();
    t.after(() => harness.unmount());
    for (const name of ["Alpha", "Other"]) {
      const row = root.findByProps({ accessibilityLabel: `Collapse ${name}` });
      let target = row.findAllByProps({ name: "Folder" })[0];
      while (target.type !== "Pressable") target = target.parent;
      await act(async () => target.props.onPress());
      const folded = root.findByProps({ accessibilityLabel: `Expand ${name}` });
      await act(async () => folded.props.onPress());
    }
    const palette = root.findByProps({ accessibilityLabel: "Change icon and color of Alpha" });
    await act(async () => palette.props.onPress());
    assert.ok(root.findByProps({ accessibilityLabel: "Search icons" }));
  }
});

test("the Other group opens the group color editor and applies its color", async (t) => {
  const data = parityFixture();
  for (const sidebarView of ["project", "host"]) {
    const title = "Other";
    const harness = makeHarness({
      locale: "en",
      projects: data.projects,
      workspaces: data.workspaces,
      agents: data.agents,
      groups: [],
      appearance: { sidebarView },
    });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    const { UngroupedHeader } = harness.load("client/rows.tsx");
    const decorate = () => renderer.root.findAllByProps({
      accessibilityLabel: `Change icon and color of ${title}`,
      accessibilityRole: "button",
    });
    assert.ok(decorate().length > 0);
    assert.equal(renderer.root.findByType(UngroupedHeader).findAllByProps({ name: "Folder" }).length, 1);

    await act(async () => decorate()[0].props.onPress());
    await act(async () => renderer.root.findByProps({ accessibilityLabel: "Orange" }).props.onPress());
    await act(async () => renderer.root.findByProps({ accessibilityLabel: "Done" }).props.onPress());

    assert.equal(harness.savedDecorations().groups.ungrouped.color, "#F76B15");
    const header = renderer.root.findByType(UngroupedHeader);
    assert.equal(header.findByProps({ name: "Folder" }).props.color, "#F76B15");
    const label = header.findAllByType("Text").find((node) => textOf(node) === title);
    assert.equal(flattenStyle(label.props.style).color, "#F76B15");
  }
});

for (const compact of [false, true]) {
  test("icon-only create and view picker preserve search and workspace status, compact=" + compact, async (t) => {
    const data = parityFixture();
    const workspace = data.workspaces.find((item) => item.title === "Zeta task");
    const harness = makeHarness({
      ...data, locale: "en", compact, appearance: { byHost: true },
      decorations: { projects: {}, groups: {}, workspaces: {
        [workspace.ref.key]: { color: "#FF8833", icon: "lucide:Rocket", nameColor: "accent" },
      } },
    });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    const byLabel = (accessibilityLabel) => renderer.root.findByProps({ accessibilityLabel, accessibilityRole: "button" });
    assert.equal(textOf(byLabel("New group")), "");
    assert.equal(byLabel("New group").findByType("Icon").props.name, "FolderPlus");
    assert.equal(byLabel("Sidebar view").props.accessibilityValue.text, "By host");
    act(() => renderer.root.findByProps({ accessibilityLabel: "Search sidebar" }).props.onChangeText("Zeta task"));
    for (const mode of ["By relation", "By project", "By host"]) {
      await selectView(renderer, mode);
      assert.equal(byLabel("Sidebar view").props.accessibilityValue.text, mode);
      assert.equal(byLabel("Sidebar view").props.accessibilityState.expanded, false);
      assert.deepEqual(workspaceRowTitles(renderer), ["Zeta task"]);
      const row = byLabel("Open Zeta task");
      assert.equal(row.findByProps({ name: "Rocket" }).props.color, "#FF8833");
      assert.ok(row.findByType(harness.load("client/rows.tsx").StatusDot));
      const title = row.findAllByType("Text").find((n) => n.props.children === "Zeta task");
      assert.equal(flattenStyle(title.props.style).color, theme.colors.accent);
    }
    assert.ok(byLabel("MacBook"));
  });
}

for (const kind of ["groups", "projects", "workspaces"]) {
  test(kind + " share searchable icons, emoji and separate color controls", (t) => {
    const load = createLoader();
    const { DecorateDialog } = load("client/decor.tsx");
    let saved, renderer;
    act(() => { renderer = create(React.createElement(DecorateDialog, {
      theme, target: { kind, name: "App", key: "demo" }, initial: { color: null, icon: null },
      onSave: (value) => { saved = value; }, onClose() {},
    })); });
    t.after(() => act(() => renderer.unmount()));
    const control = (accessibilityLabel) => renderer.root.findByProps({ accessibilityLabel }).props;
    act(() => control("Search icons").onChangeText("rocket"));
    act(() => control("Rocket").onPress());
    act(() => control("#RRGGBB").onChangeText("#abcd01"));
    act(() => renderer.root.findAllByProps({ accessibilityRole: "tab" })[1].props.onPress());
    act(() => renderer.root.findByProps({ accessibilityRole: "checkbox" }).props.onPress());
    act(() => control("Done").onPress());
    assert.equal(saved.icon, "lucide:Rocket");
    assert.equal(saved.color, "#ABCD01");
    assert.equal(saved.nameColor, "accent");
    const { decorationsDocument } = load("shared/settings.ts");
    const validate = () => require("zod").z.json().parse(decorationsDocument.schema.parse({ [kind]: { demo: saved } }));
    validate();
    act(() => control("Same as icon").onPress());
    act(() => control("Done").onPress());
    assert.equal(validate()[kind].demo.nameColor, undefined);
    const emoji = renderer.root.findAllByType("TextInput").find((node) => node.props.defaultValue === "");
    act(() => emoji.props.onChangeText("🌿"));
    act(() => control("Done").onPress());
    assert.equal(saved.icon, "emoji:🌿");
  });
}

test("Status and None flatten projects while respecting project detail visibility", (t) => {
  const status = mountFixture(t, { grouping: "status", showProjectName: false });
  assert.deepEqual(workspaceRowTitles(status.renderer), ["Mid task", "Alpha task", "Beta task", "Zeta task"]);
  assert.ok(textOf(status.renderer.toJSON()).includes("Ready to review"));
  const flat = mountFixture(t, { grouping: "none", workspaceSort: "name" });
  assert.deepEqual(workspaceRowTitles(flat.renderer), ["Alpha task", "Beta task", "Mid task", "Zeta task"]);
  for (const [fixture, count] of [[status, 0], [flat, 4]]) {
    const { MetaLine } = fixture.harness.load("client/rows.tsx");
    assert.equal(fixture.renderer.root.findAllByType(MetaLine).filter((row) => row.props.project).length, count);
  }
});

test("combined filters limit rows and can be cleared even without search", async (t) => {
  const { renderer, harness } = mountFixture(t, {
    showSearch: false, hostFilter: ["host-a"], projectFilter: [parityFixture().projects[0].ref.key],
    labelFilter: ["frontend", "backend", "docs"],
  });
  assert.deepEqual(workspaceRowTitles(renderer), ["Alpha task", "Mid task"]);
  await act(() => renderer.root.findByProps({ accessibilityLabel: "Clear filters" }).props.onPress());
  assert.equal(workspaceRowTitles(renderer).length, 4);
  assert.equal(harness.savedGroups.length, 0);
});

test("By host keeps status sections separate and suppresses repeated workspace host names", (t) => {
  const data = parityFixture();
  const beta = data.projects[1];
  beta.hostId = "host-b";
  beta.ref = ref("project", "host-b", "prj-beta");
  data.groups[0].projects[1] = beta.ref.key;
  Object.assign(data.workspaces[3], { hostId: "host-b", ref: ref("workspace", "host-b", "w-beta"), project: beta.ref, labels: [] });
  for (const sidebarView of ["host", "project"]) {
    const harness = makeHarness({ ...data, locale: "en", appearance: { sidebarView, grouping: "status", labelFilter: ["", "urgent"] } });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    const { HostDetail } = harness.load("client/rows.tsx");
    const details = renderer.root.findAllByType(HostDetail);
    assert.equal(details.length, sidebarView === "host" ? 0 : 2);
    assert.equal(workspaceRowTitles(renderer).length, 2);
    assert.equal(textOf(renderer.toJSON()).split("MacBook").length, 2);
  }
});

for (const showIcons of [true, false]) {
  test("host color follows its server across views and resets, showIcons=" + showIcons, async (t) => {
    const data = parityFixture();
    const other = ref("project", "host-b", "other");
    data.projects.push({ ref: other, displayName: "Gamma", hostId: "host-b", rootPath: "/gamma" });
    const harness = makeHarness({ ...data, locale: "en", compact: true, appearance: { byHost: true, showIcons } });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    const control = (accessibilityLabel) => renderer.root.findByProps({ accessibilityLabel });
    const press = (label) => act(async () => { control(label).props.onPress(); });
    const verify = (row, color) => {
      const icons = row.findAllByType("Icon").filter((icon) => icon.props.name === "Server");
      assert.equal(icons.length, showIcons ? 1 : 0);
      if (showIcons) assert.equal(icons[0].props.color, color);
      assert.equal(flattenStyle(row.findByType("Text").props.style).color, color);
    };
    verify(control("MacBook"), theme.colors.accent);
    await press("Edit host color for MacBook");
    assert.equal(renderer.root.findAllByProps({ accessibilityLabel: "Search icons" }).length, 0);
    await act(async () => renderer.root.findByProps({ accessibilityRole: "checkbox" }).props.onPress());
    await press("Done");
    assert.equal(harness.savedDecorations().hosts["host-a"].matchAccent, true);
    await press("Edit host color for MacBook");
    await press("Orange");
    await press("Done");
    assert.equal(harness.savedDecorations().hosts?.["host-a"]?.color, "#F76B15");
    verify(control("MacBook"), "#F76B15");
    await press("Edit host color for MacBook");
    act(() => control("#RRGGBB").props.onChangeText("f48042"));
    await press("Done");
    assert.equal(harness.savedDecorations().hosts?.["host-a"]?.color, "#F48042");
    verify(control("MacBook"), "#F48042");
    verify(control("Linux Box"), theme.colors.accent);
    const { HostDetail } = harness.load("client/rows.tsx");
    for (const mode of ["By project", "By relation"]) {
      await selectView(renderer, mode);
      const details = renderer.root.findAllByType(HostDetail);
      assert.ok(details.length);
      for (const detail of details) verify(detail, "#F48042");
    }
    await press("Display preferences");
    await press("Host");
    await press("Edit host color for MacBook");
    await press("Reset");
    await press("Done");
    assert.equal(harness.savedDecorations().hosts["host-a"], undefined);
    await selectView(renderer, "By host");
    verify(control("MacBook"), theme.colors.accent);
    assert.deepEqual(harness.savedLayouts, []);
    assert.deepEqual(harness.toastErrors, []);
  });
}

test("status headings and project details retain the hierarchy with icons on or off", async (t) => {
  for (const showIcons of [true, false]) {
    const data = parityFixture();
    const harness = makeHarness({
      ...data, locale: "en",
      appearance: { grouping: "status", sidebarView: "host", showIcons, runningColor: "#3377FF" },
      decorations: { projects: {
        [data.projects[0].ref.key]: { color: "#EE9933", icon: "lucide:Rocket", nameColor: "#22CC99" },
      } },
    });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    const { StatusHeading } = harness.load("client/rows.tsx");
    const headings = () => renderer.root.findAllByType(StatusHeading);
    const expected = [
      ["Working", "LoaderCircle", "#3377FF", 1],
      ["Ready to review", "Eye", theme.colors.statusSuccess, 1],
      ["Done", "CircleCheck", theme.colors.statusSuccess, 2],
    ];
    assert.equal(headings().length, expected.length);
    headings().forEach((heading, i) => {
      const [title, icon, color, count] = expected[i];
      const [label, total] = heading.findAllByType("Text");
      assert.equal(textOf(label), title);
      assert.equal(flattenStyle(label.props.style).color, color);
      assert.equal(total.props.children, count);
      assert.equal(heading.findAllByProps({ name: icon }).length, showIcons ? 1 : 0);
    });
    const row = renderer.root.findByProps({ accessibilityLabel: "Open Zeta task" });
    const style = (name) => flattenStyle(row.findAllByType("Text").find((item) => textOf(item) === name).props.style);
    assert.equal(style("Zeta task").opacity, 1);
    assert.equal(style("Alpha").color, "#22CC99");
    assert.equal(row.findAllByProps({ name: "Rocket" }).length, showIcons ? 1 : 0);
    if (showIcons) assert.equal(row.findByProps({ name: "Rocket" }).props.color, "#EE9933");
    act(() => renderer.root.findByProps({ accessibilityLabel: "Search sidebar" }).props.onChangeText("Zeta task"));
    assert.deepEqual(headings().map((item) => [item.props.title, item.props.count]), [["Done", 1]]);
  }
});

for (const kind of ["hosts", "groups", "projects", "workspaces"]) {
  test(kind + " wheel handles desktop, scaled and missing coordinates and saves black and white", (t) => {
    const load = createLoader();
    const { DecorateDialog } = load("client/decor.tsx");
    const { decorationSchema } = load("shared/settings.ts");
    let renderer, saved;
    act(() => { renderer = create(React.createElement(DecorateDialog, {
      theme, target: { kind, name: "Sample", key: "s" }, initial: { color: null, icon: null },
      onSave: (draft) => { saved = require("zod").z.json().parse(decorationSchema.parse(draft)); },
      onClose() {},
    })); });
    t.after(() => act(() => renderer.unmount()));
    const control = (accessibilityLabel) => renderer.root.findByProps({ accessibilityLabel });
    const press = (label, event) => act(() => control(label).props.onPress(event));
    const hex = () => control("#RRGGBB").props.value;
    act(() => renderer.root.findAllByType("Pressable").find((n) => textOf(n) === "Color wheel").props.onPress());
    press("Color wheel", { nativeEvent: { offsetX: 6, offsetY: 76 } });
    assert.equal(hex(), "#00FFFF");
    press("Color wheel", {
      nativeEvent: { clientX: 392, clientY: 202, offsetX: 0, offsetY: 0 },
      currentTarget: { getBoundingClientRect: () => ({ left: 100, top: 50, width: 304, height: 304 }) },
    });
    assert.equal(hex(), "#FF0000");
    press("Color wheel", { nativeEvent: { locationX: NaN, locationY: Infinity } });
    assert.equal(hex(), "#FF0000");
    press("60%");
    assert.equal(hex(), "#990000");
    press("Done");
    assert.equal(saved.color, "#990000");
    for (const [label, expected] of [["Black", "#000000"], ["White", "#FFFFFF"]]) {
      press(label);
      assert.equal(hex(), expected);
      press("Done");
      assert.equal(saved.color, expected);
    }
  });
}

function projectlessFixture() {
  const data = parityFixture();
  Object.assign(data.workspaces[0], {
    project: null, projectId: null, projectDisplayName: null, projectRootPath: null, projectKind: null, branch: null,
  });
  return data;
}

test("Paseo 0.22 projectless chats render, open, fold and survive search and view changes", async (t) => {
  const data = projectlessFixture();
  const harness = makeHarness({ ...data, locale: "en" });
  const renderer = harness.mount();
  t.after(() => harness.unmount());
  const button = (accessibilityLabel) => renderer.root.findByProps({ accessibilityLabel, accessibilityRole: "button" });
  assert.equal(workspaceRowTitles(renderer).filter((title) => title === "Zeta task").length, 1);
  assert.ok(workspaceRowTitles(renderer).includes("Alpha task"));
  await act(async () => button("Open Zeta task").props.onPress());
  assert.deepEqual(harness.openedAgents, [data.agents[0].ref]);
  await act(async () => button("No project").props.onPress());
  assert.ok(!workspaceRowTitles(renderer).includes("Zeta task"));
  act(() => renderer.root.findByProps({ accessibilityLabel: "Search sidebar" }).props.onChangeText("Zeta"));
  assert.deepEqual(workspaceRowTitles(renderer), ["Zeta task"]);
  for (const mode of ["By relation", "By host", "By project"]) {
    await selectView(renderer, mode);
    assert.deepEqual(workspaceRowTitles(renderer), ["Zeta task"]);
  }
});

test("hosts without projects still show their chats across grouping modes", (t) => {
  for (const grouping of ["project", "status", "none"]) {
    const data = projectlessFixture();
    const harness = makeHarness({ locale: "en", projects: [], workspaces: data.workspaces.slice(0, 1),
      agents: data.agents.slice(0, 1), appearance: { byHost: true, grouping } });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    assert.deepEqual(workspaceRowTitles(renderer), ["Zeta task"]);
    assert.equal(renderer.root.findAllByProps({ accessibilityLabel: "No project" }).length, grouping === "project" ? 1 : 0);
  }
});

test("projectless chats respect pinning, visibility, and project, host and label filters", (t) => {
  for (const [appearance, patch, count, heading] of [
    [{}, { pinnedAt: "2026-01-01" }, 1, false],
    [{ showPinned: false }, { pinnedAt: "2026-01-01" }, 1, true],
    [{}, { archivingAt: "2026-01-01" }, 0, false],
    [{}, { background: true }, 0, false],
    [{ showBackground: true }, { background: true }, 1, true],
    [{ projectFilter: [parityFixture().projects[0].ref.key] }, {}, 0, false],
    [{ hostFilter: ["host-b"] }, {}, 0, false],
    [{ labelFilter: ["urgent"] }, {}, 1, true],
  ]) {
    const data = projectlessFixture();
    Object.assign(data.workspaces[0], patch);
    const harness = makeHarness({ ...data, locale: "en", appearance });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    assert.equal(workspaceRowTitles(renderer).filter((title) => title === "Zeta task").length, count);
    assert.equal(renderer.root.findAllByProps({ accessibilityLabel: "No project" }).length > 0, heading);
  }
});

test("No project plus opens the native form without changing folds or creating a workspace", (t) => {
  const data = projectlessFixture();
  const other = ref("workspace", "host-b", "second-chat");
  data.workspaces.push({ ...data.workspaces[0], ref: other, hostId: "host-b", id: other.id });
  for (const byHost of [true, false]) {
    const calls = [];
    const harness = makeHarness({ ...data, locale: "en", activeWorkspace: other, appearance: { byHost },
      collapsed: [byHost ? "n:host-a" : "n:"],
      globals: {
        history: { pushState: (_state, _title, path) => calls.push(path) },
        PopStateEvent: class { constructor(type) { this.type = type; } },
        dispatchEvent: (event) => calls.push(event.type),
      },
    });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    const buttons = renderer.root.findAll((node) => node.type === "Pressable" &&
      node.props.accessibilityLabel?.startsWith("New chat without a project"));
    assert.equal(buttons.length, byHost ? 2 : 1);
    const button = buttons.find((node) => node.props.accessibilityLabel.endsWith(byHost ? "MacBook" : "Linux Box"));
    assert.equal(button.findByType("Icon").props.name, "Plus");
    act(() => button.props.onPress());
    assert.deepEqual(calls, ["/new?serverId=" + (byHost ? "host-a" : "host-b") + "&noProject=1", "popstate"]);
    assert.ok(renderer.root.findAllByProps({ accessibilityLabel: "No project" }).some((row) => !row.props.accessibilityState.expanded));
    assert.deepEqual(harness.toastErrors, []);
  }
});

test("No project hides the web-only shortcut on native mobile and unavailable hosts", (t) => {
  for (const platform of ["ios", "android", "web"]) {
    const data = projectlessFixture();
    if (platform === "web") data.workspaces[0].ref = ref("workspace", "offline", "w-zeta");
    const harness = makeHarness({ ...data, locale: "en", platform });
    const renderer = harness.mount();
    t.after(() => harness.unmount());
    assert.ok(renderer.root.findByProps({ accessibilityLabel: "No project" }));
    assert.equal(renderer.root.findAll((node) => node.props.accessibilityLabel?.startsWith("New chat without a project")).length, 0);
  }
});
for (const sidebarView of ["host", "relation", "project"]) {
  test("native pins follow updates and fold independently in " + sidebarView, async (t) => {
    const data = parityFixture();
    const [older, , newer] = data.workspaces;
    older.pinnedAt = "2026-01-01";
    newer.pinnedAt = "2026-02-01";
    const h = makeHarness({ ...data, locale: "en", appearance: { sidebarView } });
    const r = h.mount();
    t.after(() => h.unmount());
    const button = (accessibilityLabel) => r.root.findByProps({ accessibilityLabel, accessibilityRole: "button" });
    const pins = () => workspaceRowTitles(r).filter(title => ["Mid task", "Zeta task"].includes(title));
    const connected = sidebarView === "relation" ? ["Zeta task"] : [];
    assert.deepEqual(pins(), ["Mid task", "Zeta task", ...connected]);
    assert.ok(r.root.findAllByProps({ accessibilityLabel: "Change icon and color of Pinned" }).length);
    await act(async () => button("Collapse Pinned").props.onPress());
    assert.deepEqual(pins(), connected);
    newer.pinnedAt = null;
    await act(async () => button("Expand Pinned").props.onPress());
    assert.equal(workspaceRowTitles(r)[0], "Zeta task");
    assert.equal(textOf(r.root).split("Mid task").length - 1, 1);
    older.pinnedAt = null;
    await selectView(r, sidebarView === "host" ? "By project" : "By host");
    assert.equal(r.root.findAllByProps({ accessibilityLabel: "Collapse Pinned" }).length, 0);
    assert.equal(pins().length, 2);
  });
}

test("By host uses the native workspace handle for Pin and Unpin", async (t) => {
  const data = parityFixture();
  const ws = data.workspaces[0];
  const writes = [];
  const paseo = { workspaces: { ref: (reference) => ({
    async setPinned(value) {
      writes.push([reference.key, value]);
      ws.pinnedAt = value ? "2026-02-02" : null;
    },
  }) } };
  const h = makeHarness({ ...data, paseo, locale: "en", appearance: { sidebarView: "host", showHostTags: true } });
  const r = h.mount();
  t.after(() => h.unmount());
  for (const label of ["Pin", "Unpin"]) {
    const row = r.root.findByProps({ accessibilityLabel: "Open Zeta task" });
    if (label === "Unpin") assert.match(textOf(row), /MacBook/);
    await act(async () => row.props.onContextMenu({ preventDefault() {}, stopPropagation() {} }));
    await act(async () => r.root.findByProps({ accessibilityLabel: label, accessibilityRole: "button" }).props.onPress());
    assert.equal(r.root.findAllByProps({ accessibilityLabel: "Collapse Pinned" }).length, label === "Pin" ? 1 : 0);
  }
  assert.deepEqual(writes, [[ws.ref.key, true], [ws.ref.key, false]]);
});

test("host status grouping respects pin visibility and stores only header decoration", async (t) => {
  for (const showPinned of [true, false]) {
    const data = parityFixture();
    data.workspaces[0].pinnedAt = "2026-02-02";
    const h = makeHarness({ ...data, locale: "en", appearance: { sidebarView: "host", grouping: "status", showPinned } });
    const r = h.mount();
    t.after(() => h.unmount());
    assert.equal(workspaceRowTitles(r).filter(title => title === "Zeta task").length, 1);
    const edit = r.root.findAllByProps({ accessibilityLabel: "Change icon and color of Pinned" })[0];
    assert.equal(Boolean(edit), showPinned);
    if (showPinned) {
      await act(async () => edit.props.onPress());
      await act(async () => r.root.findByProps({ accessibilityLabel: "Orange" }).props.onPress());
      await act(async () => r.root.findByProps({ accessibilityLabel: "Done" }).props.onPress());
      assert.equal(h.savedDecorations().groups.pinned.color, "#F76B15");
      assert.deepEqual(h.savedGroups, []);
    }
  }
});
