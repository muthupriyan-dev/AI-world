### live demo : https://ai-world-he2i.onrender.com/#world

# GENESIS: Phases 1-8

## Architecture
React/R3F (Phase 7-8) -> `api.py` (FastAPI) -> `engine.py` (loop + SQLite) -> `models.py` (brain), `clock.py` (time).
The core uses only the Python standard library. No LLM needed.

## Time
1 real week = 1 sim year, so 1 sim day = about 27.6 real minutes, 30 days = about 13.8 hours.
The original spec's "16.8 hours per day" contradicts the weekly rule; the weekly rule wins.
Time keeps running while the server is off (unless paused); missed hours are processed on restart.

## Lifecycle
start -> load or create world -> every 5 s: compute target hour -> each citizen ticks
(needs -> utility decision -> effects) -> save in one transaction.

## Schema
`world` (clock anchors, pause, speed, seed), `citizens` (identity, parents, traits, needs), `events`.

## Run
    python -m unittest -v
    pip install -r requirements.txt
    GENESIS_ADMIN_TOKEN=your-secret uvicorn api:app --host 0.0.0.0 --port $PORT
GET /world, POST /control (header `X-Admin-Token`, body `{"paused": true}`).

## Limits and plan
- SQLite needs a persistent disk. On ephemeral hosting the world is lost on redeploy/restart.
- SQLAlchemy/PostgreSQL not yet used.
- Phase 2: personal wake/bed routines, template conversations, short-term memory (3 days) summarised
  into long-term (max 200 per citizen). `GET /citizens/{id}/memories`. LLM provider not added yet.
- Phase 3: affection and trust grow from talks; partner then marriage (90+ days later) need both
  to agree; adults only, not parent/child/sibling. `GET /relationships`, `GET /events`. No breakups yet.
- Phase 4: married couples may have children (270 days, max 4, capacity 50), inherited traits,
  life stages, study, old-age death (`World(mortality=False)` turns it off). `GET /family`.
- All children of the founders are siblings, so generation 3 needs unrelated newcomers:
  `POST /citizens` `{"name": "Selvi", "gender": "female"}` with the founder token.
- Relatives up to first cousins and grandparents can never pair. 
- Phase 5: jobs by need then talent, skill growth, food and housing limit births, wages from a
  fixed treasury, food price follows supply. `GET /economy`. No citizen-to-citizen trade yet.
- Phase 6: school, owner-run businesses, elections every 4 years once there are 5 adults, yearly
  tax vote, Founding Day, friend groups. `GET /community`.
- Phase 7: `index.html` (plain Three.js, served at `/`): drag to rotate, pinch to zoom, tap a citizen.
  Plain HTML instead of React + TypeScript, so there is no build step.
- Phase 8: `/dashboard` (overview, citizens, family, economy, history, controls), save/load,
  daily snapshots in `snapshots/`. Tuned job choice. relationships, 4 generations, 5 economy, 6 society, 7 3D, 8 dashboard.

## Persistence on Render
Set `DATABASE_URL` (a PostgreSQL connection string) in Render's environment. The world is copied
there every 5 minutes, on founder actions and on shutdown, and restored when the local file is
missing. Without it, a redeploy still wipes the world. A crash can lose up to 5 minutes of founder
actions. Run only one instance.

## Optional AI dialogue
Offline by default. To enable, set `GEMINI_API_KEY` in Render's environment (never in code or chat).
Optional: `GEMINI_MODEL`, `LLM_DAILY_LIMIT` (100), `LLM_INTERVAL_SECONDS` (60). `GET /ai` shows status.
Citizen names, state and memories are sent to the provider.
