import asyncio
import logging
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager, suppress
from threading import RLock
from typing import Literal

from fastapi import (
    Depends,
    FastAPI,
    HTTPException,
    Query,
    Request,
    Response,
    WebSocket,
    WebSocketDisconnect,
)
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import delete, func, select

from .agents import ROLES
from .config import Settings
from .database import (
    Environment,
    Event,
    Incident,
    Log,
    SessionToken,
    Snapshot,
    Trace,
    User,
    database,
    public,
)
from .reports import export
from .runtime import (
    advance,
    approve,
    initialize,
    investigate,
    journal,
    latest,
    prune,
    resolve,
    trigger,
)
from .scenarios import CATALOG, Field, Payload, Trigger
from .security import (
    Login,
    NewUser,
    authenticate,
    bootstrap,
    digest,
    identity,
    login,
    password_hash,
)


class Preferences(Payload):
    speed: float = Field(ge=0.25, le=4)
    seed: int = Field(ge=0, le=2147483647)
    notifications: bool
    auto_investigate: bool
    provider: Literal[
        "Disabled", "Gemini", "Groq", "OpenRouter", "OpenAI compatible"
    ] = "Disabled"
    model: str = Field("", max_length=100)


class Approval(Payload):
    action: Literal["mitigate", "repair"]
    approved: bool


def summary(i):
    if not i:
        return None
    return {k: v for k, v in public(i).items() if k != "report"}


def app_factory(settings, run_clock=True):
    factory = database(settings.database_url)
    lock = RLock()
    queues = set()
    rates = defaultdict(deque)

    def step():
        with lock, factory.begin() as db:
            env = db.get(Environment, 1)
            packet = advance(db, env)
            if env.tick % 300 == 0:
                prune(db, settings.retention_days)
            packet.update(
                active=summary(db.get(Incident, env.active)) if env.active else None,
                events=[
                    public(e)
                    for e in latest(db, Event, 100, Event.tick >= env.tick - 1)
                ],
                settings=env.settings,
            )
            return packet

    async def clock():
        while True:
            start = time.monotonic()
            try:
                packet = await asyncio.to_thread(step)
                for q in list(queues):
                    if q.full():
                        q.get_nowait()
                    q.put_nowait(packet)
                await asyncio.sleep(
                    max(
                        0.02,
                        1 / packet["settings"]["speed"] - (time.monotonic() - start),
                    )
                )
            except Exception:
                logging.exception("Simulation tick rolled back")
                await asyncio.sleep(2)

    @asynccontextmanager
    async def lifespan(app):
        with factory.begin() as db:
            bootstrap(db, settings)
            initialize(db, settings)
        task = asyncio.create_task(clock()) if run_clock else None
        try:
            yield
        finally:
            if task:
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task
            factory.kw["bind"].dispose()

    app = FastAPI(title="AI War Room", lifespan=lifespan)
    app.state.step = step
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.origins,
        allow_credentials=True,
        allow_headers=["Content-Type"],
        allow_methods=["GET", "POST", "PUT", "DELETE"],
    )

    @app.middleware("http")
    async def guard(request, call_next):
        if request.method not in ("GET", "OPTIONS", "HEAD"):
            if request.headers.get("origin") not in [None, *settings.origins]:
                return JSONResponse({"detail": "Untrusted origin"}, 403)
            length = request.headers.get("content-length", "0")
            if (
                not length.isdigit()
                or int(length) > 32768
                or "transfer-encoding" in request.headers
            ):
                return JSONResponse({"detail": "Request too large"}, 413)
            islogin = request.url.path == "/api/session"
            bucket = rates[(request.client.host, islogin)]
            now = time.monotonic()
            while bucket and now - bucket[0] > 60:
                bucket.popleft()
            if len(bucket) >= (20 if islogin else 90):
                return JSONResponse({"detail": "Try again in one minute"}, 429)
            bucket.append(now)
        response = await call_next(request)
        response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(RequestValidationError)
    async def invalid(request, exc):
        return JSONResponse({"detail": "Check request fields and values."}, 422)

    @app.exception_handler(ValueError)
    async def conflict(request, exc):
        return JSONResponse({"detail": str(exc)}, 409)

    def session():
        with factory.begin() as db:
            yield db

    def current(request: Request, db=Depends(session)):
        return authenticate(db, request.cookies)

    def writer(user=Depends(current)):
        if user.role == "Viewer":
            raise HTTPException(403, "Operator access required")
        return user

    def owner(user=Depends(writer)):
        if user.role != "Owner":
            raise HTTPException(403, "Owner access required")
        return user

    def get(db, model, key):
        row = db.get(model, key)
        if not row:
            raise HTTPException(404, "Record not found")
        return row

    @app.get("/api/health")
    def health(db=Depends(session)):
        return {"mode": "simulation", "tick": get(db, Environment, 1).tick}

    @app.get("/api/session")
    def me(user=Depends(current)):
        return identity(user)

    @app.post("/api/session")
    def sign_in(body: Login, response: Response, db=Depends(session)):
        return login(db, body, settings, response)

    @app.delete("/api/session")
    def sign_out(request: Request, response: Response, db=Depends(session)):
        db.execute(
            delete(SessionToken).where(
                SessionToken.digest == digest(request.cookies.get("warroom", ""))
            )
        )
        response.delete_cookie("warroom")
        return {"ok": True}

    @app.post("/api/users")
    def add_user(body: NewUser, user=Depends(owner)):
        with lock, factory.begin() as db:
            if user.name == "demo" or db.get(User, body.name):
                raise ValueError("Account unavailable")
            db.add(
                User(
                    name=body.name,
                    role=body.role,
                    password=password_hash(body.password),
                )
            )
            journal(
                db,
                db.get(Environment, 1),
                "account",
                user.name,
                "Created " + body.role + " account",
            )
            return {"name": body.name, "role": body.role}

    @app.get("/api/dashboard/overview")
    def overview(db=Depends(session), user=Depends(current)):
        env = get(db, Environment, 1)
        return dict(
            snapshot=public(latest(db, Snapshot, 1)[0]),
            active=summary(get(db, Incident, env.active)) if env.active else None,
            events=[public(e) for e in latest(db, Event, 80, Event.kind != "tool")],
            settings=env.settings,
            agents=ROLES,
            scenarios={
                key: dict(name=row[0], targets=row[1]) for key, row in CATALOG.items()
            },
        )

    @app.get("/api/settings")
    def prefs(db=Depends(session), user=Depends(current)):
        return db.get(Environment, 1).settings

    @app.put("/api/settings")
    def save(body: Preferences, user=Depends(owner)):
        with lock, factory.begin() as db:
            env = db.get(Environment, 1)
            if env.injection and env.settings["seed"] != body.seed:
                raise ValueError("Wait until resolution to change the seed.")
            env.settings = body.model_dump()
            journal(db, env, "settings", user.name, "Updated simulation preferences")
            return env.settings

    @app.get("/api/services")
    def services(db=Depends(session), user=Depends(current)):
        return latest(db, Snapshot, 1)[0].data["services"]

    @app.get("/api/services/{key}")
    def service(key: str, db=Depends(session), user=Depends(current)):
        result = services(db, user).get(key)
        if not result:
            raise HTTPException(404, "Unknown service")
        return result

    @app.get("/api/agents")
    def agents(user=Depends(current)):
        return ROLES

    @app.get("/api/agents/{name}")
    def agent(name: str, db=Depends(session), user=Depends(current)):
        if name not in ROLES:
            raise HTTPException(404, "Unknown agent")
        return [public(r) for r in latest(db, Event, 100, Event.actor == name)]

    @app.get("/api/incidents")
    @app.get("/api/reports")
    def incidents(
        request: Request,
        before: int = 2147483647,
        limit: int = Query(100, ge=1, le=500),
        db=Depends(session),
        user=Depends(current),
    ):
        rules = [Incident.id < before]
        if request.url.path.endswith("reports"):
            rules.append(Incident.status == "Resolved")
        return [summary(i) for i in latest(db, Incident, limit, *rules)]

    @app.post("/api/incidents/trigger", status_code=202)
    def inject(body: Trigger, user=Depends(writer)):
        with lock, factory.begin() as db:
            trigger(db, db.get(Environment, 1), body, user.name)
            return {"status": "Scheduled"}

    @app.get("/api/incidents/{key}")
    def detail(key: int, db=Depends(session), user=Depends(current)):
        return summary(get(db, Incident, key))

    @app.get("/api/incidents/{key}/timeline")
    def timeline(key: int, db=Depends(session), user=Depends(current)):
        return [
            public(e)
            for e in reversed(latest(db, Event, 2000, Event.incident_id == key))
        ]

    @app.post("/api/incidents/{key}/{operation}")
    def command(
        key: int,
        operation: Literal["investigate", "recover", "close"],
        body: Approval | None = None,
        user=Depends(writer),
    ):
        with lock, factory.begin() as db:
            env = db.get(Environment, 1)
            if env.active != key:
                raise ValueError("This incident is no longer active.")
            i = get(db, Incident, key)
            if operation == "investigate":
                if i.status not in ("Detected", "Inconclusive"):
                    raise ValueError("Investigation already started")
                investigate(db, env, i)
            elif operation == "recover":
                if not body:
                    raise ValueError("Explicit approval required")
                approve(db, env, i, body.action, user.name, body.approved)
            else:
                resolve(db, env, i)
            return summary(i)

    @app.get("/api/metrics")
    def metrics(
        seconds: int = Query(60, ge=1, le=3600),
        db=Depends(session),
        user=Depends(current),
    ):
        tick = db.get(Environment, 1).tick
        points = db.execute(
            select(Snapshot.data["summary"], Snapshot.timestamp)
            .where(Snapshot.tick > tick - seconds)
            .order_by(Snapshot.tick)
        )
        return [{**stats, "timestamp": stamp} for stats, stamp in points]

    @app.get("/api/logs")
    @app.get("/api/traces")
    def telemetry(
        request: Request,
        service: str = "",
        severity: str = "",
        q: str = Query("", max_length=100),
        trace_id: str = "",
        incident_id: int | None = None,
        before: int = 2147483647,
        limit: int = Query(200, ge=1, le=500),
        since: int = 0,
        db=Depends(session),
        user=Depends(current),
    ):
        table = Log if request.url.path.endswith("logs") else Trace
        rules = [table.id < before, table.tick >= since]
        if trace_id:
            rules.append(table.trace_id == trace_id)
        if incident_id:
            rules.append(table.incident_id == incident_id)
        if table == Log:
            if service:
                rules.append(Log.service == service)
            if severity:
                rules.append(Log.severity == severity)
            if q:
                rules.append(Log.message.icontains(q, autoescape=True))
        return [public(row) for row in latest(db, table, limit, *rules)]

    @app.get("/api/traces/{trace_id}")
    def trace(trace_id: str, db=Depends(session), user=Depends(current)):
        rows = latest(db, Trace, 1, Trace.trace_id == trace_id)
        if not rows:
            raise HTTPException(404, "Trace not found")
        return public(rows[0])

    @app.get("/api/analytics")
    def analytics(db=Depends(session), user=Depends(current)):
        groups = db.execute(
            select(Incident.severity, func.count()).group_by(Incident.severity)
        ).all()
        resolved = db.scalars(
            select(Incident).where(Incident.status == "Resolved")
        ).all()
        return dict(
            counts=dict(groups),
            resolved=len(resolved),
            mttr=round(
                sum(i.report["downtime_seconds"] for i in resolved)
                / max(1, len(resolved)),
                1,
            ),
        )

    @app.get("/api/incidents/{key}/replay")
    def replay(
        key: int, tick: int | None = None, db=Depends(session), user=Depends(current)
    ):
        i = get(db, Incident, key)
        if not i.report:
            raise ValueError("Replay available after resolution")
        end = i.report["timeline"][-1]["tick"]
        cursor = min(end, max(i.start_tick, tick or i.start_tick))
        frames = latest(
            db, Snapshot, 60, Snapshot.incident_id == key, Snapshot.tick <= cursor
        )
        return dict(
            start=i.start_tick,
            end=end,
            tick=cursor,
            snapshot=public(frames[0]),
            history=[s.data["summary"] for s in reversed(frames)],
            logs=[
                public(r)
                for r in latest(db, Log, 50, Log.incident_id == key, Log.tick <= cursor)
            ],
            events=[e for e in i.report["timeline"] if e["tick"] <= cursor],
        )

    @app.get("/api/reports/{key}")
    def report(key: int, db=Depends(session), user=Depends(current)):
        r = get(db, Incident, key).report
        if not r:
            raise HTTPException(404, "Report pending")
        return r

    @app.post("/api/reports/{key}/export")
    def download(
        key: int,
        format: Literal["json", "md", "pdf"],
        db=Depends(session),
        user=Depends(current),
    ):
        data, mime = export(report(key, db, user), format)
        return Response(
            data,
            media_type=mime,
            headers={
                "Content-Disposition": f'attachment; filename="INC-{key:04}.{format}"'
            },
        )

    def valid(cookies):
        with factory() as db:
            authenticate(db, cookies)

    @app.websocket("/ws")
    async def socket(ws: WebSocket):
        if ws.headers.get("origin") not in settings.origins:
            await ws.close(code=1008)
            return
        q = asyncio.Queue(4)
        try:
            await asyncio.to_thread(valid, ws.cookies)
            await ws.accept()
            queues.add(q)
            while True:
                packet = await q.get()
                await asyncio.to_thread(valid, ws.cookies)
                await asyncio.wait_for(ws.send_json(packet), 5)
        except HTTPException:
            await ws.close(code=1008)
        except (WebSocketDisconnect, TimeoutError, OSError):
            pass
        finally:
            queues.discard(q)

    return app


app = app_factory(Settings())
