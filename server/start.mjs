import { maxFeedbackBody } from "../shared/feedback.mjs";
import http from "node:http";
import { readFile, stat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve, extname, sep } from "node:path";
import { localDB } from "./local-db.mjs";
import { api } from "./api.mjs";
import { collect } from "./collect.mjs";
const db = localDB(),
  root = fileURLToPath(new URL("../dist", import.meta.url));
const types = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".png": "image/png",
  ".webp": "image/webp",
  ".webmanifest": "application/manifest+json",
};
const port = Number(process.env.PORT || 8787),
  host = process.env.HOST || "127.0.0.1";
const once = () =>
  collect(db, process.env).catch(() =>
    console.error(
      "Collection could not finish. The previous forecast is available.",
    ),
  );
const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://" + req.headers.host);
    if (url.pathname.startsWith("/api/")) {
      const chunks = [];
      let size = 0;
      for await (const chunk of req) {
        size += chunk.length;
        if (
          size >
          (url.pathname === "/api/feedback"
            ? maxFeedbackBody
            : [
                  "/api/support",
                  "/api/admin/support",
                  "/api/feedback/status",
                  "/api/admin/operations",
                  "/api/admin/feedback",
                  "/api/source-suggestions",
                ].includes(url.pathname)
              ? 10000
              : url.pathname === "/api/provider-requests"
                ? 3600
                : 2400)
        ) {
          res.writeHead(413).end();
          return;
        }
        chunks.push(chunk);
      }
      const result = await api(
        new Request(url, {
          method: req.method,
          headers: req.headers,
          body: chunks.length ? Buffer.concat(chunks) : undefined,
        }),
        db,
        process.env,
      );
      res
        .writeHead(result.status, Object.fromEntries(result.headers))
        .end(await result.text());
      return;
    }
    const path = resolve(
      root,
      "." +
        decodeURIComponent(url.pathname === "/" ? "/index.html" : url.pathname),
    );
    if (!path.startsWith(root + sep) || !(await stat(path)).isFile()) {
      res.writeHead(404).end();
      return;
    }
    res
      .writeHead(200, {
        "Content-Type": types[extname(path)] ?? "application/octet-stream",
        "X-Content-Type-Options": "nosniff",
      })
      .end(await readFile(path));
  } catch {
    res.writeHead(404).end("Page unavailable");
  }
});
server.listen(port, host, () => {
  console.log("Clear Skies is running at http://" + host + ":" + port);
  console.info(
    "Classifier not configured. Items needing a check will stay pending.",
  );
  void once();
  setInterval(once, 600000).unref();
});
