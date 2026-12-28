/** The same text always gives the same id, so doing something twice changes one row instead of making two. */
export async function stableId(text: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))).slice(0, 16);
  hash[6] = hash[6] & 0x0f | 0x50; hash[8] = hash[8] & 0x3f | 0x80;
  const hex = [...hash].map((byte) => byte.toString(16).padStart(2, "0")).join("");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
