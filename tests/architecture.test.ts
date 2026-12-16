import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { architectureOfBundle, executableName, labelFromSlices, machSlices } from "../src/architecture.ts";

const ARM64 = Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x0c, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0, 0, 0]);
const INTEL = Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x07, 0x00, 0x00, 0x01, 0, 0, 0, 0, 0, 0, 0, 0]);

function fat(cpus: number[]): Buffer {
  const buf = Buffer.alloc(8 + cpus.length * 20);
  buf.writeUInt32BE(0xcafebabe, 0);
  buf.writeUInt32BE(cpus.length, 4);
  cpus.forEach((cpu, index) => buf.writeUInt32BE(cpu, 8 + index * 20));
  return buf;
}

function bundle(root: string, name: string, executable: string, bytes: Buffer | string): void {
  const app = join(root, name);
  mkdirSync(join(app, "Contents", "MacOS"), { recursive: true });
  writeFileSync(
    join(app, "Contents", "Info.plist"),
    `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict><key>CFBundleExecutable</key><string>${executable}</string></dict></plist>`,
  );
  writeFileSync(join(app, "Contents", "MacOS", executable), bytes);
}

test("срезы Mach-O становятся тремя подписями", () => {
  assert.equal(labelFromSlices(machSlices(ARM64) ?? []), "Apple Silicon");
  assert.equal(labelFromSlices(machSlices(INTEL) ?? []), "Intel 64");
  assert.equal(labelFromSlices(machSlices(fat([0x0100000c, 0x01000007])) ?? []), "Universal");
  assert.equal(machSlices(Buffer.from("#!/bin/bash\n")), undefined);
  assert.deepEqual(machSlices(Buffer.from([0xcf, 0xfa, 0xed, 0xfe, 0x07, 0x00, 0x00, 0x00])), []);
});

test("бинарный Info.plist отдаёт имя запускаемого файла", () => {
  const dir = mkdtempSync(join(tmpdir(), "applaunch-plist-"));
  const xml = join(dir, "Info.plist");
  writeFileSync(
    xml,
    `<?xml version="1.0" encoding="UTF-8"?>
<plist version="1.0"><dict><key>CFBundleExecutable</key><string>News</string><key>CFBundleName</key><string>News</string></dict></plist>`,
  );
  execFileSync("/usr/bin/plutil", ["-convert", "binary1", xml]);
  try {
    assert.equal(executableName(readFileSync(xml)), "News");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("скрипт-оболочка берёт тип вложенной программы и игнорирует служебные каталоги", async () => {
  const dir = mkdtempSync(join(tmpdir(), "applaunch-arch-"));
  try {
    bundle(dir, "Wrap.app", "load", "#!/bin/bash\n");
    bundle(join(dir, "Wrap.app", "Contents", "Game"), "Inner.app", "Inner", fat([0x0100000c, 0x01000007]));
    bundle(join(dir, "Wrap.app", "Contents", "Frameworks"), "Helper.app", "Helper", INTEL);
    assert.equal(await architectureOfBundle(join(dir, "Wrap.app")), "Universal");

    bundle(join(dir, "Wrap.app", "Contents", "Extra"), "Other.app", "Other", ARM64);
    assert.equal(await architectureOfBundle(join(dir, "Wrap.app")), undefined);

    bundle(dir, "Direct.app", "Direct", ARM64);
    bundle(join(dir, "Direct.app", "Contents", "Game"), "Inner.app", "Inner", INTEL);
    assert.equal(await architectureOfBundle(join(dir, "Direct.app")), "Apple Silicon");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
