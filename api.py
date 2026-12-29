"""FastAPI layer. Run: uvicorn api:app"""
import asyncio
import logging
import os
import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from engine import World

world = World(os.getenv("GENESIS_DB", "genesis.db"))


async def loop() -> None:
    while True:
        try:
            done = await asyncio.to_thread(world.advance)
        except Exception:
            logging.exception("tick failed")
            done = 0
        await asyncio.sleep(0 if done == 2000 else 5)


@asynccontextmanager
async def lifespan(_: FastAPI):
    task = asyncio.create_task(loop())
    yield
    task.cancel()


app = FastAPI(title="GENESIS", lifespan=lifespan)


class Control(BaseModel):
    paused: bool | None = None
    speed: float | None = Field(None, gt=0, le=1000)


@app.get("/")
def home() -> FileResponse:
    return FileResponse(os.path.join(os.path.dirname(__file__), "index.html"))


@app.get("/world")
def get_world() -> dict:
    return world.state()


@app.get("/citizens/{cid}/memories")
def get_memories(cid: int) -> list[dict]:
    return world.memories(cid)


@app.get("/relationships")
def get_relationships() -> list[dict]:
    return world.relationships()


@app.get("/events")
def get_events() -> list[dict]:
    return world.events()


def founder(token: str) -> None:
    expected = os.getenv("GENESIS_ADMIN_TOKEN", "")
    if not expected or not secrets.compare_digest(token.encode(), expected.encode()):
        raise HTTPException(401, "founder token required")


class Newcomer(BaseModel):
    name: str = Field(min_length=1, max_length=40)
    gender: str = Field(pattern="^(female|male)$")


@app.post("/citizens")
def add_citizen(body: Newcomer, x_admin_token: str = Header("")) -> dict:
    founder(x_admin_token)
    return {"id": world.add_newcomer(body.name, body.gender)}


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
    return world.state()
