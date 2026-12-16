import { open, readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

const HELPERS = new Set(["MacOS", "Frameworks", "PlugIns", "Library", "XPCServices"]);
const CPU_ARM64 = 0x0100000c;
const CPU_X86_64 = 0x01000007;

/** Slices of a Mach-O file, or undefined when the bytes are not Mach-O. */
export function machSlices(buf: Buffer): string[] | undefined {
  if (buf.length < 8) return undefined;
  const head = buf.readUInt32BE(0);
  if (head === 0xcafebabe || head === 0xcafebabf) {
    const count = buf.readUInt32BE(4);
    if (count < 1 || count > 8) return undefined;
    const stride = head === 0xcafebabf ? 32 : 20;
    if (buf.length < 8 + count * stride) return undefined;
    const names: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const name = cpuName(buf.readUInt32BE(8 + index * stride));
      if (name) names.push(name);
    }
    return names;
  }

  const magic = buf.readUInt32LE(0);
  if (magic === 0xfeedfacf || magic === 0xfeedface) {
    const name = cpuName(buf.readUInt32LE(4));
    return name ? [name] : [];
  }
  if (magic === 0xcffaedfe || magic === 0xcefaedfe) {
    const name = cpuName(buf.readUInt32BE(4));
    return name ? [name] : [];
  }
  return undefined;
}

export function labelFromSlices(slices: readonly string[]): string | undefined {
  const found = new Set(slices);
  const arm = found.has("arm64");
  const intel = found.has("x86_64");
  if (arm && intel) return "Universal";
  if (arm) return "Apple Silicon";
  if (intel) return "Intel 64";
  return undefined;
}

export function executableName(plist: Buffer): string | undefined {
  const name = plist.subarray(0, 6).toString("ascii") === "bplist" ? binaryExecutable(plist) : xmlExecutable(plist);
  if (!name || name.includes("/") || name.includes("\0")) return undefined;
  return name;
}

/**
 * Architecture of the file the bundle launches.
 * A script launcher uses a nested app outside helper directories when those nested apps agree.
 */
export async function architectureOfBundle(appPath: string): Promise<string | undefined> {
  const main = await inspectMain(appPath);
  if (main.kind === "label") return main.label;
  if (main.kind !== "script") return undefined;

  const labels = new Set<string>();
  for (const nested of await nestedApps(appPath)) {
    const inner = await inspectMain(nested);
    if (inner.kind === "label" && inner.label) labels.add(inner.label);
  }
  if (labels.size === 1) return [...labels][0];
  return undefined;
}

type Main = { kind: "label"; label?: string } | { kind: "script" } | { kind: "none" };

async function inspectMain(appPath: string): Promise<Main> {
  let name: string | undefined;
  try {
    name = executableName(await readFile(join(appPath, "Contents", "Info.plist")));
  } catch {
    return { kind: "none" };
  }
  if (!name) return { kind: "none" };

  let head: Buffer;
  try {
    head = await readHead(join(appPath, "Contents", "MacOS", name));
  } catch {
    return { kind: "none" };
  }
  const slices = machSlices(head);
  if (!slices) return { kind: "script" };
  return { kind: "label", label: labelFromSlices(slices) };
}

async function nestedApps(root: string): Promise<string[]> {
  const found: string[] = [];
  async function walk(dir: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (!entry.isDirectory() || HELPERS.has(entry.name)) continue;
      const path = join(dir, entry.name);
      if (entry.name.endsWith(".app")) {
        found.push(path);
        continue;
      }
      await walk(path);
    }
  }
  await walk(root);
  return found;
}

async function readHead(path: string): Promise<Buffer> {
  const handle = await open(path, "r");
  try {
    const buf = Buffer.alloc(4096);
    const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await handle.close();
  }
}

function cpuName(cpu: number): string | undefined {
  if (cpu === CPU_ARM64) return "arm64";
  if (cpu === CPU_X86_64) return "x86_64";
  return undefined;
}

function xmlExecutable(plist: Buffer): string | undefined {
  const match = plist
    .toString("utf8")
    .match(/<key>\s*CFBundleExecutable\s*<\/key>\s*<string>([^<]*)<\/string>/);
  const name = match?.[1]?.trim();
  return name || undefined;
}

function binaryExecutable(plist: Buffer): string | undefined {
  if (plist.length < 40) return undefined;
  const trailer = plist.length - 32;
  const offsetSize = plist[trailer + 6];
  const refSize = plist[trailer + 7];
  const count = readInt(plist, trailer + 8, 8);
  const top = readInt(plist, trailer + 16, 8);
  const table = readInt(plist, trailer + 24, 8);
  if (!offsetSize || !refSize || count <= 0 || top < 0 || top >= count || table < 0) return undefined;

  const root = readObject(plist, table, top, offsetSize, refSize, new Set<number>());
  if (!(root instanceof Map)) return undefined;
  const name = root.get("CFBundleExecutable");
  return typeof name === "string" ? name : undefined;
}

function readObject(
  buf: Buffer,
  table: number,
  index: number,
  offsetSize: number,
  refSize: number,
  stack: Set<number>,
): string | Map<string, unknown> | undefined {
  if (stack.has(index)) return undefined;
  stack.add(index);
  try {
    return readObjectAt(buf, table, index, offsetSize, refSize, stack);
  } finally {
    stack.delete(index);
  }
}

function readObjectAt(
  buf: Buffer,
  table: number,
  index: number,
  offsetSize: number,
  refSize: number,
  stack: Set<number>,
): string | Map<string, unknown> | undefined {
  let offset = readInt(buf, table + index * offsetSize, offsetSize);
  if (offset < 0 || offset >= buf.length) return undefined;
  const marker = buf[offset];
  offset += 1;
  const type = marker >> 4;
  let size = marker & 0x0f;

  const readCount = (): number => {
    if (size !== 0x0f) return size;
    const bytes = 1 << (buf[offset] & 0x0f);
    offset += 1;
    const count = readInt(buf, offset, bytes);
    offset += bytes;
    return count;
  };

  if (type === 0x5) {
    const count = readCount();
    return buf.toString("ascii", offset, offset + count);
  }
  if (type === 0x6) {
    const count = readCount();
    let text = "";
    for (let char = 0; char < count; char += 1) text += String.fromCharCode(buf.readUInt16BE(offset + char * 2));
    return text;
  }
  if (type === 0xd) {
    const count = readCount();
    const keys: number[] = [];
    const values: number[] = [];
    for (let entry = 0; entry < count; entry += 1) keys.push(readInt(buf, offset + entry * refSize, refSize));
    offset += count * refSize;
    for (let entry = 0; entry < count; entry += 1) values.push(readInt(buf, offset + entry * refSize, refSize));
    const dict = new Map<string, unknown>();
    for (let entry = 0; entry < count; entry += 1) {
      const key = readObject(buf, table, keys[entry], offsetSize, refSize, stack);
      if (typeof key !== "string") continue;
      dict.set(key, readObject(buf, table, values[entry], offsetSize, refSize, stack));
    }
    return dict;
  }
  return undefined;
}

function readInt(buf: Buffer, offset: number, size: number): number {
  if (offset < 0 || size < 1 || offset + size > buf.length) return -1;
  if (size === 1) return buf[offset];
  if (size === 2) return buf.readUInt16BE(offset);
  if (size === 4) return buf.readUInt32BE(offset);
  if (size === 8) {
    const value = buf.readBigUInt64BE(offset);
    return value > BigInt(Number.MAX_SAFE_INTEGER) ? -1 : Number(value);
  }
  return -1;
}
