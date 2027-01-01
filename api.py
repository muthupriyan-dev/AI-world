"""FastAPI layer. Run: uvicorn api:app"""
import asyncio
import logging
import os
import secrets
import tempfile
import time
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException, Request
from fastapi.responses import FileResponse, Response
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

import llm
import persist
from ai_dialogue import AIDialogue
from engine import BATCH_HOURS, World

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DB_PATH = os.getenv("GENESIS_DB", "genesis.db")
BACKUP_SECONDS = 300
store = persist.from_env()
persist.restore(DB_PATH, store)
world = World(DB_PATH)


ai = AIDialogue(world, providers=llm.all_from_env(), daily_limit=int(os.getenv("LLM_DAILY_LIMIT", "100")))


async def ai_loop() -> None:
    """Separate from the simulation loop, so a slow API never delays a tick."""
    while ai.provider:
        try:
            await asyncio.to_thread(ai.run_once)
        except Exception as error:
            logging.error("AI dialogue failed: %s", type(error).__name__)
        await asyncio.sleep(max(10, int(os.getenv("LLM_INTERVAL_SECONDS", "60"))))


def cloud_backup() -> None:
    """A failed backup is logged and retried later; it never stops the simulation."""
    if store is None:
        return
    try:
        persist.backup(world, store)
    except Exception as error:  # message only: never log the connection string
        logging.error("cloud backup failed: %s", type(error).__name__)


def autosave() -> None:
    """One snapshot per real day, keeping the last 7."""
    folder = os.path.join(os.path.dirname(os.path.abspath(world.path)), "snapshots")
    os.makedirs(folder, exist_ok=True)
    target = os.path.join(folder, time.strftime("%Y-%m-%d.db"))
    if not os.path.exists(target):
        world.save(target)
        for old in sorted(f for f in os.listdir(folder) if f.endswith(".db"))[:-7]:
            os.remove(os.path.join(folder, old))


async def loop() -> None:
    last_backup = 0.0
    while True:
        try:
            done = await asyncio.to_thread(world.advance)
            await asyncio.to_thread(autosave)
        except Exception:
            logging.exception("tick failed")
            done = 0
        if done < BATCH_HOURS and time.monotonic() - last_backup >= BACKUP_SECONDS:
            await asyncio.to_thread(cloud_backup)
            last_backup = time.monotonic()
        await asyncio.sleep(0 if done == BATCH_HOURS else 5)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(loop())
    ai_task = asyncio.create_task(ai_loop())
    yield
    task.cancel()
    ai_task.cancel()
    await asyncio.to_thread(cloud_backup)


app = FastAPI(title="GENESIS", lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1000, compresslevel=5)


@app.middleware("http")
async def cache_models(request: Request, call_next):
    response = await call_next(request)
    if request.url.path.startswith("/static/models/") and response.status_code == 200:
        response.headers["Cache-Control"] = "public, max-age=604800"
    return response

os.makedirs(os.path.join(BASE_DIR, "static"), exist_ok=True)
app.mount("/static", StaticFiles(directory=os.path.join(BASE_DIR, "static")), name="static")


MAX_SAVE_BYTES = 100 * 1024 * 1024


class Control(BaseModel):
    paused: bool | None = None
    speed: float | None = Field(None, gt=0, le=1000)


@app.get("/")
def home() -> FileResponse:
    return FileResponse(os.path.join(os.path.dirname(__file__), "index.html"))


@app.get("/dashboard")
def dashboard() -> FileResponse:
    return FileResponse(os.path.join(os.path.dirname(__file__), "dashboard.html"))


@app.get("/save")
def save_world(x_admin_token: str = Header("")) -> Response:
    founder(x_admin_token)
    with tempfile.TemporaryDirectory() as folder:
        with open(world.save(os.path.join(folder, "s.db")), "rb") as f:
            return Response(f.read(), media_type="application/octet-stream")


@app.post("/load")
async def load_world(request: Request, x_admin_token: str = Header("")) -> dict:
    founder(x_admin_token)
    with tempfile.TemporaryDirectory() as folder:
        path = os.path.join(folder, "upload.db")
        with open(path, "wb") as f:
            size = 0
            async for chunk in request.stream():
                size += len(chunk)
                if size > MAX_SAVE_BYTES:
                    raise HTTPException(413, "save file too large")
                f.write(chunk)
        try:
            await asyncio.to_thread(world.load, path)
        except ValueError as error:
            raise HTTPException(400, str(error))
    await asyncio.to_thread(cloud_backup)
    return {"loaded": True}


@app.get("/world")
def get_world() -> dict:
    return world.state(now=time.time())


@app.get("/citizens/{cid}/memories")
def get_memories(cid: int) -> list[dict]:
    return world.memories(cid)


@app.get("/citizens/{cid}/employment")
def get_employment(cid: int) -> list[dict]:
    return world.employment_history(cid)


@app.get("/ai")
def ai_status() -> dict:
    return ai.status()


@app.get("/conversations")
def get_conversations(
    citizen_id: int | None = None,
    category: str | None = None,
    mood: str | None = None,
    q: str | None = None,
    limit: int = 30,
    offset: int = 0,
) -> dict:
    return world.conversations(citizen_id=citizen_id, category=category, mood=mood, q=q, limit=limit, offset=offset)


@app.get("/history")
def get_history(limit: int = 120) -> list[dict]:
    return world.history(limit=limit)


@app.get("/relationships")
def get_relationships() -> list[dict]:
    return world.relationships()


@app.get("/events")
def get_events() -> list[dict]:
    return world.events()


failed_logins: list[float] = []


def founder(token: str) -> None:
    now = time.monotonic()
    failed_logins[:] = [t for t in failed_logins if now - t < 60]
    if len(failed_logins) >= 10:
        raise HTTPException(429, "too many wrong tokens, wait a minute")
    expected = os.getenv("GENESIS_ADMIN_TOKEN", "")
    if not expected or not secrets.compare_digest(token.encode(), expected.encode()):
        failed_logins.append(now)
        raise HTTPException(401, "founder token required")


class Newcomer(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    gender: str = Field(pattern="^(female|male)$")


@app.post("/citizens")
def add_citizen(body: Newcomer, x_admin_token: str = Header("")) -> dict:
    founder(x_admin_token)
    try:
        cid = world.add_newcomer(body.name, body.gender)
        cloud_backup()
        return {"id": cid}
    except ValueError as error:
        raise HTTPException(400, str(error))


@app.get("/family")
def get_family() -> list[dict]:
    return world.family_tree()


@app.get("/economy")
def get_economy() -> dict:
    return world.economy()


@app.get("/community")
def get_community() -> dict:
    return world.community()


@app.post("/control")
def control(body: Control, x_admin_token: str = Header("")) -> dict:
    founder(x_admin_token)
    world.control(body.paused, body.speed)
    cloud_backup()
    return world.state()
