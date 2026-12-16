import { LocalStorage } from "@raycast/api";

export type Folder = {
  id: string;
  name: string;
};

export type Store = {
  folders: Folder[];
  byPath: Record<string, string>;
};

const KEY = "apps-folders";
const SHOW_VERSIONS_KEY = "apps-show-versions";
const SHOW_ARCHITECTURE_KEY = "apps-show-architecture";
const EMPTY: Store = { folders: [], byPath: {} };

export async function loadShowVersions(): Promise<boolean> {
  const raw = await LocalStorage.getItem<string>(SHOW_VERSIONS_KEY);
  return raw !== "0";
}

export async function saveShowVersions(show: boolean): Promise<void> {
  await LocalStorage.setItem(SHOW_VERSIONS_KEY, show ? "1" : "0");
}

/** Off until the user turns it on. A missing key stays off and does not touch the version flag. */
export async function loadShowArchitecture(): Promise<boolean> {
  const raw = await LocalStorage.getItem<string>(SHOW_ARCHITECTURE_KEY);
  return raw === "1";
}

export async function saveShowArchitecture(show: boolean): Promise<void> {
  await LocalStorage.setItem(SHOW_ARCHITECTURE_KEY, show ? "1" : "0");
}

export function newFolderId(): string {
  return `f_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
}

export async function loadStore(): Promise<Store> {
  const raw = await LocalStorage.getItem<string>(KEY);
  if (!raw) return EMPTY;

  try {
    const parsed = JSON.parse(raw) as Partial<Store>;
    const folders = Array.isArray(parsed.folders)
      ? parsed.folders.filter(
          (folder): folder is Folder =>
            !!folder && typeof folder.id === "string" && typeof folder.name === "string" && folder.name.length > 0,
        )
      : [];
    const ids = new Set(folders.map((folder) => folder.id));
    const byPath: Record<string, string> = {};

    if (parsed.byPath && typeof parsed.byPath === "object") {
      for (const [path, folderId] of Object.entries(parsed.byPath)) {
        if (typeof folderId === "string" && ids.has(folderId)) byPath[path] = folderId;
      }
    }

    return { folders, byPath };
  } catch {
    return EMPTY;
  }
}

export async function saveStore(store: Store): Promise<void> {
  await LocalStorage.setItem(KEY, JSON.stringify(store));
}
