import { notifyDelayedChats } from "./support.mjs";
import { api } from "./api.mjs";
import { budgetedFeedFetch, readFeed } from "./feed.mjs";
import { collect } from "./collect.mjs";
function database(d1) {
  return {
    all: async (sql, ...args) =>
      (
        await d1
          .prepare(sql)
          .bind(...args)
          .all()
      ).results,
    get: (sql, ...args) =>
      d1
        .prepare(sql)
        .bind(...args)
        .first(),
    run: async (sql, ...args) =>
      (
        await d1
          .prepare(sql)
          .bind(...args)
          .run()
      ).meta,
  };
}
export default {
  fetch(req, env) {
    return new URL(req.url).pathname.startsWith("/api/")
      ? api(req, database(env.DB), env)
      : env.ASSETS.fetch(req);
  },
  scheduled(event, env, ctx) {
    // Safe timing events only: no source URLs, error payloads, or private data.
    const started = Date.now();
    const scheduledAt = new Date(event.scheduledTime).toISOString();
    let lastStage = "invoked";
    function diagnostic(stage, counts = {}) {
      try {
        console.log(JSON.stringify({
          event: "clear-skies-collection",
          scheduledAt,
          stage,
          elapsedMs: Date.now() - started,
          ...counts,
        }));
      } catch {
        // Diagnostics must not make a collection fail.
      }
    }
    diagnostic("invoked", { scheduleLagMs: started - event.scheduledTime });
    const fetchFeed = budgetedFeedFetch(50);
    const db = database(env.DB);
    ctx.waitUntil(notifyDelayedChats(db));
    ctx.waitUntil(
      collect(db, env, {
        scheduledTime: event.scheduledTime,
        onStage: (stage, counts) => {
          lastStage = stage;
          diagnostic(stage, counts);
        },
        limit:
          new Date(event.scheduledTime).getUTCMinutes() % 10 === 0 ? 40 : 12,
        read: (source) => readFeed(source, fetchFeed, { tflAppKey: env.TFL_APP_KEY }),
      })
        .then(async (view) => {
          if (view) diagnostic(lastStage === "slot-already-current" ? "already-current" : "completed");
          else diagnostic("skipped", { lastStage });
          if (!view)
            await db.run(
              "INSERT INTO operations_log(created,actor,action,reference,detail) VALUES(?, 'Collector','Collection skipped',?,'Another run acquired the collection lease.')",
              Date.now(),
              new Date(event.scheduledTime).toISOString(),
            );
        })
        .catch(async (error) => {
          diagnostic("failed", { lastStage });
          await db.run(
            "INSERT INTO operations_log(created,actor,action,reference,detail) VALUES(?, 'Collector','Collection failed',?,'Inspect the Worker invocation and verify the latest forecast.')",
            Date.now(),
            new Date(event.scheduledTime).toISOString(),
          );
          throw error;
        }),
    );
  },
};
