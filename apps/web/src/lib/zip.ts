import { UserError } from "@/lib/errors";

/** Reads the wanted files of a ZIP through its central directory. The browser itself does the decompression. */
export async function unzip(file: Blob, wants: (path: string) => boolean) {
  const bytes = new Uint8Array(await file.arrayBuffer()); const view = new DataView(bytes.buffer); const files = new Map<string, string>();
  let end = bytes.length - 22; while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new UserError("این فایل یک ZIP سالم نیست.");
  let at = view.getUint32(end + 16, true);
  for (let count = view.getUint16(end + 10, true); count > 0; count--) {
    if (view.getUint32(at, true) !== 0x02014b50) throw new UserError("این فایل یک ZIP سالم نیست.");
    const method = view.getUint16(at + 10, true); const size = view.getUint32(at + 20, true); const nameLength = view.getUint16(at + 28, true); const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (wants(name)) {
      const start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true); const data = bytes.slice(start, start + size);
      files.set(name, method === 0 ? new TextDecoder().decode(data) : await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream("deflate-raw"))).text());
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return files;
}
