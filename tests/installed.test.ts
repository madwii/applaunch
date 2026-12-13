import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { dropMissingAssignments, isInstalledBundle } from "../src/installed.ts";

test("удалённая программа не считается установленной", () => {
  const dir = mkdtempSync(join(tmpdir(), "applaunch-"));
  const present = join(dir, "Example.app");
  mkdirSync(present);
  try {
    assert.equal(isInstalledBundle(present + "/"), true);
    assert.equal(isInstalledBundle(join(dir, "Missing.app")), false);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("запись папки удаляется только у пропавшей программы в живой папке поиска", () => {
  const dir = mkdtempSync(join(tmpdir(), "applaunch-"));
  const goneRoot = join(dir, "Applications");
  const keptRoot = join(dir, "Other");
  mkdirSync(goneRoot);
  mkdirSync(join(keptRoot, "Kept.app"), { recursive: true });
  const gone = join(goneRoot, "Adobe Photoshop 2023", "Adobe Photoshop 2023.app");
  const kept = join(keptRoot, "Kept.app");
  const outside = join(dir, "Unscanned", "Money Pro.app");
  const store = {
    folders: [{ id: "design", name: "design" }],
    byPath: {
      [gone]: "design",
      [kept]: "design",
      [outside]: "personal",
      ["/Volumes/Missing/App.app"]: "personal",
    },
  };
  try {
    const cleaned = dropMissingAssignments(store, [goneRoot, keptRoot, "/Volumes/Missing"]);
    assert.equal(cleaned.byPath[gone], undefined);
    assert.equal(cleaned.byPath[kept], "design");
    assert.equal(cleaned.byPath[outside], "personal");
    assert.equal(cleaned.byPath["/Volumes/Missing/App.app"], "personal");
    assert.equal(cleaned.folders.length, 1);
    assert.equal(dropMissingAssignments(cleaned, []), cleaned);

    const nested = join(goneRoot, "Nested");
    const nestedApp = join(nested, "Gone.app");
    const withParent = dropMissingAssignments(
      { folders: store.folders, byPath: { [nestedApp]: "design" } },
      [goneRoot, nested],
    );
    assert.equal(withParent.byPath[nestedApp], undefined);
    assert.equal(withParent.folders[0].name, "design");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
