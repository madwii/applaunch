import assert from "node:assert/strict";
import { test } from "node:test";
import { versionByPath } from "../src/versions.ts";

test("читает версию, в том числе у пути с пробелами", () => {
  const versions = versionByPath(
    [
      "/Applications/Safari.app   kMDItemVersion = 27.2",
      "/Applications/Adobe Photoshop 2023/Adobe Photoshop 2023.app   kMDItemVersion = 24.2.0",
      "/Applications/Quoted.app   kMDItemVersion = \"1.2.3\"",
      "/Applications/Empty.app   kMDItemVersion = (null)",
      "/Users/example/.Trash/Old.app   kMDItemVersion = 1.0",
      "не строка версии",
    ].join("\n"),
  );

  assert.equal(versions.get("/Applications/Safari.app"), "27.2");
  assert.equal(
    versions.get("/Applications/Adobe Photoshop 2023/Adobe Photoshop 2023.app"),
    "24.2.0",
  );
  assert.equal(versions.get("/Applications/Quoted.app"), "1.2.3");
  assert.equal(versions.has("/Applications/Empty.app"), false);
  assert.equal(versions.get("/Users/example/.Trash/Old.app"), "1.0");
  assert.equal(versions.size, 4);

  const again = versionByPath(
    ["/Applications/Safari.app   kMDItemVersion = 1.0", "/Applications/Safari.app   kMDItemVersion = 2.0"].join("\n"),
  );
  assert.equal(again.get("/Applications/Safari.app"), "2.0");
  assert.equal(versionByPath('/Applications/Blank.app   kMDItemVersion = ""').size, 0);
  assert.equal(
    versionByPath(
      "/Applications/Activity Monitor.app   kMDItemVersion = 10.14   kMDItemExecutableArchitectures = (",
    ).get("/Applications/Activity Monitor.app"),
    "10.14",
  );
});
