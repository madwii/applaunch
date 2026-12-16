import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Application, getApplications } from "@raycast/api";
import { DEFAULT_ROOTS, isListedApp } from "./filter";
import { isInstalledBundle } from "./installed";
import { architectureOfBundle } from "./architecture";
import { canonicalAppPath, versionByPath } from "./versions";

const execFileAsync = promisify(execFile);

export type ListedApp = Application & { version?: string; architecture?: string };

export async function loadApps(
  showVersions = true,
  roots: readonly string[] = DEFAULT_ROOTS,
  showArchitectures = false,
): Promise<ListedApp[]> {
  if (roots.length === 0) return [];
  const [installed, onDisk, versions] = await Promise.all([
    getApplications(),
    listOnDisk(roots),
    showVersions ? loadVersions(roots) : Promise.resolve(new Map<string, string>()),
  ]);
  const byPath = new Map<string, ListedApp>();

  for (const app of installed) {
    if (!isListedApp(app.path, roots) || !isInstalledBundle(app.path)) continue;
    byPath.set(canonicalAppPath(app.path), app);
  }

  for (const path of onDisk) {
    if (!isListedApp(path, roots) || !isInstalledBundle(path)) continue;
    const key = canonicalAppPath(path);
    if (byPath.has(key)) continue;
    const fileName = path.slice(path.lastIndexOf("/") + 1).replace(/\.app$/, "");
    byPath.set(key, { name: fileName, path });
  }

  for (const [key, app] of byPath) {
    const version = versions.get(key);
    if (version) byPath.set(key, { ...app, version });
  }

  if (showArchitectures) await attachArchitectures(byPath);

  return [...byPath.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

async function attachArchitectures(byPath: Map<string, ListedApp>): Promise<void> {
  const keys = [...byPath.keys()];
  let index = 0;
  async function worker(): Promise<void> {
    while (index < keys.length) {
      const key = keys[index];
      index += 1;
      const architecture = await architectureOfBundle(key);
      const app = byPath.get(key);
      if (architecture && app) byPath.set(key, { ...app, architecture });
    }
  }
  await Promise.all(Array.from({ length: Math.min(16, keys.length) }, () => worker()));
}

async function loadVersions(roots: readonly string[]): Promise<Map<string, string>> {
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

async function listOnDisk(roots: readonly string[]): Promise<string[]> {
  const chunks = await Promise.all(
    roots.map(async (root) => {
      try {
        const { stdout } = await execFileAsync("/usr/bin/find", [root, "-name", "*.app", "-prune", "-print"]);
        return stdout.split("\n").filter((line) => line.length > 0);
      } catch {
        return [];
      }
    }),
  );
  return chunks.flat();
}
