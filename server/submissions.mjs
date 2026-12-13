export const reply = (data, status = 200, headers = {}) =>
  Response.json(data, {
    status,
    headers: { "Cache-Control": "no-store", ...headers },
  });

export async function readSubmission(req, limit) {
  if (req.headers.get("Origin") !== new URL(req.url).origin)
    return reply({}, 403);
  if (req.headers.get("Content-Type")?.split(";")[0] !== "application/json")
    return reply({}, 415);
  const reader = req.body?.getReader();
  if (!reader) return reply({}, 400);
  let raw = "",
    size = 0;
  const decoder = new TextDecoder();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      return reply({}, 413);
    }
    raw += decoder.decode(value, { stream: true });
  }
  let body;
  try {
    body = JSON.parse(raw + decoder.decode());
  } catch {
    return reply({}, 400);
  }
  return { body };
}

export function validWebsite(value) {
  try {
    const u = new URL(value);
    return (
      ["http:", "https:"].includes(u.protocol) && !u.username && !u.password
    );
  } catch {
    return false;
  }
}
