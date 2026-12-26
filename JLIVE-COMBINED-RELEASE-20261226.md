# J-LIVE combined P0/P1/UI-UX release candidate · 2026-12-26 KST

## Baseline and integration

- Origin main at inspection: `e139564db8d833c798e4b5558217a13a017b8df0`. Existing worktrees remain untouched; detached `j-live-20261226-audit-fix` retains all 11 staged files.
- P0: `10cf82d50c54e7e04fba04752d1180e9689b8557`. UX: `e59aa25e05d9bbb24772a1298b3b8455d1e48b5b`. P1 editorial source-only `d7c36c73efad623b0d970977662fe4344778e62f` applied cleanly as `78ccb16`; generated once from the combined source on 2026-12-26 (Asia/Seoul), preserving home template markers, UX and calendar exports.
- Separate P0/P1 notes retain detailed rationale, evidence, metrics and editorial limits. No remote push, deployment or service modification was performed by the implementation agents.

## Final local verification

- Node full suite **214/214 passing**; public build successful; `git diff --check` clean. Node 26.13.1 local runtime, not a claim of remote Node-22 CI status.
- Actual headless browser on mobile widths 320/390/430 and desktop width 1440, isolated local server with external requests blocked: all four passed responsive discovery/calendar controls, Korean alias search, past-concert suppression of ticket CTA, series details, same-day calendar detail, official information CTA, event/artist favorites persisted through reload, ICS download timestamp (no invented end time), weekly six-show list and no visual horizontal overflow, JavaScript exceptions or failed local responses. Browser measured 22 resource requests / 643,263 transferred bytes in fresh test (four images, 526,141 B); not production traffic/latency. P0 previously verified real service worker offline and historical attendance.
- Home canonical URL remains `/calendar/`, title is `2026·2027 J-POP 내한 공연·티켓팅 일정 | J-LIVE`; persistent year-boundary markers and tests remain. Weekly rolling route 302 and separate archive; six shows rather than one for week beginning 12/21.
- Sitemap 19 → 27 (+4 event primaries and +4 related artist pages; zero removals). Five approved event primaries: Fujii Kaze (existing reviewed), Kenshi Yonezu Jan 14, ChoQMay Jan 23, Kessoku Band May 8, IDOLiSH7 Feb 13 14:00. All 121 generated detail pages checked for index eligibility/canonical and noindex/ad separation; secondary Yonezu Jan 16/17 and IDOLiSH7 19:00 stay noindex and canonicalize to the respective primary. No new advertising approval; existing Fujii ad eligibility resumes after verified schedule/price refresh, and the four new pages contain no ads. No new inventory claims.
- Melon official-source values were independently checked by root; direct web text extraction failed for those URLs. No new current stock verification, public Search Console indexing or live Core Web Vitals is claimed. Final deployment and public checks remain separate from this local candidate.
