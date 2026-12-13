import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Application, getApplications } from "@raycast/api";
import { isListedApp } from "./filter";
import { canonicalAppPath, versionByPath } from "./versions";

const execFileAsync = promisify(execFile);

export type ListedApp = Application & { version?: string };

export async function loadApps(showVersions = true): Promise<ListedApp[]> {
  const [installed, onDisk, versions] = await Promise.all([
    getApplications(),
    listOnDisk(),
    showVersions ? loadVersions() : Promise.resolve(new Map<string, string>()),
  ]);
  const byPath = new Map<string, ListedApp>();

  for (const app of installed) {
    if (!isListedApp(app.path)) continue;
    byPath.set(canonicalAppPath(app.path), app);
  }

  for (const path of onDisk) {
    if (!isListedApp(path)) continue;
    const key = canonicalAppPath(path);
    if (byPath.has(key)) continue;
    const fileName = path.slice(path.lastIndexOf("/") + 1).replace(/\.app$/, "");
    byPath.set(key, { name: fileName, path });
  }

  for (const [key, app] of byPath) {
    const version = versions.get(key);
    if (version) byPath.set(key, { ...app, version });
  }

  return [...byPath.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

async function loadVersions(): Promise<Map<string, string>> {
  const roots = ["/Applications", "/System/Applications"];
  const chunks = await Promise.all(
    roots.map(async (root) => {
      try {
        const { stdout } = await execFileAsync("/usr/bin/mdfind", [
          "-onlyin",
          root,
          'kMDItemContentTypeTree == "com.apple.application-bundle"',
          "-attr",
          "kMDItemVersion",
        ]);
        return stdout;
      } catch {
        return "";
      }
    }),
  );
  const versions = new Map<string, string>();
  for (const chunk of chunks) {
    for (const [path, version] of versionByPath(chunk)) versions.set(path, version);
  }
  return versions;
}

async function listOnDisk(): Promise<string[]> {
  try {
    const { stdout } = await execFileAsync("/usr/bin/find", [
      "/Applications",
      "/System/Applications",
      "-name",
      "*.app",
      "-prune",
      "-print",
    ]);
    return stdout.split("\n").filter((line) => line.length > 0);
  } catch {
    return [];
  }
}
