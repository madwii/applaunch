import assert from "node:assert/strict";
import { test } from "node:test";
import { isListedApp, parentLabel, searchRoots } from "../src/filter.ts";

test("берёт программы из Applications и System Applications", () => {
  assert.equal(isListedApp("/Applications/Safari.app"), true);
  assert.equal(isListedApp("/System/Applications/Mail.app"), true);
  assert.equal(isListedApp("/Applications/Utilities/Terminal.app"), true);
  assert.equal(isListedApp("/System/Applications/Utilities/Screenshot.app"), true);
  assert.equal(isListedApp("/Applications/Adobe Photoshop 2023/Adobe Photoshop 2023.app"), true);
});

test("прячет служебные программы внутри чужого приложения и чужие папки", () => {
  assert.equal(isListedApp("/Applications/Foo.app/Contents/Helpers/Bar.app"), false);
  assert.equal(isListedApp("/System/Applications/Mail.app/Contents/PlugIns/Thing.app"), false);
  assert.equal(isListedApp("/Users/example/Applications/Example.app"), false);
  assert.equal(isListedApp("/opt/homebrew/Caskroom/foo/Foo.app"), false);
  assert.equal(isListedApp("/Applications"), false);
});

test("настройки выбирают папки поиска", () => {
  assert.deepEqual(searchRoots({ includeApplications: true, includeSystemApplications: true }), [
    "/Applications",
    "/System/Applications",
  ]);

  const home = searchRoots({
    includeApplications: false,
    includeSystemApplications: false,
    extraDirectory: "/Users/example/Applications/",
  });
  assert.deepEqual(home, ["/Users/example/Applications"]);
  assert.equal(isListedApp("/Users/example/Applications/Example.app", home), true);
  assert.equal(isListedApp("/Applications/Safari.app", home), false);
  assert.equal(parentLabel("/Users/example/Applications/Tools/Example.app", home), "Tools");

  assert.deepEqual(
    searchRoots({
      includeApplications: true,
      includeSystemApplications: true,
      extraDirectory: "/Applications/",
    }),
    ["/Applications", "/System/Applications"],
  );
  assert.deepEqual(
    searchRoots({ includeApplications: false, includeSystemApplications: false, extraDirectory: "/" }),
    [],
  );
  assert.deepEqual(searchRoots({ includeApplications: false, includeSystemApplications: false, extraDirectory: "" }), []);
});

test("похожий префикс папки не захватывает чужой путь", () => {
  const roots = ["/Applications", "/Volumes/Disk"];
  assert.equal(isListedApp("/Applications Backup/Safari.app", roots), false);
  assert.equal(isListedApp("/Volumes/Disk-2/Safari.app", roots), false);
  assert.equal(isListedApp("/Applications/Foo.app/Bar.app", roots), true);
  assert.equal(isListedApp("/Applications/Foo.app/Contents/Bar.app", roots), false);
});

test("показывает папку, в которой лежит программа", () => {
  assert.equal(parentLabel("/Applications/Safari.app"), undefined);
  assert.equal(parentLabel("/Applications/Utilities/Terminal.app"), "Utilities");
  assert.equal(
    parentLabel("/Applications/Adobe Photoshop 2023/Adobe Photoshop 2023.app"),
    "Adobe Photoshop 2023",
  );
});
