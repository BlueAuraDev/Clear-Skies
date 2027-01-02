# UK daily briefing

Home keeps saved services and personal actions first. In the UK, the briefing then picks up to three different topics. Expand it for the location, date, evidence, household implications and source of each item. London prioritises relevant planned rail work. National coverage still includes clearly named regional examples. No item establishes that a specific home or journey is affected.

## What refreshes automatically

The Worker reuses successful reads from the existing collector. It adds optional fields to the v3 snapshot. The browser requires a current collection, the same London day and a fresh successful source read. Shorter source deadlines win. A failed subsequent attempt prevents reuse. One manual source check cannot reset the collection clock.

| Source | Eligible material | Maximum age of the read |
| --- | --- | --- |
| GOV.UK | Up to eight same-day news updates on selected household topics from 11 registered department Atom feeds. The date indicates an update. Titles link to the department and topic rules supply the next step. | 90 minutes |
| Environment Agency | Unique active English flood areas by severity, excluding withdrawn notices. Ambiguous counts are withheld. | 20 minutes |
| Food Standards Agency | Alerts updated today with distribution, original publication date, update and action. | 60 minutes |
| TfL | Selected current line changes with complete evidence for monitored London rail and tram modes. No bus or individual journey inference. | 30 minutes |

The caps are limits, not polling promises. Existing requests, backoff and scheduling still determine availability. The briefing removes duplicate links and titles and skips links already in personal highlights. A quiet day, an old snapshot or an empty section cannot establish that conditions are safe.

The [GOV.UK terms](https://www.gov.uk/help/terms-conditions), [Environment Agency flood monitoring reference](https://environment.data.gov.uk/flood-monitoring/doc/reference) and [Food Standards Agency feed](https://data.food.gov.uk/food-alerts/ui/reference) inform the reuse rules. Credit the departments and agencies and link the [Open Government Licence v3](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Retain the registered TfL attribution. Never promote independent headlines from search results, unlicensed article text or reference-only links into the automatic section.

## Updating the reviewed edition

A full daily news digest needs an editor. There is no scheduled writer, model call or additional feed. Wider news, weather forecasts, planned works, politics and positive stories require a new review whenever they cannot be supported by the structured sources above. Without that review, only qualifying automated items remain.

1. Open each original publication. Verify the territory, times, conditions, source rights and direct link. Use an older publication only for context that still applies today. Preserve its original date. Separate a reported development from a possible household effect. Leave out unsupported results, personal impact and financial predictions.
2. Replace the edition in `shared/uk-edition.json`. Use the actual UK calendar day for `day` and the real UTC review time for `checkedAt`. Recheck every retained story. Never roll yesterday’s dates forward.
3. Give each story a supported `topic`, exact `publisher`, named `scope`, short `headline`, original `fact`, useful `action`, publisher `date`, direct HTTPS `url` and exclusive UTC `expiresAt`. Use an early cutoff for changeable reports and never go past the next London midnight, including during BST. A positive story may omit advice by setting the action to an empty string.
4. Check publisher host and evidence type in `src/uk-briefing.ts`. ITV News is labelled independent. Adding a new publisher requires a rights check, explicit evidence classification and tests. The file is published with the app. Keep private material out.
5. Run `pnpm build` and `pnpm test`. Review Home at national and London scope, expand the sources and check expiry, empty evidence and other countries. The browser regression uses the edition’s review time and synthetic API data so it still exercises the edition after expiry. Submit a reviewed PR and follow the release process. The new edition reaches users only after deployment and only within its verified time window.

The initial 2 January 2027 edition is a dated review. The seven direct citations in the edition are for human verification only. No article scraping or scheduled access to those pages is added.
