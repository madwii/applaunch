const MARKER = "kMDItemVersion = ";

export function canonicalAppPath(appPath: string): string {
  const path = appPath.endsWith("/") ? appPath.slice(0, -1) : appPath;
  return path.normalize("NFC");
}

export function versionByPath(stdout: string): Map<string, string> {
  const versions = new Map<string, string>();

  for (const line of stdout.split("\n")) {
    const at = line.lastIndexOf(MARKER);
    if (at === -1) continue;

    const path = canonicalAppPath(line.slice(0, at).trim());
    if (!path.endsWith(".app")) continue;

    let version = line.slice(at + MARKER.length).trim();
    const nextAttribute = version.search(/\s+kMDItem/);
    if (nextAttribute !== -1) version = version.slice(0, nextAttribute).trim();
    if (version.startsWith('"') && version.endsWith('"') && version.length >= 2) {
      version = version.slice(1, -1);
    }
    if (!version || version === "(null)") continue;

    versions.set(path, version);
  }

  return versions;
}
