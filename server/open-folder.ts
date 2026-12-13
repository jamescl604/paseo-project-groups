/// <reference types="node" />
import { execFile, spawn } from "node:child_process";
import { stat } from "node:fs/promises";
import { isAbsolute, join } from "node:path";
import { promisify } from "node:util";
import type { RpcInput, RpcOutput } from "@getpaseo/plugin";
import type { PluginHandlerContext } from "@getpaseo/plugin/server";
import type { openWorkspaceFolderRpc } from "../shared/rpc";

export async function launchFolder(directory: string) {
  if (process.platform === "win32") {
    // Explorer can hand off to an existing window and exit with a nonzero code.
    const exe = join(process.env.SystemRoot || "C:\\Windows", "explorer.exe");
    await new Promise<void>((resolve, reject) => {
      const child = spawn(exe, [directory], { shell: false, stdio: "ignore" });
      child.once("error", reject);
      child.once("spawn", () => { child.unref(); resolve(); });
    });
    return;
  }
  const exe = process.platform === "darwin" ? "/usr/bin/open" : "xdg-open";
  await promisify(execFile)(exe, [directory], { timeout: 10000 });
}

export async function openWorkspaceFolder(
  { hostId, workspaceId }: RpcInput<typeof openWorkspaceFolderRpc>,
  { paseo }: PluginHandlerContext,
  launch = launchFolder,
): Promise<RpcOutput<typeof openWorkspaceFolderRpc>> {
  const { self } = await paseo.hosts.list();
  if (self.serverId !== hostId) return { result: "otherHost" };
  const workspace = await paseo.workspaces.ref(workspaceId).refresh();
  const directory = workspace?.workspaceDirectory;
  if (workspace?.id !== workspaceId || !directory || !isAbsolute(directory)) return { result: "unavailable" };
  try {
    if (!(await stat(directory)).isDirectory()) return { result: "unavailable" };
    await launch(directory);
    return { result: "requested" };
  } catch {
    return { result: "unavailable" };
  }
}
