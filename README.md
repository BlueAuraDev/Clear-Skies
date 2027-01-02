# Clear Skies

[Open the Clear Skies public beta](https://clear-skies-b24.pages.dev/)

A service forecast for the United Kingdom, South Africa and Australia. Choose any combination of countries. The overview shows each country’s local time, highest reported level and coverage by sector. Select a sector cell to open its country and sector in the directory. Search, filter and pin places on your device.

## Run the app

Use Node.js 22.13 or later and pnpm 11. From the checkout, run:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open **http://127.0.0.1:8787**. Set `PORT` to use another port. The first page includes a dated saved forecast while the first collection runs. No account or API key is needed. The production service worker makes the app available offline after its first visit. Phone installation needs a reachable HTTPS origin.

For development, run the server on port 8787 and start `pnpm dev` in a second terminal. `pnpm test` runs the offline tests. `pnpm collect` runs a bounded public-feed collection immediately. The server runs one at startup and every ten minutes.

## Personal feed and community reports

Open **Manage providers** to search regional listings and company watchlists, hide providers, and restore them. Preferences are saved in this browser. The new-provider form records a name, coverage area and optional official website for review.

### Review provider requests

Open **Provider admin** in the footer (or `/#admin`) and enter the server’s admin key. The Pending queue shows the submitted name, coverage area, website and date. Choose a sector, verify or clear the website, then select **Approve and add to feed**. **Decline** removes a request from the queue. The status selector shows previous decisions. Only the first decision takes effect.

Approved regional providers appear in the selected country's sector. New worldwide listings appear under **Worldwide providers** in the forecast. Each accepts community reports immediately. Connecting an automated official source remains a separate catalogue change. Approving a request matching an existing name and region keeps the existing listing.

Set `CLEAR_SKIES_ADMIN_TOKEN` in the local ignored `.env` and restart the server. Generate a key with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. The local server applies migration 0006 on startup. For Cloudflare, apply the D1 migrations with `wrangler d1 migrations apply clear-skies --remote` and set the key with `wrangler secret put CLEAR_SKIES_ADMIN_TOKEN`. Use HTTPS on hosted instances. The review API requires the key on every request. The browser discards it when you sign out or leave the admin page.


Open a regional place or expand a company, then choose **Report an incident or view community reports**. Reports contain a problem category and submission time. They are active for 24 hours, then shown as past self-reports until 30 days after submission. Expiry does not confirm that service has recovered. The collector removes expired records. The provider’s forecast uses its existing sources independently of these reports. Shared reporting and requests require the running server.

## Coverage at the 13 December 2026 check

| Country | Directory entries | Visible places | Places with an official service feed or report | Places with a working first-party feed of any kind | Places with a working first-party or local search feed |
| --- | ---: | ---: | ---: | ---: | ---: |
| United Kingdom | 261 | 257 | 46 | 112 | 257 |
| South Africa | 159 | 157 | 17 | 50 | 157 |
| Australia | 224 | 221 | 27 | 63 | 218 |
| **Total** | **644** | **635** | **90** | **225** | **632** |

The three regional directories follow 71 distinct official service feeds, reports and status pages covering 90 country entries. The collector reads shared endpoints once per cycle. Open a place and look under **Where this comes from** for its official status feed, last check and recent dated notices. Notices can describe planned work, resolved issues or events in a different region. Translink's feed omits individual notice dates, so its card links to the current route notices.

The first-party audit also includes publisher feeds. Emergency Alert Australia returned HTTP 403. ASC and the Port of Melbourne did not return a usable feed in this check. The last column counts each place once across its first-party and local search feeds. A working search feed can return zero relevant reports. Nine local entries appear under Coming soon.

The [status-page review](shared/status-page-review.json) records all 20 candidate entries and 44 previously listed entries, including replacement links, subscription endpoints, scope and unresolved checks. The collector reads selected publisher status tables as service bulletins and preserves their wording and service labels. A missing status field leaves the source unavailable.

A follow-up on 27 manual pages and three unreachable listings added seven operational notice sources, four retrospective reports and two regional Uber Eats newsrooms. The four reports retain the publisher’s dates. The UK and Australian newsrooms publish Eats-tagged announcements and do not determine delivery availability. The next review covered the remaining 17 manual entries. All 17 now receive official updates from 16 endpoints. O2 and Virgin Media share one newsroom subscription.

Five of the new sources cover specific services: the hosted Meta Model API, V/Line planned disruptions, Optus business SMS, Telstra Temporary Disaster Roaming and the Symbio major outage register within Aussie Broadband Group. Nationwide’s Open Banking report and SP Energy Networks’ historical fault catalogue retain their document or data processing dates. Nine listings have publisher announcements, including Adobe’s dated bulletin index. The Energex card reads the distinct outage types and statuses from Energy Queensland’s public outage-area dataset and links to Outage Finder for address-level checks. Scheduled, completed and cancelled entries do not count as outages in progress.

The original directory is `shared/coverage-all.json`. Verified status subscriptions discovered on official websites are in `shared/status-subscriptions.json`, with their country-specific place IDs, public page, endpoint and check date. Run `pnpm directory` to rebuild the directory and URL registry. The first 20 GB entries retain their existing IDs. The other entries use their country-prefixed UIDs. Old UK bookmarks, pinned-place IDs and event history are mapped to the new directory.

The audit results are in `shared/feed-verification.json` and `shared/fallback-verification.json`. Run `node scripts/check-sources.mjs` to repeat the public first-party checks. The optional `--fallback` audit checks local Google News editions separately. Google rate-limited the first search sweep. After the retry window, verification finished with a successful recorded check for all 480 original regional search URLs. Search results can change and Google can rate-limit later requests. The collector honours publisher retry delays. After an audit, run `pnpm directory` and `node scripts/save-first-forecast.mjs` to update the saved forecast.

## Companies & AI

Open **Companies & AI** from the main navigation. Search by issuer, AI product, company alias or ticker. The regional search links to matching company records. You can pin companies to My places on the device. The dated snapshot in `shared/company-watchlists.json` records each company’s rank, ticker and source profile for every list it belongs to.

The 13 December 2026 snapshot uses Stock Analysis’s [worldwide](https://stockanalysis.com/list/biggest-companies/), [London](https://stockanalysis.com/list/london-stock-exchange/), [Johannesburg](https://stockanalysis.com/list/johannesburg-stock-exchange/) and [Australian](https://stockanalysis.com/list/australian-securities-exchange/) markets. Each list takes the first 100 distinct issuers by market capitalisation, skipping repeated share classes. Exchange coverage includes secondary trading lines. Market membership does not establish local service impact.

Big Pharma covers 30 listed drugmakers drawn in order from the [pharmaceuticals ranking](https://companiesmarketcap.com/pharmaceuticals/largest-pharmaceutical-companies-by-market-cap/), excluding CVS Health, WuXi AppTec and Lonza for pharmacy retail or contract services. Its country-specific regulator links lead to supply guidance, recalls and shortage reports. An issuer announcement alone cannot establish a medicine shortage.

At the 13 December check, all 376 distinct watchlist entries had a verified news search. Twenty-three also had an official publisher feed, and 34 of the 48 selected major public model and API providers had a verified provider or cloud-platform status feed. Feed verification records a successful read and can include an empty result. Big tech highlights 20 computing, cloud, semiconductor and consumer-tech companies. The app labels provider-wide feeds, wider cloud-platform feeds, official announcements and prototype news searches separately. Feed rows show the last successful check. Companies without a verified machine-readable source remain directory entries. News headlines and company watchlist entries carry no weather rating. The rankings and provider selection are a dated editorial snapshot. Feed checks run independently on the collector schedule.

Three operator watchlists cover payment clearing and settlement (4), telecoms and DNS (5), and pharmaceutical distribution and cold-chain logistics (4). Seven services publish operational notices. Six operators publish company announcements. Each operator links to the official source. The app dates company announcements and retains the latest published headlines between releases. It uses the ECB MID feed for TARGET settlement notices only.

## Reading the forecast

- Each card distinguishes a checked service feed, an official page, company news and news-only coverage. Official HTML pages are links for the reader.
- Only an explicit structured service check can show a sun. Quiet news uses **No recent news reports**. Missing checks remain pending. Civil nuclear, chemicals and defence are sector watches.
- Regulator updates appear under **Sector news** in place details. A related-sector article does not automatically change every organisation in that sector. NCSC and ICO updates can apply across UK sectors. National news stays within its country. The directory supplies search fallbacks for regulators without a verified first-party feed.
- Flood notices concern local conditions. The app displays them as notices and links to the source. It does not label the Environment Agency service as down.
- Three or more current reports within a shared dependency group and country produce one qualified note with links to the named services. A shared cause remains a possibility.
- **Try the fictional replay** opens five worked examples using the same forecast rules as the live cards. Switch levels to compare the country summaries. Rain includes three fictional payment providers in GB, planned power interruptions in South Africa and a broadband disruption in Australia. The replay uses fictional source notices and never changes the real forecast or its history.

[Desktop and mobile screenshots](screenshots/)

## Collection and history

The server reads verified RSS, Atom and API entries. Structured adapters cover Statuspage, TfL, Environment Agency notices, FSA, Eskom and the NSW and Victoria emergency feeds. Public emergency notices describe local conditions. They do not imply that the reporting service is unavailable. Polls share a cache and a lease. The local collector selects up to 60 service sources, 55 publisher or national news sources, 28 regional search fallbacks and 12 company watchlist search fallbacks, with four simultaneous reads. Most service sources become eligible every 10 minutes and news sources every 30 minutes. The historical reports are checked daily and the regional newsrooms added in the manual reviews every six hours. The hosted Worker polls up to 40 sources per ten-minute run, sharing 50 outbound requests including redirects. Five minutes into each cycle, the Worker checks for a completed forecast. If the cycle was missed, it retries with up to 12 due sources. A superseded run cannot overwrite the newer forecast. It interleaves all four source groups and checks the oldest eligible sources in each group first. Sources deferred by the Worker request budget stay due. Capacity and publisher retry delays can lengthen these intervals. The app preserves the timestamp of the last successful source check.

Reports about several places share a classification. Up to ten new items per run can be classified by the test adapter. In this step, the classifier runs only in tests against a mocked JSON response. The running app makes no model requests. Items needing classification remain pending. Structured service indicators can still produce a live level.

The SQLite database under `.data/` stores organisations, sources, feed checks, event history, corrections and snapshots. Local startup applies the schema migrations, including the UK history upgrade. Organisation and event rows have a country column. Sources have one catalogue row per country and one shared polling record per endpoint. The Worker/D1 adapter is included for the existing architecture. No deployment is part of Step 2. The corrections endpoint accepts up to ten valid submissions per minute across the prototype without tracking individuals.

## Personal checks and device storage

The **Am I affected?** panel opens Have I Been Pwned or Mozilla Monitor for an email check on the provider's own site. For a password check, the browser sends only the first five characters of a SHA-1 digest to the free Pwned Passwords range API. It requests padded results, compares the remainder locally, ignores zero-count padding and clears the input after submission. A result covers known public lists only. Clear Skies does not collect a password or email address. Country choices, pinned places and the cached public forecast stay in browser storage.

## Licence and wording review

The feed registry carries the licence notes from the coverage file. GOV.UK and Environment Agency data need attribution under the Open Government Licence. Transport for London data carries the “Powered by TfL Data” attribution. Publisher feeds with unstated reuse terms are limited to source labels, headlines and links in the interface. The file flags Google News search as prototype-only and BBC feeds for non-commercial use. The About screen also describes Australian CC BY 4.0 attribution, the Bureau of Meteorology’s personal and non-commercial RSS terms, and South African government headline-and-link use. Publisher-specific commercial reuse remains unreviewed.

For a headline containing a prohibited word, the panel shows a neutral link to the original article. Controlled templates keep service availability separate from possible security concerns. The replay demonstrates higher levels without making fictional claims about real organisations.

## Browser verification

The review exercises desktop and mobile layouts, keyboard country and sector selection, one-country minimum, local and device dates across all nine time zones, dialog focus return, saved pins, 200% page zoom, reduced motion, offline reload and a mocked password range response. It captures all three summaries at each replay level and the shared-provider example. With Playwright and Chromium available, start the app and run `node scripts/browser-review.cjs`. Set `REVIEW_URL` or `REVIEW_CHROMIUM` for a different local host or browser executable.

The area picker and live model configuration remain future work. Push notifications, native widgets and payments are outside this step.

## Useful today (household preparations)

Open **Useful today** for selected recent food recall notices and, where connected, the GB day-ahead national electricity demand forecast. This public route is separate from the service forecast: it never changes a weather rating or implies stock, local service availability, household tariffs or food safety beyond the official notice. It fetches on demand, with bounded response sizes, deadlines, per-worker cache and in-flight deduplication; there are no extra scheduled collector reads or database migrations. A failed refresh discards the expired cards and shows incomplete coverage.

- UK: [FSA public food alerts](https://data.food.gov.uk/food-alerts/ui/reference), Open Government Licence v3.0, up to five selected recent notices from the latest ten modified records; distribution can vary and Food Standards Scotland is linked separately.
- Great Britain: [NESO day-ahead demand forecast](https://www.neso.energy/data-portal/1-day-ahead-demand-forecast/day_ahead_national_demand_forecast), NESO Open Data Licence; national generation requirement, not actual demand or prices. Target date and publisher clock time are explicit; stale files and invalid forecasting points are rejected. Supported by National Energy SO Open Data.
- Australia: [FSANZ recall alerts](https://www.foodstandards.gov.au/food-recalls/recall-alert), selected factual listing fields (not third-party narrative or images), © Food Standards Australia New Zealand, [CC BY 4.0](https://www.foodstandards.gov.au/legal-policies/copyright); up to five recent notices from the first twelve entries. Distribution is stated per notice.
- South Africa: reference links only, no automated preparation source connected. Water restrictions, retail trends and stock are not automatically inferred in any country. Official links remain in the coverage disclosure, not the morning alerts.

The automated food sample is intentionally limited to the previous seven calendar days and is not an exhaustive list of active recalls. Use the official notices for product, pack and batch details.

## Guided setup and saved countries

Setup is optional, never prevents access to the forecast, and can be edited from My places. Select one or more saved countries (UK, South Africa, Australia) and switch the active forecast independently. Confirm geographic region and optional interests per country. Suggestions are limited to existing listings with identifiable broad national or regional remit; they say what the currently catalogued coverage is, not service availability at a particular address. Nothing is added to My places by recommendation alone: explicitly select and save. Existing saved pins and region preferences are kept when switching/removing a saved country. New devices do not assume personal bank, broadband, retailer or utility provider.

The Australian lookup is fully local in the browser. Based on Australian Bureau of Statistics data, [ASGS Edition 4 2026 allocation files](https://www.abs.gov.au/statistics/standards/australian-statistical-geography-standard-asgs/edition-4-july-2026-june-2031/access-and-downloads/allocation-files), [CC BY 4.0](https://www.abs.gov.au/website-privacy-copyright-and-disclaimer). Rebuild `shared/au-postal-areas.json` from the official MB and POA workbooks using `python scripts/build-au-postcodes.py MB_2026_AUST.xlsx POA_2026_AUST.xlsx`; the derived map retains all candidate states in all 15 published cross-border cases, omits non-spatial balancing codes, and records file checksums. These are approximate statistical Postal Areas, not an Australia Post address dataset. Some postcodes are not represented. Users manually confirm a region; postcode input is never saved or sent to a server. Great Britain also uses a compact local outward postcode district map, made from the current November 2026 [Code-Point Open](https://www.ordnancesurvey.co.uk/products/code-point-open) GB-only product and the ONS April 2025 [district to region lookup V2](https://services1.arcgis.com/ESMARspQHYMw9BZ9/arcgis/rest/services/LAD25_RGN25_EN_LU_v2/FeatureServer/0). The build-time script `python scripts/build-gb-postcodes.py codepo_gb.zip lad-region.json` keeps all candidate regions and drops districts with unmapped units. No exact postcode/address is saved or verified, only the outward district is used transiently. Contains OS data © Crown copyright and database right 2026. Contains Royal Mail data © Royal Mail copyright and database right 2026. Contains National Statistics data © Crown copyright and database right 2026. Source: Office for National Statistics licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). Northern Ireland and South Africa support manual selection, since licensed postcode data was not verified for them. Address-specific checks are performed by the provider on its own page, not by Clear Skies.

The optional install guide links to current Apple/Google web-app instructions. Existing web app manifest and service worker remain unchanged. Installation and notifications are not required; no permission request is added.

The morning region selector and guided setup use one local per-country preference. Existing Australian morning-region choices migrate on first use. Where a report lacks verified incident location, the briefing distinguishes publisher remit from reported impact and keeps uncertain or other-region warnings separately accessible. Region choices also guide My places recommendations. The optional browser smoke `scripts/check-onboarding.cjs` checks the mobile preview workflow with Playwright and Chromium; set REVIEW_URL to an isolated preview, not production.

UK Emergency Alerts: the official [current phone-alert list](https://www.gov.uk/alerts/current-alerts) is published by the GOV.UK Emergency Alerts Service under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/). The public Content API does not serve this delegated service, and the publisher's [linked Atom feed](https://www.gov.uk/alerts/feed.atom) contains historical alerts and is capped at 20 entries in its published source. The collector therefore reads the authoritative current-list page once per eligible check. It requires the current-page identity, licence, expected layout and an explicit empty-list sentence or named current alert cards. It retains exact alert area, broadcast date/time when available and official page link. Source results expire after at most 20 minutes and never outlive the publisher's advertised CDN cache lifetime; empty, failed, stale or unexpected pages never certify public safety or all hazards. No address, device data or credentials are used. Contains public sector information licensed under the Open Government Licence v3.0.

South Australia CFS: [Total Fire Bans and Ratings](https://cfs.sa.gov.au/warnings-restrictions/restrictions/total-fire-bans-ratings/) is the authority's published daily district preparation schedule, not a live warning feed. Its official linked [CFS district XML product](https://data.eso.sa.gov.au/prod/cfs/criimson/fireDangerRating.xml) is published by the SA Country Fire Service (SACFS GIS). The [CFS copyright statement](https://www.cfs.sa.gov.au/home/copyright/) licenses CFS website content under CC BY 4.0 except images, trademarks and third-party material. Cite the Government of South Australia, product title, local collection date and exact feed URL; no endorsement. Only CFS-published current-day final district category labels and declared positive ban facts are selected, not underlying BoM weather forecasts/model indices, preliminary future flags, incident positions or emergency CAP messages. Require 15 exact districts and valid paired Adelaide local/UTC effective times; reject malformed, missing, stale or inactive data and day-two preliminary rollover. Expire at the earlier of local midnight, 26 hours after the publisher's paired region issue clock or 20 minutes after collection. The general 10-minute polling cadence cannot promise the five-minute current warning refresh CFS recommends. Read live warnings and local restrictions directly through CFS before relying on this schedule.

### Request a monitoring review

Pins in My places are local preferences and do not change the shared collector. On a current provider report that shows no configured first-party operational feed, a separate **Request monitoring review** action lets a person review and send fixed public provider ID, name, country and request wording as an Improvement in the existing private feedback inbox. No postcode, address, personal identity, account details, screenshots, or free-text context is collected by this action. A one-off existing feedback reference is retained locally so retries reuse the same request ID and users can check the contributor outcome. It does not add a new provider or source, automatically enrol monitoring, vote for scheduler priority, or imply service availability. Existing attempted/unavailable/stale operational feed states remain unchanged; use the existing source challenge or correction workflow for those.

The operator should verify a lawful and suitable official source, scope and actual collection before promoting any provider; multiple requests may be triaged together using the public provider ID, not person-level tracking. Long-tail deliberate directory-only eligibility and any server-side priority/demand changes require separate approved design, tests and recovery planning.

The optional `scripts/check-monitoring-request.cjs` browser smoke targets an isolated preview and mocks every feedback submission; it tests pin/cancel/confirm/retry/receipt and a configured feed without sending requests to production.
