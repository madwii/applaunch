import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { Application, getApplications } from "@raycast/api";
import { isListedApp } from "./filter";

const execFileAsync = promisify(execFile);

export async function loadApps(): Promise<Application[]> {
  const [installed, onDisk] = await Promise.all([getApplications(), listOnDisk()]);
  const byPath = new Map<string, Application>();

  for (const app of installed) {
    if (!isListedApp(app.path)) continue;
    byPath.set(canonical(app.path), app);
  }

  for (const path of onDisk) {
    if (!isListedApp(path)) continue;
    const key = canonical(path);
    if (byPath.has(key)) continue;
    const fileName = path.slice(path.lastIndexOf("/") + 1).replace(/\.app$/, "");
    byPath.set(key, { name: fileName, path });
  }

  return [...byPath.values()].sort((a, b) => a.name.localeCompare(b.name, "ru"));
}

function canonical(appPath: string): string {
  const path = appPath.endsWith("/") ? appPath.slice(0, -1) : appPath;
  return path.normalize("NFC");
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
