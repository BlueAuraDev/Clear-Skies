// Only the five-character prefix is used in the range request.
export async function appearsOnList(
  value: string,
  signal: AbortSignal,
  request: typeof fetch = fetch,
) {
  const bytes = new TextEncoder().encode(value);
  const hash = await crypto.subtle.digest("SHA-1", bytes);
  bytes.fill(0);
  const hex = Array.from(new Uint8Array(hash), (b) =>
    b.toString(16).padStart(2, "0"),
  )
    .join("")
    .toUpperCase();
  const reply = await request(
    "https://api.pwnedpasswords.com/range/" + hex.slice(0, 5),
    {
      signal,
      credentials: "omit",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      headers: { "Add-Padding": "true" },
    },
  );
  if (!reply.ok) throw Error("Check unavailable");
  const lines = (await reply.text()).trim().split(/\r?\n/);
  if (
    !lines.length ||
    lines.some((line) => !/^([A-F0-9]{35}):\d+$/i.test(line))
  )
    throw Error("Unexpected response");
  return lines.some((line) => {
    const [suffix, count] = line.split(":");
    return suffix.toUpperCase() === hex.slice(5) && Number(count) > 0;
  });
}
