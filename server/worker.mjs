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
    ctx.waitUntil(
      collect(database(env.DB), env, {
        limit: 40,
        read: (source) => readFeed(source, fetchFeed),
      }),
    );
  },
};
