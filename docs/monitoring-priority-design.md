# Shared monitoring eligibility: follow-on design, not implemented

## Current behaviour and review-only MVP

The directory, pins and hidden-provider choices belong to a browser/device. They do not change collector demand. Existing registered feeds retain their current eligibility and priority/backoff rules. The new explicit monitoring-review action sends only public provider ID/name/country and fixed review wording to the existing private feedback queue, with a one-off existing feedback reference for outcome/retry. This is not a subscription, consent to demand analytics, or an auto-enrolment. A reviewer can acknowledge and combine requests by public provider ID without using or collecting person-level details. Existing provider requests for absent directory listings remain a different workflow. Source challenge/correction remains the appropriate route for a failed or stale configured source.

## Proposed future states and review gates

Each public provider has an explicit, separately reviewed eligibility state, not a weather colour:

- **Core followed:** important national/regional public/service sources and their established service scopes. Continue scheduled checks independently of how many people request them.
- **Requested / awaiting verification:** a received request. No automatic extra outbound requests, polling, freshness promise, or all-clear.
- **Requested / verified and followed:** an operator has verified lawful first-party source availability, licence, geography and mapping; actual collection succeeds and schedule/capacity is reviewed. Publish the limited scope, actual last attempt/success and any failure.
- **Directory only:** intentionally no eligible source poll for the listing. It is not the same as no problem, unavailable, expired, or a skipped request budget. A source with an active configured check that fails remains unavailable/stale/unknown and retains its last success. Running historical/news-only checks should not be described as directory-only without explicitly changing eligibility and documentation.

No source should run merely because a pin changed, browser loaded, or a news headline matched. No new person ID, postcode/address, IP/device mapping, counts of users, favourites or receipt-based behavioural telemetry. A provider status and source configuration serve everyone.

## Data and scheduling design for separate approval

Start with a versioned operator-reviewed catalogue of provider ID + eligibility + approved source IDs + scope/review date and decision reason, using the existing registry where possible. If dynamic operations later require persistent state, consider an additive table keyed **only by canonical public provider ID**, with policy state, reason, source configuration revision and review/updated timestamps; a unique request-for-review row per provider can be added only after a separate review. The private existing feedback request itself must not become telemetry or be exposed in a public endpoint. No receipt, user, address or free-text contributor fields in public eligibility data. Store history through existing authorised management log or approved audit table, and publish only policy state, scope and dates.

Collector eligibility must be computed for a distinct shared source URL/identity, not independently for every owner: if any approved core or verified-requested owner still needs it, retain the source and avoid duplicate requests. A directory-only owner of that same shared feed does not establish that owner’s own service availability. Respect the existing verified, due-date, publisher pause/Retry-After, lease and 50-request Worker budget constraints. Separate news/watch-only and operational pools, retain fairness and backpressure, and expose deferred or not checked honestly. Core selections need explicit owner approval and documented country coverage; avoid permanent starvation by giving approved requested sources a bounded share. Never silently drop a formerly followed source.

## Migration, rollback and verification plan

1. Obtain approval for exact state model, reviewed core catalogue, capacity targets, public labels, operator audience, and any database/schema or access changes. No schema change is in this draft.
2. Backup current D1 and catalogue with existing authorised tooling; record backup/restore check timestamps and migration revision, no credentials or private records in logs. Rehearse on a separate staging database using synthetic request examples. Additive migration only: defaults initially preserve legacy eligible sources and current statuses. Do not interpret historical missing checks as deliberate directory-only.
3. Compare current vs proposed due queues with read-only offline replay under the actual request/redirect/lease budgets. Validate shared source ownership, mixed core/long-tail owners, verified requested source not immediately green, failures/stale vs intentional directory-only, rate limiting, retries, priority/fairness and collector freshness. Include country switching, local pin removal, same-provider requests, request review/decline, duplicate receipt, and private access tests. Do not log request body, receipt or sensitive details.
4. Stage separate reviewed release with exact rollback commit and feature flag or equivalent reversible gate. Prove normal forecast freshness/availability and source evidence in browser and direct API. Publish dated scope and coverage, not unverified capacity claims.
5. If freshness or source truthfulness regress, disable new eligibility policy and revert to the prior collector/config while preserving additive records for operator review; recover D1 backup only under approved recovery procedure if necessary. Record outcome and avoid destructive table drops. Review evidence/coverage before re-enabling.

This is a proposal for separate review; it does not change the scheduler, add a database table, or activate a monitoring subscription.
