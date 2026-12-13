import assert from "node:assert/strict";
import { test } from "node:test";
import { rowAccessories } from "../src/row.ts";

test("черта между версией и папкой есть только когда видны обе", () => {
  assert.deepEqual(rowAccessories("24.2.0", "design"), [{ text: "24.2.0" }, { text: "|" }, { text: "design" }]);
  assert.deepEqual(rowAccessories("24.2.0"), [{ text: "24.2.0" }]);
  assert.deepEqual(rowAccessories(undefined, "design"), [{ text: "design" }]);
  assert.equal(rowAccessories(), undefined);
});
