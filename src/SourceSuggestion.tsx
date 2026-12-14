import { useState } from "react";
import type { Place, Row } from "./types";

export type SourceLink = { name: string; url: string };
export function providerLinks(p: Place, r: Row): SourceLink[] {
  return [
    ...r.sources.flatMap((s) => [
      { name: s.name, url: s.url },
      { name: s.name + " · Update feed", url: s.feedUrl || "" },
      ...[...(s.updates || []), ...(s.announcements || [])].map((n) => ({
        name: n.title,
        url: n.url,
      })),
    ]),
    ...r.news.map((n) => ({ name: n.title, url: n.url })),
    { name: r.source, url: r.evidence || "" },
    { name: "Service status", url: p.status },
    { name: "Newsroom", url: p.newsroom },
    { name: "Provider website", url: p.website },
    {
      name: p.alternative?.label || "Alternative source",
      url: p.alternative?.url || "",
    },
  ];
}

export function SourceSuggestion({
  target,
  name,
  links,
}: {
  target: string;
  name: string;
  links: SourceLink[];
}) {
  const seen = new Set<string>();
  const options = links.flatMap((link) => {
    if (!link.url || seen.has(link.url)) return [];
    try {
      const url = new URL(link.url);
      if (
        !["https:", "http:"].includes(url.protocol) ||
        url.username ||
        url.password
      )
        return [];
      seen.add(link.url);
      return [{ ...link, host: url.hostname }];
    } catch {
      return [];
    }
  });
  const [kind, setKind] = useState(options.length ? "challenge" : "add"),
    [selected, setSelected] = useState(""),
    [proposed, setProposed] = useState(""),
    [reason, setReason] = useState(""),
    [busy, setBusy] = useState(false),
    [notice, setNotice] = useState("");
  const current = options.some((l) => l.url === selected)
    ? selected
    : options[0]?.url || "";
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setNotice("");
    try {
      const r = await fetch("/api/source-suggestions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          target,
          kind,
          current: kind === "add" ? "" : current,
          proposed: kind === "challenge" ? "" : proposed.trim(),
          reason,
        }),
      });
      if (!r.ok) {
        const body = await r.json();
        throw Error(body.error || "Could not submit. Try again.");
      }
      setProposed("");
      setReason("");
      setNotice("Your suggestion for " + name + " was sent for review.");
    } catch (e) {
      setNotice(
        e instanceof Error ? e.message : "Could not submit. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <details className="source-suggestion">
      <summary>Challenge or suggest an update link</summary>
      <form onSubmit={submit} className="provider-request">
        <label>
          Change for {name}
          <select
            value={kind}
            onChange={(e) => {
              setKind(e.target.value);
              setNotice("");
            }}
            disabled={busy}
          >
            {options.length > 0 && (
              <option value="challenge">Challenge an existing link</option>
            )}
            {options.length > 0 && (
              <option value="replace">Propose a replacement</option>
            )}
            <option value="add">Suggest an additional link</option>
          </select>
        </label>
        {kind !== "add" && (
          <>
            <label>
              Current update source
              <select
                value={current}
                onChange={(e) => setSelected(e.target.value)}
              >
                {options.map((o) => (
                  <option key={o.url} value={o.url}>
                    {o.name} · {o.host}
                  </option>
                ))}
              </select>
            </label>
            <small className="source-address">{current}</small>
          </>
        )}
        {kind !== "challenge" && (
          <label>
            Proposed update link
            <input
              required
              type="url"
              inputMode="url"
              pattern="https?://.+"
              maxLength={2000}
              placeholder="https://"
              value={proposed}
              onChange={(e) => setProposed(e.target.value)}
            />
          </label>
        )}
        <label>
          Why should we review this?
          <textarea
            required
            maxLength={1000}
            rows={3}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </label>
        <button className="primary" disabled={busy || !reason.trim()}>
          {busy ? "Sending…" : "Send for review"}
        </button>
        <p role="status">{notice}</p>
      </form>
      <a className="out" href="#providers/request">
        Suggest a new service and its update link
      </a>
    </details>
  );
}
