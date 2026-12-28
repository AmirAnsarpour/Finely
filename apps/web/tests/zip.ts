import { deflateRawSync } from "node:zlib";

/** A ZIP with the given files, the way spreadsheet programs write one. */
export function zip(files: Record<string, string>) {
  const parts: Buffer[] = []; const directory: Buffer[] = []; let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(content)); const path = Buffer.from(name); const head = Buffer.alloc(30); head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(path.length, 26);
    const entry = Buffer.alloc(46); entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(8, 10); entry.writeUInt32LE(data.length, 20); entry.writeUInt16LE(path.length, 28); entry.writeUInt32LE(at, 42);
    parts.push(head, path, data); directory.push(entry, path); at += 30 + path.length + data.length;
  }
  const list = Buffer.concat(directory); const end = Buffer.alloc(22); end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(Object.keys(files).length, 10); end.writeUInt32LE(list.length, 12); end.writeUInt32LE(at, 16);
  return Buffer.concat([...parts, list, end]);
}
