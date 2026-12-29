# GENESIS audit — Phase 1 + first P0/P1 fixes (29 Dec 2026)

Scope: backend read in full (except parts of society glue already covered by tests); frontend only
spot-checked (NOT a full audit). Live site: only the HTML shell could be fetched, so live behaviour
is unverified. FastAPI is not installed in the audit sandbox: api.py changes are NOT tested.

## P0
| Where | Cause and impact | Status / fix | Regression test |
|---|---|---|---|
| api.py `World(GENESIS_DB)` + Render | SQLite on ephemeral disk: redeploy/restart wipes the world; snapshots sit on the same disk | **OPEN**: persistent disk, or PostgreSQL (Phase 3) | restart keeps citizen ids and hour |
| engine.py `load` | Only table names checked: a bad upload replaced the live world, then crashed | Fixed `_validate` | test_bad_save_leaves_world_untouched |

## P1
| Where | Cause and impact | Status / fix | Regression test |
|---|---|---|---|
| engine.py `_db` | Every read took the write lock: pages stall during ticks | Fixed: WAL + read transactions | test_reads_do_not_wait_for_a_writer |
| engine.py `advance` | 2000 hours in one transaction after downtime | Fixed: batches of 240 | existing catch-up tests |
| engine.py `_socialize` | Working, studying citizens were pulled into talks | Fixed: `AVAILABLE` | test_busy_citizens_are_not_interrupted |
| engine.py `save` | Interrupted snapshot left a partial file, never redone | Fixed: temp file + rename | not tested |
| api.py `add_citizen` | Blank name gave HTTP 500 | Fixed: 400 (untested) | API test needed |
| api.py `load_world` | Unlimited upload; blocked the event loop | Fixed: 100 MB cap, thread (untested) | API test needed |
| engine.py / models.py | No location in the backend; distance is never checked; positions are frontend-only | OPEN, Phase 7 | talk only when co-located |
| tamil_chat.py `_build_turns` | Fixed templates; replies don't answer the previous line; memories unused; lines claim things (river, cooking) not in state | OPEN, Phase 4 | every claim maps to state |

## P2
- api.py: no rate limiting on founder endpoints (test: repeated bad token gets 429).
- engine.py `events`, `history`: grow without limit (test: retention).
- api.py memories/employment: unknown citizen returns [] not 404.
- No render.yaml in the repo; requirements.txt versions not pinned.

## P3
Rigged 3D characters, pathfinding, trading, hospitals, culture, settlements.

## Checked and fine
- Clock: 1 real week = 8760 sim hours; 1 sim day is about 27.6 real minutes.
- Two workers on one database do not repeat hours (test_two_workers_do_not_repeat_hours).
- Founder token: constant-time compare, closed when unset.

## Changes
Files: engine.py, api.py, .gitignore, test_p0.py (new). No table changes (journal mode is now WAL).
API: POST /load may return 413; POST /citizens returns 400 for a blank name.
Tests: 18 passed, 0 failed (13 existing + 5 new).
