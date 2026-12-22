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
    const fetchFeed = budgetedFeedFetch(50);
    const db = database(env.DB);
    ctx.waitUntil(notifyDelayedChats(db));
    ctx.waitUntil(
      collect(db, env, {
        scheduledTime: event.scheduledTime,
        limit:
          new Date(event.scheduledTime).getUTCMinutes() % 10 === 0 ? 40 : 12,
        read: (source) => readFeed(source, fetchFeed),
      })
        .then(async (view) => {
          if (!view)
            await db.run(
              "INSERT INTO operations_log(created,actor,action,reference,detail) VALUES(?, 'Collector','Collection skipped',?,'Another run acquired the collection lease.')",
              Date.now(),
              new Date(event.scheduledTime).toISOString(),
            );
        })
        .catch(async (error) => {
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
