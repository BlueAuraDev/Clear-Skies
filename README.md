# Clear Skies

A local-first UK service forecast. Search for a place, filter by sector and weather level, and open a card to see the source, check time and practical next step. Pin a place from its detail panel to keep it at the top on this device.

## Run the app

Use Node.js 22.13 or later and pnpm 11. From the checkout, run:

```sh
pnpm install --frozen-lockfile
pnpm build
pnpm start
```

Open **http://127.0.0.1:8787**. Set `PORT` to use another port. The first page includes a dated saved forecast while the first collection runs. No account or API key is needed. The production service worker makes the app available offline after its first visit. Phone installation needs a reachable HTTPS origin.

For development, run the server on port 8787 and start `pnpm dev` in a second terminal. `pnpm test` runs the offline tests. `pnpm collect` runs a bounded public-feed collection immediately. The server runs one at startup and every ten minutes.

## Coverage at the 13 December 2026 check

| Measurement | Result |
| --- | ---: |
| Organisations in the supplied directory | 261 |
| Searchable cards across the 13 infrastructure sectors and Retail | 257 |
| Local service entries reserved for a future area picker | 4 |
| Organisations with a working first-party machine-readable source | 78 |
| Organisations with a machine-readable service feed | 14 |
| Organisations with a machine-readable news feed | 69 |
| Distinct first-party endpoints read successfully | 77 |
| Verified Google News search feeds available as prototype fallbacks | 188 |

The 14 and 69 counts overlap. Some organisations share the same endpoint. Checking a feed means the app successfully read its format on the recorded date. It does not establish the completeness of the publisher's reporting. The four local entries remain under Coming soon.

The source of truth is `shared/uk-coverage.json`. Run `pnpm directory` to regenerate the places, sectors and deduplicated feed registry. The original 20 place IDs still work. First-party observations and fallback checks are recorded in `shared/feed-verification.json` and `shared/fallback-verification.json`. To repeat the network audit, run `node scripts/check-sources.mjs`, then `node scripts/check-sources.mjs --fallback`, `pnpm directory` and `node scripts/save-first-forecast.mjs`.

## Reading the forecast

- Each card distinguishes a checked service feed, an official page, company news and news-only coverage. Official HTML pages are links for the reader.
- Only an explicit structured service check can show a sun. Quiet news uses **No recent news reports**. Missing checks remain pending. Civil nuclear, chemicals and defence are sector watches.
- Regulator updates appear under **Sector news** in place details. A related-sector article does not automatically change every organisation in that sector. NCSC and ICO updates can apply across sectors. The directory supplies search fallbacks for regulators without a verified first-party feed.
- Flood notices concern local conditions. The app displays them as notices and links to the source. It does not label the Environment Agency service as down.
- Three or more current reports within a shared dependency group produce one qualified note with links to the named services. A shared cause remains a possibility.
- **Try the fictional replay** opens five worked examples using the same forecast rules as the live cards. Switch levels and open Willow Pay. The Rain example includes three payment services. The replay uses fictional source notices and never changes the real forecast or its history.

[Desktop and mobile screenshots](screenshots/)

## Collection and history

The server reads verified API, RSS and Atom entries, including distinct adapters for Statuspage, TfL, Environment Agency notices and FSA food alerts. Polls share a cache and a lease. Each tick selects up to 14 service sources, 24 publisher or national news sources and seven search fallbacks, with four simultaneous reads. Sources become eligible after 10, 30 or 180 minutes respectively. The oldest eligible sources run first. Capacity and publisher retry delays can lengthen these intervals. The app preserves the timestamp of the last successful source check.

Reports about several places share a classification. Up to ten new items per run can be classified by the test adapter. In this step, the classifier runs only in tests against a mocked JSON response. The running app makes no model requests. Items needing classification remain pending. Structured service indicators can still produce a live level.

The SQLite database under `.data/` stores organisations, sources, feed checks, event history, corrections and snapshots. Local startup applies both schema migrations. The Worker/D1 adapter is included for the existing architecture. No deployment is part of Step 2. The corrections endpoint accepts up to ten valid submissions per minute across the prototype without tracking individuals.

## Personal checks and device storage

The **Am I affected?** panel opens Have I Been Pwned or Mozilla Monitor for an email check on the provider's own site. For a password check, the browser sends only the first five characters of a SHA-1 digest to the free Pwned Passwords range API. It requests padded results, compares the remainder locally, ignores zero-count padding and clears the input after submission. A result covers known public lists only. Clear Skies does not collect a password or email address. Pinned places and the cached public forecast stay in browser storage.

## Licence and wording review

The feed registry carries the licence notes from the coverage file. GOV.UK and Environment Agency data need attribution under the Open Government Licence. Transport for London data carries the “Powered by TfL Data” attribution. Publisher feeds with unstated reuse terms are limited to source labels, headlines and links in the interface. The file flags Google News search as prototype-only and BBC feeds for non-commercial use. Commercial reuse remains unreviewed.

For a headline containing a prohibited word, the panel shows a neutral link to the original article. Controlled templates keep service availability separate from possible security concerns. The replay demonstrates higher levels without making fictional claims about real organisations.

## Browser verification

The review exercises desktop and mobile layouts, keyboard sector selection, dialog focus return, saved pins, 200% page zoom, reduced motion, offline reload and a mocked password range response. It captures each replay level and the shared-provider example. With Playwright and Chromium available, start the app and run `node scripts/browser-review.cjs`. Set `REVIEW_URL` or `REVIEW_CHROMIUM` for a different local host or browser executable.

The area picker and live model configuration remain future work. Push notifications, native widgets and payments are outside this step.
