import asyncio
import json
import logging
import os
import shutil
import uuid
from contextlib import asynccontextmanager, nullcontext
from pathlib import Path
from tempfile import gettempdir
from threading import Event, Lock

from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, StringConstraints
from typing_extensions import Annotated

from .agent import run_agent, runtime_for
from .demo_model import demo_endpoint

LOGGER = logging.getLogger(__name__)
RUN_LIMIT = 120
TERMINAL_EVENTS = {"run_done", "run_error"}


@asynccontextmanager
async def lifespan(app: FastAPI):
    key = os.environ.get("DEEPSEEK_API_KEY", "").strip()
    app.state.mode = "live" if key else "demo"
    app.state.model = os.environ.get("DEEPSEEK_MODEL", "deepseek-v4-flash") if key else "deepseek-v4-flash"
    app.state.key = key or "local-fixture"
    app.state.runs = Path(os.environ.get("AGENT_RUN_DIR", ".harness")).resolve()
    app.state.runs.mkdir(parents=True, exist_ok=True)
    app.state.slots = asyncio.Semaphore(4)
    app.state.cleanup = set()
    with nullcontext(os.environ.get("DEEPSEEK_BASE_URL") or None) if key else demo_endpoint() as base_url:
        app.state.base_url = base_url
        yield
        await asyncio.gather(*app.state.cleanup)


app = FastAPI(title="DeepSeek Harness SSE", lifespan=lifespan)


class RunRequest(BaseModel):
    prompt: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]


@app.get("/api/health")
def health(request: Request) -> dict[str, str]:
    return {"status": "ok", "mode": request.app.state.mode, "model": request.app.state.model}


def frame(event: str, data: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(data, ensure_ascii=False)}\n\n"


@app.post("/api/agent/stream")
async def stream_agent(body: RunRequest, request: Request):
    state = request.app.state
    if state.slots.locked():
        raise HTTPException(status_code=429, detail="Too many active runs")

    async def events():
        await state.slots.acquire()
        session_id = uuid.uuid4().hex
        work = state.runs / session_id
        # The packaged runtime appends nested addon paths to this directory.
        # Keeping it under the OS temp root avoids Windows path length limits.
        native_cache = Path(gettempdir()).resolve() / f"dsh-{session_id}"
        loop = asyncio.get_running_loop()
        queue: asyncio.Queue[tuple[str, dict]] = asyncio.Queue()
        cancelled = Event()
        startup = Lock()
        harness = None

        def emit(event: str, data: dict) -> None:
            if not cancelled.is_set():
                loop.call_soon_threadsafe(queue.put_nowait, (event, data))

        def produce() -> None:
            nonlocal harness
            try:
                with startup:
                    if cancelled.is_set():
                        return
                    work.mkdir()
                    native_cache.mkdir()
                    harness = runtime_for(
                        work, state.model, state.key, state.base_url, native_cache=native_cache,
                    )
                    harness.start()
                if not cancelled.is_set():
                    run_agent(harness, session_id, body.prompt, emit)
            except Exception:
                if not cancelled.is_set():
                    LOGGER.exception("Harness run failed (%s)", session_id)
                    emit("run_error", {"message": "智能体运行失败，请检查后端日志后重试。"})

        producer = asyncio.create_task(asyncio.to_thread(produce))

        def close_runtime() -> None:
            with startup:
                if harness is not None:
                    # Close the transport without rearming the SDK's lazy startup.
                    harness.client.close()

        async def cleanup():
            try:
                await asyncio.to_thread(close_runtime)
                await producer
            finally:
                try:
                    for folder in (work, native_cache):
                        if folder.exists():
                            await asyncio.to_thread(shutil.rmtree, folder)
                finally:
                    state.slots.release()

        try:
            yield frame("run_start", {"session_id": session_id, "mode": state.mode})
            deadline = loop.time() + RUN_LIMIT
            while (remaining := deadline - loop.time()) > 0:
                try:
                    event, data = await asyncio.wait_for(queue.get(), min(10, remaining))
                except asyncio.TimeoutError:
                    yield ": keep-alive\n\n"
                    continue
                yield frame(event, data)
                if event in TERMINAL_EVENTS:
                    return
            yield frame("run_error", {"message": "运行超时，请重试。"})
        finally:
            cancelled.set()
            task = asyncio.create_task(cleanup())
            state.cleanup.add(task)
            task.add_done_callback(state.cleanup.discard)

    return StreamingResponse(events(), media_type="text/event-stream", headers={
        "Cache-Control": "no-cache, no-transform",
        "X-Accel-Buffering": "no",
    })
