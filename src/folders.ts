type Folder = {
  id: string;
  name: string;
};

type Store = {
  folders: Folder[];
  byPath: Record<string, string>;
};

export function folderTitle(name: string): string {
  return name.trim().toLowerCase();
}

export function lowercaseFolders(store: Store): { store: Store; changed: boolean } {
  const kept = new Map<string, string>();
  const remap = new Map<string, string>();
  const folders: Folder[] = [];
  let changed = false;

  for (const folder of store.folders) {
    const name = folderTitle(folder.name);
    if (!name) {
      changed = true;
      continue;
    }
    if (name !== folder.name) changed = true;
    const existing = kept.get(name);
    if (existing) {
      remap.set(folder.id, existing);
      changed = true;
      continue;
    }
    kept.set(name, folder.id);
    remap.set(folder.id, folder.id);
    folders.push({ id: folder.id, name });
  }

  const byPath: Record<string, string> = {};
  for (const [path, id] of Object.entries(store.byPath)) {
    const next = remap.get(id);
    if (!next) {
      changed = true;
      continue;
    }
    byPath[path] = next;
  }

  return { store: { folders, byPath }, changed };
}

export function assign(current: Store, path: string, folderId: string): Store {
  return { ...current, byPath: { ...current.byPath, [path]: folderId } };
}

export function unassign(current: Store, path: string): Store {
  const byPath = { ...current.byPath };
  delete byPath[path];
  return { ...current, byPath };
}

export function removeFolder(current: Store, folderId: string): Store {
  const byPath: Record<string, string> = {};
  for (const [path, id] of Object.entries(current.byPath)) {
    if (id !== folderId) byPath[path] = id;
  }
  return { folders: current.folders.filter((folder) => folder.id !== folderId), byPath };
}

export function appsInFolders<T extends { path: string }>(apps: T[], store: Store, query: string): T[] {
  const tag = query.trim().slice(1).trim().toLowerCase();
  const names = new Map(store.folders.map((folder) => [folder.id, folder.name]));
  return apps.filter((app) => {
    const name = names.get(store.byPath[app.path]) ?? "";
    if (!name) return false;
    return tag.length === 0 || name.includes(tag);
  });
}
