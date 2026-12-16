import assert from "node:assert/strict";
import { test } from "node:test";
import { rowAccessories } from "../src/row.ts";

test("черта стоит только между видимыми подписями", () => {
  assert.deepEqual(rowAccessories("24.2.0", undefined, "design"), [
    { text: "24.2.0" },
    { text: "|" },
    { text: "design" },
  ]);
  assert.deepEqual(rowAccessories("24.2.0", "Universal", "design"), [
    { text: "24.2.0" },
    { text: "|" },
    { text: "Universal" },
    { text: "|" },
    { text: "design" },
  ]);
  assert.deepEqual(rowAccessories(undefined, "Apple Silicon", "design"), [
    { text: "Apple Silicon" },
    { text: "|" },
    { text: "design" },
  ]);
  assert.deepEqual(rowAccessories("24.2.0"), [{ text: "24.2.0" }]);
  assert.deepEqual(rowAccessories(undefined, undefined, "design"), [{ text: "design" }]);
  assert.equal(rowAccessories(), undefined);
});
