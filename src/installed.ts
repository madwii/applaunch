import { existsSync } from "node:fs";

/** The bundle is still on disk. Raycast's app index can remember a deleted app. */
export function isInstalledBundle(appPath: string): boolean {
  const path = (appPath.endsWith("/") ? appPath.slice(0, -1) : appPath).normalize("NFC");
  return existsSync(path);
}

type Assigned = { byPath: Record<string, string> };

/**
 * Drop folder assignments whose app file is gone.
 * Keeps an assignment when its scan folder is missing or was not scanned:
 * an ejected disk or a turned-off checkbox is not a deleted app.
 */
export function dropMissingAssignments<T extends Assigned>(store: T, roots: readonly string[]): T {
  if (roots.length === 0) return store;
  const byPath: Record<string, string> = {};
  let changed = false;
  for (const [appPath, folderId] of Object.entries(store.byPath)) {
    const root = scannedRoot(appPath, roots);
    if (root && existsSync(root) && !isInstalledBundle(appPath)) {
      changed = true;
      continue;
    }
    byPath[appPath] = folderId;
  }
  if (!changed) return store;
  return { ...store, byPath };
}

function scannedRoot(appPath: string, roots: readonly string[]): string | undefined {
  const path = (appPath.endsWith("/") ? appPath.slice(0, -1) : appPath).normalize("NFC");
  let best: string | undefined;
  for (const root of roots) {
    const normalized = (root.endsWith("/") ? root.slice(0, -1) : root).normalize("NFC");
    const prefix = `${normalized}/`;
    if (!path.startsWith(prefix)) continue;
    if (!best || prefix.length > best.length) best = normalized;
  }
  return best;
}
