const assert = require("node:assert/strict");
const { test } = require("node:test");
const { join } = require("node:path");
const React = require("react");
const { act, create } = require("react-test-renderer");
const { createLoader, theme, ref, plain } = require("./helpers/loader.cjs");

const input = { hostId: "host-a", workspaceId: "ws" };
const load = createLoader();
const { openWorkspaceFolder } = load("server/open-folder.ts");
const { openWorkspaceFolderRpc } = load("shared/rpc.ts");
function context(workspace) {
  return { paseo: {
    hosts: { list: async () => ({ self: { serverId: "host-a" } }) },
    workspaces: { ref(id) {
      assert.equal(id, "ws");
      return { refresh: async () => workspace };
    } },
  } };
}

test("opens the refreshed worktree directory, never a caller-provided path or the project root", async () => {
  const requests = [];
  const ctx = context({ id: "ws", projectRootPath: process.cwd(), workspaceDirectory: __dirname });
  const response = await openWorkspaceFolder(input, ctx, async (directory) => requests.push(directory));
  assert.equal(response.result, "requested");
  assert.deepEqual(requests, [__dirname]);
  assert.equal(openWorkspaceFolderRpc.input.safeParse({ ...input, directory: __dirname }).success, false);
});

test("rejects mismatched hosts, missing workspaces, relative paths, missing directories and files", async () => {
  let attempts = 0;
  const launch = async () => { attempts++; };
  const ctx = context({ id: "ws", workspaceDirectory: __dirname });
  assert.equal((await openWorkspaceFolder({ ...input, hostId: "host-b" }, ctx, launch)).result, "otherHost");
  for (const workspace of [null, { id: "other", workspaceDirectory: __dirname },
    ...[".", __filename, join(__dirname, "missing-test-folder")].map(workspaceDirectory => ({ id: "ws", workspaceDirectory }))]) {
    assert.equal((await openWorkspaceFolder(input, context(workspace), launch)).result, "unavailable");
  }
  assert.equal(attempts, 0);
  assert.equal((await openWorkspaceFolder(input, ctx, async () => { throw new Error("No desktop"); })).result, "unavailable");
});

test("workspace menu keeps Copy path and sends only the selected workspace identity", async (t) => {
  const calls = [], errors = [];
  let closed = 0, result = "otherHost";
  const scoped = createLoader({
    "@getpaseo/plugin/client": {
      useWorkspace: (_, select) => select({ name: "Worktree", directory: __dirname, labels: [] }),
      useRpc: (contract) => async (payload) => {
        calls.push([contract.name, plain(payload)]);
        return { result };
      },
    },
    "@getpaseo/plugin/client/ui": {
      useToast: () => ({ error: (message) => errors.push(message), show() {} }),
    },
  });
  const { WorkspaceMenuDialog } = scoped("client/dialogs.tsx");
  let renderer;
  await act(async () => {
    renderer = create(React.createElement(WorkspaceMenuDialog, {
      theme, reference: ref("workspace", "host-a", "ws"), onClose: () => closed++,
      onArchived() {}, onDecorate() {},
    }));
  });
  t.after(() => act(() => renderer.unmount()));
  const button = (accessibilityLabel) => renderer.root.findByProps({ accessibilityLabel, accessibilityRole: "button" });
  assert.ok(button("Copy path"));
  const press = () => act(async () => button("Open in file manager").props.onPress());
  await press();
  assert.deepEqual(calls, [["workspace.folder", input]]);
  assert.equal(closed, 0);
  assert.equal(errors.length, 1);
  result = "requested";
  await press();
  assert.equal(closed, 1);
});

test("Explorer gets one literal path even with spaces and shell punctuation", { skip: process.platform !== "win32" }, async (t) => {
  const { EventEmitter } = require("node:events");
  const child = new EventEmitter();
  child.unref = () => {};
  const spawn = t.mock.method(require("node:child_process"), "spawn", () => {
    process.nextTick(() => child.emit("spawn"));
    return child;
  });
  const directory = "C:\\Work trees\\Research & Development (local)";
  await createLoader()("server/open-folder.ts").launchFolder(directory);
  assert.equal(spawn.mock.callCount(), 1);
  const [exe, args, options] = spawn.mock.calls[0].arguments;
  assert.equal(exe, join(process.env.SystemRoot, "explorer.exe"));
  assert.deepEqual(plain(args), [directory]);
  assert.equal(options.shell, false);
});
