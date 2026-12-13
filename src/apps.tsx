import {
  Action,
  ActionPanel,
  Alert,
  confirmAlert,
  Form,
  Icon,
  List,
  getPreferenceValues,
  showToast,
  Toast,
  useNavigation,
} from "@raycast/api";
import { useEffect, useMemo, useRef, useState } from "react";
import { parentLabel, ScanChoice, searchRoots } from "./filter";
import { appsInFolders, folderTitle, lowercaseFolders } from "./folders";
import { ListedApp, loadApps } from "./load-apps";
import { Folder, newFolderId, loadShowVersions, loadStore, saveShowVersions, saveStore, Store } from "./storage";

const ALL = "all";

export default function Command() {
  const { push } = useNavigation();
  const [apps, setApps] = useState<ListedApp[]>([]);
  const [store, setStore] = useState<Store>({ folders: [], byPath: {} });
  const [folderId, setFolderId] = useState(ALL);
  const [query, setQuery] = useState("");
  const [isLoading, setIsLoading] = useState(true);
  const [showVersions, setShowVersions] = useState<boolean | null>(null);
  const roots = useMemo(() => searchRoots(getPreferenceValues<ScanChoice>()), []);
  const storeRef = useRef(store);
  storeRef.current = store;

  useEffect(() => {
    let cancelled = false;
    loadShowVersions()
      .then((show) => {
        if (!cancelled) setShowVersions(show);
      })
      .catch(() => {
        if (!cancelled) setShowVersions(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (showVersions === null) return;
    let cancelled = false;
    Promise.all([loadApps(showVersions, roots), loadStore()])
      .then(async ([nextApps, loaded]) => {
        if (cancelled) return;
        const normalized = lowercaseFolders(loaded);
        if (normalized.changed) await saveStore(normalized.store);
        if (cancelled) return;
        setApps(nextApps);
        setStore(normalized.store);
      })
      .catch(async (error: unknown) => {
        await showToast({
          style: Toast.Style.Failure,
          title: "Не удалось прочитать программы",
          message: error instanceof Error ? error.message : "Неизвестная ошибка",
        });
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [showVersions, roots]);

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
        title: "Не удалось сохранить папки",
        message: error instanceof Error ? error.message : "Неизвестная ошибка",
      });
      return false;
    }
  }

  async function createFolder(name: string, assignPath?: string): Promise<boolean> {
    const trimmed = folderTitle(name);
    if (!trimmed) {
      await showToast({ style: Toast.Style.Failure, title: "Нужно название" });
      return false;
    }
    if (storeRef.current.folders.some((folder) => folder.name === trimmed)) {
      await showToast({ style: Toast.Style.Failure, title: "Такая папка уже есть" });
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
      await showToast({ style: Toast.Style.Failure, title: "Нужно название" });
      return false;
    }
    const taken = storeRef.current.folders.some((folder) => folder.id !== id && folder.name === trimmed);
    if (taken) {
      await showToast({ style: Toast.Style.Failure, title: "Такая папка уже есть" });
      return false;
    }
    return update((current) => ({
      ...current,
      folders: current.folders.map((folder) => (folder.id === id ? { ...folder, name: trimmed } : folder)),
    }));
  }

  async function deleteFolder(folder: Folder) {
    const ok = await confirmAlert({
      title: "Удалить папку?",
      message: `«${folder.name}» исчезнет. Программы останутся в списке «All».`,
      primaryAction: { title: "Удалить", style: Alert.ActionStyle.Destructive },
    });
    if (!ok) return;

    await update((current) => {
      const byPath: Record<string, string> = {};
      for (const [path, id] of Object.entries(current.byPath)) {
        if (id !== folder.id) byPath[path] = id;
      }
      return { folders: current.folders.filter((item) => item.id !== folder.id), byPath };
    });
  }

  function askFolderName(heading: string, initial: string, onSave: (name: string) => Promise<boolean>) {
    push(<FolderNameForm heading={heading} initial={initial} onSave={onSave} />);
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
        <List.Dropdown tooltip="Папка" value={folderId} onChange={setFolderId}>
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
            accessories={rowAccessories(showVersions ? app.version : undefined, assigned?.name)}
            actions={
              <ActionPanel>
                <Action.Open title="Открыть" target={app.path} />
                <ActionPanel.Submenu title="В папку" icon={Icon.Folder}>
                  {assigned && (
                    <Action
                      title="Без папки"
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
                    title="Новая папка…"
                    icon={Icon.Plus}
                    onAction={() => askFolderName("Новая папка", "", (name) => createFolder(name, app.path))}
                  />
                </ActionPanel.Submenu>
                <Action.ShowInFinder title="Показать в Finder" path={app.path} />
                {showVersions !== null && (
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
                  </ActionPanel.Section>
                )}
                {selectedFolder && (
                  <ActionPanel.Section>
                    <Action
                      title="Переименовать папку"
                      icon={Icon.Pencil}
                      onAction={() =>
                        askFolderName("Переименовать папку", selectedFolder.name, (name) =>
                          renameFolder(selectedFolder.id, name),
                        )
                      }
                    />
                    <Action
                      title="Удалить папку"
                      icon={Icon.Trash}
                      style={Action.Style.Destructive}
                      onAction={() => deleteFolder(selectedFolder)}
                    />
                  </ActionPanel.Section>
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
              ? "Папка не выбрана"
              : folderSearch
                ? "Папка не найдена"
                : folderId === ALL
                  ? "Программ не найдено"
                  : "В этой папке пусто"
          }
          description={
            roots.length === 0
              ? "Raycast Settings → Extensions → AppLaunch"
              : folderSearch || folderId === ALL
                ? undefined
                : "Переложи сюда программу через действие «В папку»"
          }
        />
      )}
    </List>
  );
}

function rowAccessories(version?: string, folder?: string) {
  const accessories = [];
  if (version) accessories.push({ text: version });
  if (version && folder) accessories.push({ text: "|" });
  if (folder) accessories.push({ text: folder });
  return accessories.length > 0 ? accessories : undefined;
}

function assign(current: Store, path: string, folderId: string): Store {
  return { ...current, byPath: { ...current.byPath, [path]: folderId } };
}

function unassign(current: Store, path: string): Store {
  const byPath = { ...current.byPath };
  delete byPath[path];
  return { ...current, byPath };
}

function FolderNameForm(props: { heading: string; initial: string; onSave: (name: string) => Promise<boolean> }) {
  const { pop } = useNavigation();

  return (
    <Form
      navigationTitle={props.heading}
      actions={
        <ActionPanel>
          <Action.SubmitForm
            title="Сохранить"
            onSubmit={async (values: { name: string }) => {
              const ok = await props.onSave(values.name);
              if (ok) pop();
            }}
          />
        </ActionPanel>
      }
    >
      <Form.TextField id="name" title="Название" defaultValue={props.initial} autoFocus />
    </Form>
  );
}
