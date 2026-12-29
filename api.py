"""FastAPI layer. Run: uvicorn api:app"""
import asyncio
import logging
import os
import secrets
from contextlib import asynccontextmanager

from fastapi import FastAPI, Header, HTTPException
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


@app.post("/control")
def control(body: Control, x_admin_token: str = Header("")) -> dict:
    token = os.getenv("GENESIS_ADMIN_TOKEN", "")
    if not token or not secrets.compare_digest(x_admin_token.encode(), token.encode()):
        raise HTTPException(401, "founder token required")
    world.control(body.paused, body.speed)
    return world.state()
