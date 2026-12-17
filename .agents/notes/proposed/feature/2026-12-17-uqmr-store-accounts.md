# Agent Note: Accounts and user metrics for the free UQMR store edition

Status: proposed

English | [中文](2026-12-17-uqmr-store-accounts.zh.md)

## Problem

UQMR plans to distribute its desktop app for free. The team wants to count registrations, maintain verified email addresses and understand regional reach. Researchers need to know what an account offers, whether papers survive sign-out, what works offline and whether the operator receives papers, conversations or model credentials.

This proposal assumes a Windows x64 launch for users in mainland China through Microsoft Store. The store, operator, vendors and domain still need confirmation. This is a design for review. The software would be free. Model providers chosen by users may charge separately.

## Proposal

**Require sign-in for free account services.** Give “Register or sign in for free” prominence. A single account lets users restore public paper feed subscriptions across devices and manage signed-in devices. Keep “Use on this computer only” available. Local capabilities keep working and cloud services verify every request. If the first release cannot offer a useful account feature, use aggregate store reports to assess demand and defer email collection.

**A distribution profile can require sign-in before using the store edition.** Enable this strict mode only if core functionality depends on the account, the team has documented why and legal and store reviews have cleared it. Counting users, mapping regions or building a mailing list alone does not establish necessity. [Articles 6, 13, 16 and 17 of the Personal Information Protection Law](https://nmca.miit.gov.cn/zwgk/zcwj/flfg/art/2021/art_0bb3c8d9e620423fb4deeb85e1b751c5.html) address purpose, minimization, lawful grounds, notice and limits on refusing service when people decline unnecessary processing. Declining region reporting or analytics, or withdrawing marketing consent, has no effect on free access.

| Entry point | Recommended mode | Strict mode after approval |
|---|---|---|
| First launch | Sign in or choose local use | Verify online before opening the research workspace |
| Local library, existing monitoring, user-configured models | No UQMR account required. Network features still depend on sources and providers. | Valid session or offline allowance |
| Restore public feeds and manage devices | Sign in online | Sign in online. Offline credentials cannot call cloud APIs. |
| Privacy, help, deletion entry and local export | Always reachable. Local permissions still apply to export. | Same, with online reauthentication for deletion |
| Source builds, standalone CLI and self-hosted Web | Keep the current launch paths | Same. Official cloud services authenticate each request. |

Both modes use one service. Strict mode controls normal startup of the official package. People can compile the public source or start the runtime independently as local administrators. **The dashboard can count verified accounts** but cannot infer unique people or enforce sign-in across all open-source copies.

### 1. User journey and interface

Keep the dolphin and purple accent. Place sample paper cards with fictional data on the left and a white sign-in card about 380 pixels wide on the right. Hide the illustration in narrow windows. Use short fades, dark and high-contrast themes, keyboard navigation and reduced motion. Pair icons with text for every status.

1. **Welcome.** Lead with “Sign in to UQMR to restore public paper feeds across computers.” Explain beside the field that email verifies identity and protects the account, while papers and conversations stay out of the account service. Link the terms and privacy notice. Leave any required confirmation unchecked. Keep marketing and analytics separate.
2. **Email verification.** Ask for one address. Use “Send code” and the same response for all addresses. Support pasting six digits, correcting the address, a resend countdown and accessible errors. Existing users sign in after verification. Tell new users that first verification creates a free account and record terms acceptance before creation. Sending a code or failing verification does not add a user.
3. **First sign-in.** Offer an optional country or region, followed by an optional province-level region for mainland China. Leave both blank. Explain the distribution analysis, allow skipping and obtain a separate confirmation before saving. Never prefill from IP, email domain, language or GPS.
4. **Subscription restore.** Leave backup off. On request, send only built-in public feed IDs. Show differences on another computer and ask before merging. Keep local settings, custom URLs, search terms, research interests, titles and full text out of sync. Feed choices can still reveal interests, so provide a control to disable sync and delete the cloud copy.
5. **Account center.** Open from the masked address in the sidebar footer. Group controls under Profile, Devices and security, and Privacy and data. Include email changes, region removal, device list, remote sign-out, export, sign-out and permanent deletion. Generate an initial avatar locally.
6. **Email changes and loss of access.** Verify both addresses and notify the old address. Direct users who lose access to their email provider first. Support staff cannot transfer accounts on the strength of a name or paper screenshot alone. Local export remains available subject to OS permissions.

### 2. Integration with UQMR

The [desktop main process](../../../../apps/desktop/src/main.ts) starts the [local runtime](../../../../apps/desktop/src/runtime.ts) and loads its loopback page. Retain the [desktop shell design](../../implemented/architecture/2026-12-10-desktop-electron-host-over-web-runtime.md). Keep account changes in the distribution layer and an independent service, leaving the upstream agent loop, model protocols and paper database intact.

| Layer | Responsibilities | Data kept out |
|---|---|---|
| Electron main and restricted preload | Load the local welcome page, verify sessions, manage credentials and control child startup | Mail credentials and server signing keys |
| Local Web account plugin | Show masked profile and session status, request specific account actions | Refresh tokens and arbitrary remote requests |
| Separate HTTPS API | Verify email, manage sessions, profiles, subscriptions, deletion and audits | PDF root, library, conversations, workspace and model keys |
| Aggregation jobs and separate admin site | Deduplicate counts, handle support requests and inspect audits | Full email lists for ordinary operators and raw research data |

In strict mode load a packaged welcome page, check the session or offline credential in the main process, start the local service on success and wait for readiness before showing the workspace. Local use also starts it in the recommended mode. Validate cloud identity and local Web access independently. Retain loopback binding and origin checks. Review authorization for local mutations, downloads and streams. Isolate context, sandbox the sign-in window, disable Node integration and validate preload operations, arguments and the calling window. External pages cannot inspect sessions.

**Local ownership** follows the OS user and UQMR home. Keep the existing `~/.uqmr` or `UQMR_HOME` per OS user. Never move files silently based on email. Warn that changing accounts under one OS login can leave local files visible. Recommend separate OS users on shared machines. On sign-out prompt users to save work, stop account requests and sync, then clear credentials and profile caches. Strict mode also stops the runtime process tree. Never delete the configured PDF root.

The [anonymous identifier](../../../../packages/identity/anonymous-user-id/README.md) belongs to a local home and may appear in feedback and model requests. Never link it to the account email or backfill history. Audit telemetry, feedback, model request headers, crash reports and plugin traffic separately. Disabling telemetry alone establishes nothing about other paths. Explain transfers to third-party models separately in model settings.

### 3. Sign-in, offline use and failure handling

Use email one-time codes to avoid storing passwords. Tune these initial limits against delivery and abuse data. Follow [OWASP authentication guidance](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html) on consistent public responses and layered rate limiting.

| Stage | Behavior and failure handling |
|---|---|
| Send | Generate a random challenge ID and six random digits on the server. Start with 60 seconds between sends and five per hour per address. Add network limits and a global mail cost ceiling. Prefer extra challenges on shared campus networks to blocking a whole school. |
| Verify | Expire codes in five minutes or after five attempts. A resend invalidates the previous code. Store a keyed digest bound to email, purpose and challenge. Consume it atomically. Use a unique index and transaction to handle concurrent registration. |
| Online session | Access tokens last 15 minutes. Refresh sessions last at most 30 days. Rotate refresh tokens and detect reuse. Coordinate concurrent refreshes and revoke the session family on suspicious reuse. Require recent reauthentication for email changes, export and deletion. |
| Local storage | Hold access tokens in main-process memory. Encrypt refresh tokens using [Electron safeStorage](https://www.electronjs.org/docs/latest/api/safe-storage) and keep ciphertext in private app storage. Exclude tokens from command lines, environment, Web storage and logs. Require a new login next time if encryption is unavailable. Malware running as the same Windows user remains a risk. |
| Strict offline use | Require an online first login. Issue a signed launch credential bound to an installation public key for at most seven days after online verification. Check signature, audience, expiry and local key. Show time remaining during outages. Reject known revocations, invalid signatures and clear clock rollback. Keep help and export after expiry. |
| Sign-out and revocation | Revoke the current session online. Offline, immediately erase local credentials and explain how to revoke the remote session elsewhere. Offline clients observe remote revocation when next connected or at expiry. Never extend an offline window offline. |

Control the sending domain and configure SPF, DKIM and DMARC. Monitor bounces and complaints. Keep marketing out of verification emails. During mail outages retain local access, retries, status information and support. Prohibit universal codes, fixed reviewer passwords and hidden bypass switches.

### 4. Data and retention

Start with one TypeScript service, managed PostgreSQL, transactional mail and scheduled aggregates. Use database transactions and expiring counters at low traffic. Add Redis if shared rate limiting becomes a bottleneck. Isolate production, tests and store review. These are design targets. Separate records subject to statutory retention.

| Storage | Minimum fields | Retention and access |
|---|---|---|
| `accounts` | Random account ID, encrypted email, lookup HMAC, verification time, status, channel, creation time | For the life of the account. Trim surrounding spaces and normalize domain case. Preserve dots and plus tags. Separate encryption and lookup keys. Protect the lookup digest as personal data. |
| `profiles` | Account ID, optional country or region code, province code, update time | Current value only. Keep no location history after removal. |
| `consents` | Account ID, purpose, notice version, choice and time | Record terms, regional statistics, activity, sync and marketing separately. Marketing defaults off. Stop processing on withdrawal. Retain evidence for the approved period. |
| `challenges`, `sessions` | Challenge digest, expiry, attempts, refresh digest, family, random device ID, revocation status | Expire and purge challenges. Clear active credentials on expiry or revocation. Keep risk records separate. No hardware serials. |
| `subscriptions` | Account ID, built-in feed ID, revision | Save only on request. Remove on disable-and-delete or account deletion. |
| `active_days`, `daily_metrics` | Optional unique account and date pairs, grouped counts without identifiers | Keep pairs for 35 days to deduplicate monthly activity. Delete on withdrawal. Review aggregate re-identification and small groups monthly, with a 24-month initial limit. |
| Security and admin audits | Time, event, operator, object alias, outcome and ticket | Separate access from analytics. Determine which network logs require at least six months of retention under the [Cybersecurity Law](https://sdca.miit.gov.cn/zwgk/fgbz/art/2026/art_4815dd4ec11d454783b83a91502a3cc7.html). Never use them for regional profiling. |

Use registration emails for access, security notices and support initiated by the user. Operations sees totals. Support sees masked addresses with ticket-based exact search. Require reauthentication, approval, temporary grants and audit for full addresses. Disable bulk exports. Send newsletters only to separate active subscribers, with unsubscribe links.

### 5. Operations dashboard and definitions

Show four cards for registered accounts, registrations today, 30-day active accounts and region completion. Below them show registration trends, horizontal bars for regions and missing values. Offer date and channel filters, last refresh, time zone and coverage. Keep email search on a separate support page.

| Metric | Rule |
|---|---|
| Downloads | Use the store report with its period and definition. Keep downloads separate from accounts and never join store identifiers to email. |
| Registered accounts | Verified production accounts still present at cutoff. Identify suspended accounts separately. Exclude internal and review fixtures. Multiple devices, reinstalls and address changes retain one account. A person may hold several addresses. |
| Registrations today | First successful verification and creation in Beijing time. Exclude resends, returning users and changes of address. A new registration after deletion counts again. Keep no deleted-address blacklist for deduplication. |
| Region | Use current self-reports from eligible accounts only. Completion divides respondents by registered accounts. Label regional share denominators and show unknowns separately. Merge cells below ten people and restrict cross-filtering and differencing. |
| Daily and monthly activity | Count consenting accounts entering the online research workspace once per server day. No task details. Monthly activity is the distinct union over 30 days. Exclude unreported offline use and nonparticipants. Display sample coverage. |

With 1,000 fictional accounts, 600 responses and 120 reports of Guangdong, show 60% completion, 20% of respondents, 12% of registered accounts and 400 unknowns. Do not extrapolate to all installations. A release focused on scale and geography can omit activity and marketing entirely.

### 6. API and operations

Only contact the HTTPS service configured in the official package. Resolve users from sessions and reject requests naming another account in the body. Prefix endpoints with `/v1`. Request logs contain only request ID, route template, status and latency.

| Endpoint | Behavior |
|---|---|
| `POST /auth/challenges`, `POST /auth/verify` | Return a challenge ID and resend time, then a session and first-registration flag. Use idempotency keys. Avoid exposing account existence through errors. |
| `POST /auth/refresh`, `POST /auth/logout`, `GET /sessions`, `DELETE /sessions/{id}` | Rotate, sign out, list and revoke owned sessions. Check status on every request. |
| `GET /me`, `PATCH /me/region`, `PUT /me/consents/{purpose}` | Return profile, accept null to clear region and check purpose, version and time of authorization. |
| `PUT /me/subscriptions`, `DELETE /me/subscriptions`, `POST /me/active-day` | Check revision on writes. Return 409 for manual merge. Accept activity only with consent, at most once daily per account. |
| `POST /me/export`, `DELETE /me` | Reauthenticate for a personal copy or deletion receipt. Encrypt exports, provide one short-lived download and purge within 24 hours. |
| `GET /admin/metrics`, `POST /admin/accounts/search` | Separate domain, multifactor admin login and role checks. Put searches in the body. Keep addresses out of URLs and logs. |

Explain cloud deletion, retained local files and offline delay before confirmation. Immediately disable access, revoke sessions and stop sync and mail. Target seven days for live and processor copies. Rotate backups within 30 days. Replay a restricted deletion ledger before reopening a restored service. Restrict records under statutory holds or technically infeasible deletion to storage and protection. Reflect deadlines and exceptions in contracts and privacy notices under [Articles 21–24 of the Network Data Security Management Regulations](https://www.cac.gov.cn/2024-09/30/c_1729384452307680.htm).

Alert on delivery failure, code abuse, suspicious admin searches, overdue deletion and restore failures. Separate keys from databases and rehearse rotation and recovery. Contain incidents, preserve necessary evidence, assess impact and meet reporting and notification duties. Never log codes, access tokens, email bodies or entire requests.

### 7. Store submission and rollout

1. **Define distribution.** Confirm operator, privacy and support contacts, markets, hosting and mail vendors. Prefer domestic storage and delivery initially. Inspect subcontractors, logs, backups and cross-border paths. Document purpose, basis, scope, retention and recipients under the [Personal Information Protection Law](https://nmca.miit.gov.cn/zwgk/zcwj/flfg/art/2021/art_0bb3c8d9e620423fb4deeb85e1b751c5.html). Complete prior impact assessments where applicable, including entrusted processing. Do not target registration at children under 14 until guardian consent and special rules are ready. Check domain, network filing and real identity obligations. Email verification establishes access to a mailbox only.
2. **Confirm eligibility.** The [current packaging configuration](../../../../apps/desktop/electron-builder.yml) targets NSIS x64. Apply [Microsoft Store EXE requirements](https://learn.microsoft.com/en-us/windows/apps/publish/publish-your-app/msi/app-package-requirements) to the versioned direct HTTPS URL, standalone offline installer, silent installation and PE signatures, including bundled Node, Electron, CLI tools and native dependencies. Review licenses, trademark and redistribution rights.
3. **Prepare review.** [Microsoft Store Policies](https://learn.microsoft.com/en-us/windows/apps/publish/store-policies) cover privacy and security in 10.5 and include API secret keys under 10.8.3. If core features require users to supply model keys, prepare a company developer account and confirm applicability. Disclose live generative AI under 11.16 and provide reporting and response procedures. Supply an isolated working demo account, a route to obtain dynamic codes, fictional data and a review path without payment. Describe file access, scripts, plugins and external connections.
4. **Review other obligations.** Assess the [Interim Measures for Generative AI Services](https://www.cac.gov.cn/2023-07/13/c_1690898327029107.htm) and [AI content labeling measures](https://www.cac.gov.cn/2025-03/14/c_1743654684782215.htm) separately for direct model access, a team proxy or a team-operated model. For a future Mac App Store release, review significant account features, guest use and in-app deletion under [Apple guideline 5.1.1(v)](https://developer.apple.com/app-store/review/guidelines/). Recheck each market before submission.
5. **Stage delivery.** Start with policy review, data inventory, notices and mail testing. Pilot login, subscription recovery, address changes, deletion and dashboard. Validate offline use, revocation, mail costs, restore drills and review before wider release. Estimate monthly compute, database, verification and notification mail, backups, logs, security and support hours. Budget signing and model calls separately. Free registration does not promise unlimited inference.
6. **Rollback.** Keep the previous signed installer. During failures pause rollout and optional analytics. Offer local mode in the recommended edition. Honor only unexpired offline credentials in strict mode and roll back to a signed release if necessary. Cloud services continue rejecting invalid sessions. Keep deletion and support accessible. Never restore deleted accounts, overwrite local libraries or reactivate withdrawn consent.

## Alternatives considered

**Store reports alone.** Cheap distribution trends suit a release without account features. They cannot provide verified emails or cross-device accounts.

**Require registration for every local feature.** This increases registration coverage for official builds but adds offline, review and necessity risks. Keep it conditional on distribution requirements.

**Infer province from IP and bind it to email.** Travel, proxies and campus networks distort estimates. Prefer voluntary coarse regions and report missing values.

**Sync the entire research workspace.** Cross-device convenience comes with unpublished work, conflicts and long-term storage duties. Limit the first release to selected built-in public feed IDs.

## Acceptance criteria

- Two devices registering the same email concurrently produce one account. Reject expired, reused and attempt-limited codes. Reinstallation, resending and changing addresses do not add registrations.
- Skipping region, marketing and activity allows all free account features. Strict mode prevents unverified workspace entry. Both modes retain privacy and data-rights access.
- Exercise day one offline, more than seven days offline, bad clocks, online revocation and server failure. Sign-out and account changes clear previous cloud sessions and caches while preserving permitted local access.
- Inspect account traffic and logs with fictional papers and test keys. No paper titles, PDF paths, model keys, anonymous IDs or chat text appear. Declining analytics produces no activity requests.
- Recalculate registrations, deletions, missing regions, device deduplication and small-cell suppression using fixtures. Ordinary operators cannot retrieve full email addresses even through direct API requests.
- Verify sign-in after deletion, processor cleanup and backup restoration. Old accounts and subscriptions stay deleted. Local papers survive. Reviewers can install, verify, exercise and uninstall on a clean machine.

## Risks

Users may see little account value and fear disclosure of research. Track login completion, bounces, support requests and voluntary response rates without making fields mandatory to improve metrics. Outages can interrupt research, and users may assume cloud sign-in isolates local data. Before launch, product owners confirm markets and account value, engineers sign off on security and recovery, and the operator and legal counsel review inventory, retention, notices and submission. Until then use fictional accounts in testing only.
