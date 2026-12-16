import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  List,
  getPreferenceValues,
  open,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { existsSync, watch, type FSWatcher } from "node:fs";
import { useEffect, useMemo, useRef, useState } from "react";
import { parentLabel, ScanChoice, searchRoots } from "./filter";
import { appsInFolders, assign, folderTitle, lowercaseFolders, removeFolder, unassign } from "./folders";
import { dropMissingAssignments } from "./installed";
import { ListedApp, loadApps } from "./load-apps";
import { rowAccessories } from "./row";
import {
  Folder,
  newFolderId,
  loadShowArchitecture,
  loadShowVersions,
  loadStore,
  saveShowArchitecture,
  saveShowVersions,
  saveStore,
  Store,
} from "./storage";

const ALL = "all";

export default function Command() {
  const { push } = useNavigation();
  const [apps, setApps] = useState<ListedApp[]>([]);
  const [store, setStore] = useState<Store>({ folders: [], byPath: {} });
  const [folderId, setFolderId] = useState(ALL);
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [showVersions, setShowVersions] = useState<boolean | null>(null);
  const [showArchitectures, setShowArchitectures] = useState<boolean | null>(null);
  const roots = useMemo(() => searchRoots(getPreferenceValues<ScanChoice>()), []);
  const storeRef = useRef(store);
  storeRef.current = store;

  useEffect(() => {
    let cancelled = false;
    Promise.all([loadShowVersions(), loadShowArchitecture()])
      .then(([versions, architectures]) => {
        if (cancelled) return;
        setShowVersions(versions);
        setShowArchitectures(architectures);
      })
      .catch(() => {
        if (cancelled) return;
        setShowVersions(true);
        setShowArchitectures(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (showVersions === null || showArchitectures === null) return;
    let cancelled = false;
    Promise.all([loadApps(showVersions, roots, showArchitectures), loadStore()])
      .then(async ([nextApps, loaded]) => {
        if (cancelled) return;
        const normalized = lowercaseFolders(loaded);
        const cleaned = dropMissingAssignments(normalized.store, roots);
        if (normalized.changed || cleaned !== normalized.store) await saveStore(cleaned);
        if (cancelled) return;
        setApps(nextApps);
        setStore(cleaned);
      })
      .catch(async (error: unknown) => {
        await showToast({
          style: Toast.Style.Failure,
          title: "Couldn't read the apps",
          message: error instanceof Error ? error.message : "Unknown error",
        });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showVersions, showArchitectures, roots]);

  useEffect(() => {
    if (showVersions === null || showArchitectures === null) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let seq = 0;
    const watchers: FSWatcher[] = [];

    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const id = ++seq;
        void loadApps(showVersions, roots, showArchitectures)
          .then(async (nextApps) => {
            if (cancelled || id !== seq) return;
            setApps(nextApps);
            const cleaned = dropMissingAssignments(storeRef.current, roots);
            if (cleaned === storeRef.current) return;
            await saveStore(cleaned);
            if (cancelled || id !== seq) return;
            storeRef.current = cleaned;
            setStore(cleaned);
          })
          .catch(() => {
            // Keep the list already on screen when a refresh fails.
          });
      }, 400);
    };

    for (const root of roots) {
      try {
        const watcher = watch(root, { recursive: true }, refresh);
        watcher.on("error", () => watcher.close());
        watchers.push(watcher);
      } catch {
        // The extra folder may be missing. The scan already skips it.
      }
    }

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
      for (const watcher of watchers) watcher.close();
    };
  }, [showVersions, showArchitectures, roots]);

  useEffect(() => {
    if (folderId !== ALL && !store.folders.some((folder) => folder.id === folderId)) {
      setFolderId(ALL);
    }
  }, [folderId, store.folders]);

  const visible = useMemo(() => {
    if (folderId === ALL) return apps;
    return apps.filter((app) => store.byPath[app.path] === folderId);
  }, [apps, folderId, store.byPath]);

  async function update(recipe: (current: Store) => Store): Promise<boolean> {
    const next = recipe(storeRef.current);
    try {
      await saveStore(next);
      storeRef.current = next;
      setStore(next);
      return true;
    } catch (error: unknown) {
      await showToast({
        style: Toast.Style.Failure,
        title: "Couldn't save the folders",
        message: error instanceof Error ? error.message : "Unknown error",
      });
      return false;
    }
  }

  async function createFolder(name: string, assignPath?: string): Promise<boolean> {
    const trimmed = folderTitle(name);
    if (!trimmed) {
      await showToast({ style: Toast.Style.Failure, title: "Name is required" });
      return false;
    }
    if (storeRef.current.folders.some((folder) => folder.name === trimmed)) {
      await showToast({ style: Toast.Style.Failure, title: "That folder already exists" });
      return false;
    }

    const id = newFolderId();
    return update((current) => {
      const byPath = { ...current.byPath };
      if (assignPath) byPath[assignPath] = id;
      return { folders: [...current.folders, { id, name: trimmed }], byPath };
    });
  }

  async function renameFolder(id: string, name: string): Promise<boolean> {
    const trimmed = folderTitle(name);
    if (!trimmed) {
      await showToast({ style: Toast.Style.Failure, title: "Name is required" });
      return false;
    }
    const taken = storeRef.current.folders.some((folder) => folder.id !== id && folder.name === trimmed);
    if (taken) {
      await showToast({ style: Toast.Style.Failure, title: "That folder already exists" });
      return false;
    }
    return update((current) => ({
      ...current,
      folders: current.folders.map((folder) => (folder.id === id ? { ...folder, name: trimmed } : folder)),
    }));
  }

  async function deleteFolder(folder: Folder) {
    const ok = await confirmAlert({
      title: "Delete folder?",
      message: `"${folder.name}" will be removed. Apps stay in All.`,
      primaryAction: { title: "Delete", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;

    await update((current) => removeFolder(current, folder.id));
  }

  function askFolderName(heading: string, initial: string, onSave: (name: string) => Promise<boolean>) {
    push(<FolderNameForm heading={heading} initial={initial} onSave={onSave} />);
  }

  async function launch(path: string) {
    if (!existsSync(path)) {
      setApps((current) => current.filter((app) => app.path !== path));
      await showToast({ style: Toast.Style.Failure, title: "App is no longer installed" });
      return;
    }
    await open(path);
  }

  const selectedFolder = store.folders.find((folder) => folder.id === folderId);
  const folderSearch = query.trimStart().startsWith("#");
  const shown = folderSearch ? appsInFolders(apps, store, query) : visible;

  return (
    <List
      isLoading={isLoading}
      searchText={query}
      onSearchTextChange={setQuery}
      filtering={!folderSearch}
      searchBarPlaceholder="Search apps or #folder"
      searchBarAccessory={
        <List.Dropdown tooltip="Folder" value={folderId} onChange={setFolderId}>
          <List.Dropdown.Item title="All" value={ALL} icon={Icon.AppWindow} />
          {store.folders.map((folder) => (
            <List.Dropdown.Item key={folder.id} title={folder.name} value={folder.id} icon={Icon.Folder} />
          ))}
        </List.Dropdown>
      }
    >
      {shown.map((app) => {
        const assigned = store.folders.find((folder) => folder.id === store.byPath[app.path]);
        const where = parentLabel(app.path, roots);
        return (
          <List.Item
            key={app.path}
            title={app.name}
            subtitle={where}
            icon={{ fileIcon: app.path }}
            accessories={rowAccessories(
              showVersions ? app.version : undefined,
              showArchitectures ? app.architecture : undefined,
              assigned?.name,
            )}
            actions={
              <ActionPanel>
                <Action title="Open" icon={Icon.ArrowRight} onAction={() => void launch(app.path)} />
                <ActionPanel.Submenu title="Move to folder" icon={Icon.Folder}>
                  {assigned && (
                    <Action
                      title="No folder"
                      icon={Icon.Minus}
                      onAction={() => update((current) => unassign(current, app.path))}
                    />
                  )}
                  {store.folders.map((folder) => (
                    <Action
                      key={folder.id}
                      title={folder.name}
                      icon={folder.id === assigned?.id ? Icon.Check : Icon.Folder}
                      onAction={() => update((current) => assign(current, app.path, folder.id))}
                    />
                  ))}
                  <Action
                    title="New folder…"
                    icon={Icon.Plus}
                    onAction={() => askFolderName("New folder", "", (name) => createFolder(name, app.path))}
                  />
                </ActionPanel.Submenu>
                <Action.ShowInFinder title="Show in Finder" path={app.path} />
                {showVersions !== null && showArchitectures !== null && (
                  <ActionPanel.Section>
                    <Action
                      title="Show version"
                      icon={showVersions ? Icon.Check : Icon.Circle}
                      onAction={() => {
                        const next = !showVersions;
                        setShowVersions(next);
                        void saveShowVersions(next);
                      }}
                    />
                    <Action
                      title="Show architecture"
                      icon={showArchitectures ? Icon.Check : Icon.Circle}
                      onAction={() => {
                        const next = !showArchitectures;
                        setShowArchitectures(next);
                        void saveShowArchitecture(next);
                      }}
                    />
                  </ActionPanel.Section>
                )}
                {selectedFolder && (
                  <FolderActions
                    onRename={() =>
                      askFolderName("Rename folder", selectedFolder.name, (name) =>
                        renameFolder(selectedFolder.id, name),
                      )
                    }
                    onDelete={() => deleteFolder(selectedFolder)}
                  />
                )}
              </ActionPanel>
            }
          />
        );
      })}
      {!isLoading && shown.length === 0 && (
        <List.EmptyView
          title={
            roots.length === 0
              ? "No folder selected"
              : folderSearch
                ? "No folder found"
                : folderId === ALL
                  ? "No apps found"
                  : "This folder is empty"
          }
          description={
            roots.length === 0
              ? "Raycast Settings → Extensions → AppLaunch"
              : folderSearch || folderId === ALL
                ? undefined
                : "Move an app here with Move to folder"
          }
          actions={
            selectedFolder && !folderSearch ? (
              <ActionPanel>
                <FolderActions
                  deleteFirst
                  onRename={() =>
                    askFolderName("Rename folder", selectedFolder.name, (name) =>
                      renameFolder(selectedFolder.id, name),
                    )
                  }
                  onDelete={() => deleteFolder(selectedFolder)}
                />
              </ActionPanel>
            ) : undefined
          }
        />
      )}
    </List>
  );
}

function FolderActions(props: { onRename: () => void; onDelete: () => void; deleteFirst?: boolean }) {
  const rename = <Action title="Rename folder" icon={Icon.Pencil} onAction={props.onRename} />;
  const remove = (
    <Action title="Delete folder" icon={Icon.Trash} style={Action.Style.Destructive} onAction={props.onDelete} />
  );
  return (
    <ActionPanel.Section>
      {props.deleteFirst ? remove : rename}
      {props.deleteFirst ? rename : remove}
    </ActionPanel.Section>
  );
}

function FolderNameForm(props: { heading: string; initial: string; onSave: (name: string) => Promise<boolean> }) {
  const { pop } = useNavigation();

  return (
    <Form
      navigationTitle={props.heading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Save"
            onSubmit={async (values: { name: string }) => {
              const ok = await props.onSave(values.name);
              if (ok) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Name" defaultValue={props.initial} autoFocus />
    </Form>
  );
}
