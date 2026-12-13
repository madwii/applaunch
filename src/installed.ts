import { existsSync } from "node:fs";

/** The bundle is still on disk. Raycast's app index can remember a deleted app. */
export function isInstalledBundle(appPath: string): boolean {
  const path = (appPath.endsWith("/") ? appPath.slice(0, -1) : appPath).normalize("NFC");
  return existsSync(path);
}

type Assigned = { byPath: Record<string, string> };

/**
 * Drop folder assignments whose app file is gone.
 * Keeps an assignment when no scanned folder that covers it is still on disk:
 * an ejected disk or a turned-off checkbox is not a deleted app.
 * A missing nested folder does not protect the assignment if a parent scan folder remains.
 */
export function dropMissingAssignments<T extends Assigned>(store: T, roots: readonly string[]): T {
  if (roots.length === 0) return store;
  const byPath: Record<string, string> = {};
  let changed = false;
  for (const [appPath, folderId] of Object.entries(store.byPath)) {
    const covers = coveringRoots(appPath, roots);
    const scanned = covers.some((root) => existsSync(root));
    if (scanned && !isInstalledBundle(appPath)) {
      changed = true;
      continue;
    }
    byPath[appPath] = folderId;
  }
  if (!changed) return store;
  return { ...store, byPath };
}

function coveringRoots(appPath: string, roots: readonly string[]): string[] {
  const path = (appPath.endsWith("/") ? appPath.slice(0, -1) : appPath).normalize("NFC");
  const found: string[] = [];
  for (const root of roots) {
    const normalized = (root.endsWith("/") ? root.slice(0, -1) : root).normalize("NFC");
    if (path.startsWith(`${normalized}/`)) found.push(normalized);
  }
  return found;
}
