# UK daily briefing

On UK Home, **What matters today** leads with up to five practical cards. Urgent personal alerts take precedence. The shortcut opens personal updates or saved places. The coverage count stays beside the saved indicators. Specific alternatives or safety instructions appear alongside the finding when supported. Open each source row for its publisher, evidence type, dates and check time.

National view includes scoped examples. A selected region filters reviewed items by explicit region codes. A London selection gives relevant rail work priority. A council notice stays dated and local. No item establishes an individual journey, residency or eligibility.

## What refreshes automatically

The Worker reuses successful reads from the existing collector. It adds optional fields to the v3 snapshot. The browser requires a current collection, the same London day and a fresh successful source read. Shorter source deadlines win. A failed subsequent attempt prevents reuse. One manual source check cannot reset the collection clock.

| Source | Eligible material | Maximum age of the read |
| --- | --- | --- |
| GOV.UK | Up to eight same-day news updates on selected household topics from 11 registered department Atom feeds. The date indicates an update. Titles link to the department. A topic alone never supplies advice. | 90 minutes |
| Environment Agency | Unique active English flood areas by severity, excluding withdrawn notices. Ambiguous counts are withheld. | 20 minutes |
| Food Standards Agency | Alerts updated today with distribution, original publication date, update and action. | 60 minutes |
| TfL | Selected current line changes with complete evidence for monitored London rail and tram modes. No bus or individual journey inference. | 30 minutes |

The caps are limits, not polling promises. Existing requests, backoff and scheduling still determine availability. The briefing removes duplicate links and titles and skips links already in personal highlights. A quiet day, an old snapshot or an empty section cannot establish that conditions are safe.

The [GOV.UK terms](https://www.gov.uk/help/terms-conditions), [Environment Agency flood monitoring reference](https://environment.data.gov.uk/flood-monitoring/doc/reference) and [Food Standards Agency feed](https://data.food.gov.uk/food-alerts/ui/reference) inform the reuse rules. Credit the departments and agencies and link the [Open Government Licence v3](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Retain the registered TfL attribution. Never promote independent headlines from search results, unlicensed article text or reference-only links into the automatic section.

## Renew the editorial edition

A new full briefing still needs an editor to verify the facts. There is no scheduled writer. Without a fresh edition, only eligible automatic updates remain. Never roll yesterday’s date forward.

### Write the finding first

Give the event, affected area or group, dates and practical consequence in the visible headline, scope and fact. State uncertainty where it matters. Do not send people elsewhere for the answer. For example, specify the closed section and dates of an engineering closure. Give the replacement service only when a dated source names it.

Leave `action` out unless it adds a distinct, supported decision, alternative or protective step. Include applicable conditions. Keep genuine safety instructions. Do not pad a story with advice to consult a map, allow extra time or contact a provider. The validator catches common filler and repeated text. The editor must still assess usefulness and evidence.

If TfL confirms an alternative for a London National Rail item, add an `actionSource` object with `publisher` set to `TfL`, the direct `url` and a dated `date` label. Verify both sources together and expire the item at the earlier cutoff. This is a manually reviewed link and adds no automatic bus coverage.

### Checklist

1. Start from latest main. Prepare a blank draft using the command below. An authorised operator can prepare it for the editor. Keep private notes outside the repository.
2. Open each original publication. Check reuse rights, the named area, timing, eligibility, changes and exceptions. Write short original summaries. Clearly attribute independent reports. Separate a possible effect from a confirmed change. Skip anything uncertain. Keep three to five practical cards when supported, fewer on a quiet day.
3. Give each story an exclusive UTC expiry at or before the next London midnight, earlier for changing conditions. Recheck every retained source and record the real review time in UTC. A London summer day ends at 23:00 UTC on that date. Check the offset on clock-change days.
4. Verify the draft, replace only `shared/uk-edition.json` and review Home at UK national and regional scope. Confirm source links and each action. Test Australia and South Africa. Run the build and suite, and check the results on the data-only PR.
5. Require a reviewed PR and successful checks. Recheck short-lived items before the approved merge. The existing main release deploys the file with the app. Confirm both hosts and the real edition date. If checks or approval are missing, leave the existing expiry rules in place.

### Local preparation

Run from the repository root on a clean branch with the existing dependencies. Use a new path outside the checkout for each draft.

```sh
draft=$(mktemp)
node scripts/uk-edition.mjs prepare > "$draft"
# Edit that file and complete the review before continuing.
node scripts/uk-edition.mjs verify "$draft" && cp "$draft" shared/uk-edition.json
pnpm build && pnpm test
git diff -- shared/uk-edition.json
```

### GitHub editor

An editor with existing repository rights can use **Edit this file** on the edition JSON, paste the complete verified draft and propose it on a new branch. Keep the generated `comparison` block intact. It contains fingerprints of the previous edition’s titles and facts, without carrying the articles forward. A same-day correction keeps the baseline. The first edition has no earlier day to compare. Do not hand-copy a previous file and change the dates.

- Use `YYYY-MM-DD` for the London day and `YYYY-MM-DDTHH:mm:ssZ` for both UTC timestamps. Keep the original date visible in the date text, e.g. “Published 2 Jan 2027”. Older dated evidence may only support context that still applies today.
- Use the exact approved name and direct HTTPS host from [the publisher list](../shared/uk-publishers.json). New publishers require a rights review and code review. Permitted topics are `money`, `government`, `world`, `weather`, `transport`, `scams`, `positive` and `food`.
- Use `regions` for regional stories, an array of [GB region codes](../shared/onboarding.mjs), e.g. `["LON"]`. Give all UK regions only when the evidence warrants it. The scope must name the area in plain English. No personal location is transmitted.
- Use `"pair": "energy"` on the corresponding Ofgem money and GOV.UK government items only. Each part must make sense alone. They separate automatically when geography, expiry or other evidence removes one. Use `"context": true` for a dated local scam example. Positive stories are secondary and may have an empty action.

### Limits of verification

The local verify command requires today’s UK date and an actual new review. It compares the generated baseline against the previous edition in the checkout. For an in-place edit to the tracked file it uses Git HEAD. Verify before committing and repeat from current main if another editor publishes first.

GitHub runs the existing test suite on a shallow checkout. It validates the file and rejects duplicated titles and links, repeated headline or fact fingerprints, invalid sources and regions, future reviews and invalid expiry windows. It cannot independently prove that the submitted comparison block matches the preceding commit. The reviewer must confirm local verification. An expired file stays safe during unrelated releases because the browser drops each item at its cutoff and rejects other UK days.

Validation cannot verify a publisher’s latest facts, rights, relevance or paraphrases. A GitHub editor can submit a data-only change without a separate application, but publication still requires the repository review and deployment path. There is no in-app write endpoint, third-party automation or automatic approval.
