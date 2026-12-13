export const DEFAULT_ROOTS = ["/Applications", "/System/Applications"];

export type ScanChoice = {
  includeApplications?: boolean;
  includeSystemApplications?: boolean;
  extraDirectory?: string;
};

function stripTrailingSlash(appPath: string): string {
  return appPath.endsWith("/") ? appPath.slice(0, -1) : appPath;
}

/** Absolute folder, without a trailing slash. `/` and anything that is not a path are dropped. */
export function normalizeRoot(root: string): string | undefined {
  const trimmed = root.trim().normalize("NFC").replace(/\/+$/, "");
  if (!trimmed.startsWith("/") || trimmed === "/") return undefined;
  return trimmed;
}

export function searchRoots(choice: ScanChoice = {}): string[] {
  const picked: string[] = [];
  if (choice.includeApplications !== false) picked.push("/Applications");
  if (choice.includeSystemApplications !== false) picked.push("/System/Applications");
  const extra = choice.extraDirectory ? normalizeRoot(choice.extraDirectory) : undefined;
  if (extra) picked.push(extra);

  const seen = new Set<string>();
  const roots: string[] = [];
  for (const root of picked) {
    if (seen.has(root)) continue;
    seen.add(root);
    roots.push(root);
  }
  return roots;
}

function matchingPrefix(appPath: string, roots: readonly string[]): string | undefined {
  let best: string | undefined;
  for (const root of roots) {
    const prefix = root.endsWith("/") ? root : `${root}/`;
    if (!appPath.startsWith(prefix)) continue;
    if (!best || prefix.length > best.length) best = prefix;
  }
  return best;
}

export function isListedApp(appPath: string, roots: readonly string[] = DEFAULT_ROOTS): boolean {
  const path = stripTrailingSlash(appPath).normalize("NFC");
  const root = matchingPrefix(path, roots);
  if (!root || !path.endsWith(".app")) return false;

  const inside = path.slice(root.length);
  const slash = inside.lastIndexOf("/");
  if (slash === -1) return true;

  const parent = inside.slice(0, slash);
  return !parent.includes(".app/");
}

export function parentLabel(appPath: string, roots: readonly string[] = DEFAULT_ROOTS): string | undefined {
  const path = stripTrailingSlash(appPath).normalize("NFC");
  const root = matchingPrefix(path, roots);
  if (!root) return undefined;

  const inside = path.slice(root.length);
  const slash = inside.lastIndexOf("/");
  if (slash === -1) return undefined;

  return inside.slice(0, slash);
}
