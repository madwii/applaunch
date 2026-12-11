import assert from "node:assert/strict";
import { test } from "node:test";
import { appsInFolders, folderTitle, lowercaseFolders } from "../src/folders.ts";

type Store = {
  folders: { id: string; name: string }[];
  byPath: Record<string, string>;
};

const store: Store = {
  folders: [
    { id: "f_games", name: "Games" },
    { id: "f_browsers", name: "Browsers" },
    { id: "f_browser_apps", name: "Browser Apps" },
  ],
  byPath: {
    "/Applications/Game.app": "f_games",
    "/Applications/Browser.app": "f_browsers",
    "/Applications/Helper.app": "f_browser_apps",
    "/Applications/Unread.app": "missing",
  },
};

const apps = [
  { path: "/Applications/Game.app", name: "Game" },
  { path: "/Applications/Browser.app", name: "Browser" },
  { path: "/Applications/Helper.app", name: "Helper" },
  { path: "/Applications/Loose.app", name: "Loose" },
];

test("название папки приводится к нижнему регистру", () => {
  assert.equal(folderTitle("  Games  "), "games");
  assert.equal(folderTitle("Browser Apps"), "browser apps");
});

test("существующие папки становятся строчными и склеиваются при совпадении", () => {
  const normalized = lowercaseFolders({
    folders: [
      { id: "f_games", name: "Games" },
      { id: "f_games_2", name: "games" },
      { id: "f_empty", name: "   " },
    ],
    byPath: {
      "/Applications/Game.app": "f_games",
      "/Applications/Other.app": "f_games_2",
      "/Applications/Gone.app": "f_empty",
    },
  });

  assert.equal(normalized.changed, true);
  assert.deepEqual(normalized.store.folders, [{ id: "f_games", name: "games" }]);
  assert.deepEqual(normalized.store.byPath, {
    "/Applications/Game.app": "f_games",
    "/Applications/Other.app": "f_games",
  });
});

test("уже строчные имена не помечаются как изменённые", () => {
  const current: Store = {
    folders: [{ id: "f_games", name: "games" }],
    byPath: { "/Applications/Game.app": "f_games" },
  };
  const normalized = lowercaseFolders(current);
  assert.equal(normalized.changed, false);
  assert.deepEqual(normalized.store, current);
});

test("#games оставляет только программы из папки games", () => {
  const lowered = lowercaseFolders(store).store;
  const found = appsInFolders(apps, lowered, "#games").map((app) => app.name);
  assert.deepEqual(found, ["Game"]);
});

test("# ищет по части имени папки и игнорирует программы без папки", () => {
  const lowered = lowercaseFolders(store).store;
  const found = appsInFolders(apps, lowered, "#browser").map((app) => app.name);
  assert.deepEqual(found, ["Browser", "Helper"]);
  assert.deepEqual(
    appsInFolders(apps, lowered, "#").map((app) => app.name),
    ["Game", "Browser", "Helper"],
  );
  assert.deepEqual(appsInFolders(apps, lowered, "#нет такой"), []);
});
