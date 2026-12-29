import secrets

import pytest
from fastapi.testclient import TestClient
from starlette.websockets import WebSocketDisconnect

from app.config import Settings
from app.database import Base, database
from app.main import app_factory


@pytest.fixture
def settings(tmp_path):
    cfg = Settings(
        _env_file=None,
        database_url="sqlite:///" + (tmp_path / "test.db").as_posix(),
        owner_password="",
        simulation_speed=4,
    )
    engine = database(cfg.database_url).kw["bind"]
    Base.metadata.create_all(engine)
    engine.dispose()
    return cfg


def session(client):
    assert client.post("/api/session", json={}).status_code == 200


def test_persistence_failure_replay_and_exports(settings):
    app = app_factory(settings, False)
    with TestClient(app) as c:
        assert c.get("/api/settings").status_code == 401
        session(c)
        assert (
            c.post(
                "/api/incidents/trigger", json={"scenario": "pool", "target": "auth"}
            ).status_code
            == 409
        )
        assert (
            c.post(
                "/api/incidents/trigger",
                json={"scenario": "pool", "difficulty": "Hard"},
            ).status_code
            == 202
        )
        assert c.post("/api/incidents/trigger", json={}).status_code == 409
        assert not c.get("/api/incidents").json()
        first = app.state.step()
        assert "source" not in first["active"] and not first["active"]["diagnosis"]
        assert (
            first["active"]["affected"]
            and "postgres" not in first["active"]["affected"]
        )
        assert c.post("/api/incidents/1/close").status_code == 409
        for _ in range(10):
            app.state.step()
        assert c.get("/api/incidents/1").json()["diagnosis"]["cause"] == "pool"
        assert (
            c.post(
                "/api/incidents/1/recover", json={"action": "repair", "approved": False}
            ).status_code
            == 409
        )
        assert (
            c.post(
                "/api/incidents/1/recover",
                json={"action": "mitigate", "approved": True},
            ).status_code
            == 200
        )
        for _ in range(6):
            app.state.step()
        assert c.get("/api/incidents/1").json()["status"] == "Recovery failed"
    second = app_factory(settings, False)
    with TestClient(second) as c:
        session(c)
        body = {"action": "repair", "approved": True}
        assert c.post("/api/incidents/1/recover", json=body).status_code == 200
        assert c.post("/api/incidents/1/recover", json=body).status_code == 409
        for _ in range(5):
            second.state.step()
        assert c.get("/api/reports/1").json()["status"] == "Resolved"
    with TestClient(app_factory(settings, False)) as c:
        session(c)
        assert c.get("/api/reports").json()[0]["id"] == 1
        replay = c.get("/api/incidents/1/replay").json()
        assert replay["snapshot"]["data"]["summary"]["healthy"] < 9
        assert all(e["kind"] != "diagnosis" for e in replay["events"])
        end = c.get("/api/incidents/1/replay?tick=" + str(replay["end"])).json()
        assert end["snapshot"]["data"]["summary"]["healthy"] == 9
        assert end["events"][-1]["kind"] == "resolved"
        for fmt, signature in [("pdf", b"%PDF"), ("md", b"# INC-0001"), ("json", b"{")]:
            result = c.post("/api/reports/1/export?format=" + fmt)
            assert result.content.startswith(signature)
        assert c.get("/api/analytics").json()["resolved"] == 1


OWNER_PASSWORD = secrets.token_urlsafe(24)
USER_PASSWORD = secrets.token_urlsafe(24)


def test_accounts_and_validation(settings):
    from pydantic import SecretStr

    settings.owner_password = SecretStr(OWNER_PASSWORD)
    with TestClient(app_factory(settings, False)) as c:
        assert c.post("/api/session", json={}).status_code == 401
        assert (
            c.post(
                "/api/session", json={"name": "owner", "password": OWNER_PASSWORD}
            ).status_code
            == 200
        )
        assert (
            c.post("/api/incidents/trigger", json={"severity": "invalid"}).status_code
            == 422
        )
        assert (
            c.post(
                "/api/incidents/trigger",
                json={},
                headers={"Origin": "http://untrusted.invalid"},
            ).status_code
            == 403
        )
        assert c.post("/api/incidents/trigger", content=b"x" * 40000).status_code == 413
        for role in ("Viewer", "Operator"):
            assert (
                c.post(
                    "/api/users",
                    json={"name": role, "role": role, "password": USER_PASSWORD},
                ).status_code
                == 200
            )
        c.delete("/api/session")
        for role in ("Viewer", "Operator"):
            assert (
                c.post(
                    "/api/session", json={"name": role, "password": USER_PASSWORD}
                ).status_code
                == 200
            )
            assert c.get("/api/logs?limit=1").status_code == 200
            assert (
                c.put("/api/settings", json=c.get("/api/settings").json()).status_code
                == 403
            )
            assert c.post("/api/incidents/trigger", json={}).status_code == (
                403 if role == "Viewer" else 202
            )


def test_stream_and_reconnect(settings):
    headers = {"origin": "http://localhost:3000"}
    with TestClient(app_factory(settings)) as c:
        with (
            pytest.raises(WebSocketDisconnect),
            c.websocket_connect("/ws", headers=headers),
        ):
            pass
        session(c)
        with (
            pytest.raises(WebSocketDisconnect),
            c.websocket_connect("/ws", headers={"origin": "http://invalid.local"}),
        ):
            pass
        with c.websocket_connect("/ws", headers=headers) as ws:
            frame = ws.receive_json()
            assert frame["logs"] and frame["traces"]
        with c.websocket_connect("/ws", headers=headers) as ws:
            assert ws.receive_json()["snapshot"]["tick"] > frame["snapshot"]["tick"]


def test_manual_investigation_telemetry(settings):
    app = app_factory(settings, False)
    with TestClient(app) as c:
        session(c)
        prefs = c.get("/api/settings").json()
        prefs["auto_investigate"] = False
        assert c.put("/api/settings", json=prefs).status_code == 200
        c.post("/api/incidents/trigger", json={"scenario": "cache"})
        app.state.step()
        assert c.get("/api/incidents/1").json()["status"] == "Detected"
        assert c.post("/api/incidents/1/investigate").status_code == 200
        trace = c.get("/api/traces?limit=1").json()[0]
        assert c.get("/api/traces/" + trace["trace_id"]).json() == trace
        assert len(c.get("/api/metrics?seconds=5").json()) == 5
        logs = c.get("/api/logs?limit=2").json()
        assert (
            c.get("/api/logs?before=" + str(logs[-1]["id"])).json()[0]["id"]
            < logs[-1]["id"]
        )
        assert c.get("/api/logs?limit=501").status_code == 422
