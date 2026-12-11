const ROOTS = ["/Applications/", "/System/Applications/"];

function stripTrailingSlash(appPath: string): string {
  return appPath.endsWith("/") ? appPath.slice(0, -1) : appPath;
}

export function isListedApp(appPath: string): boolean {
  const path = stripTrailingSlash(appPath);
  const root = ROOTS.find((item) => path.startsWith(item));
  if (!root || !path.endsWith(".app")) return false;

  const inside = path.slice(root.length);
  const slash = inside.lastIndexOf("/");
  if (slash === -1) return true;

  const parent = inside.slice(0, slash);
  return !parent.includes(".app/");
}

export function parentLabel(appPath: string): string | undefined {
  const path = stripTrailingSlash(appPath);
  const root = ROOTS.find((item) => path.startsWith(item));
  if (!root) return undefined;

  const inside = path.slice(root.length);
  const slash = inside.lastIndexOf("/");
  if (slash === -1) return undefined;

  return inside.slice(0, slash);
}
