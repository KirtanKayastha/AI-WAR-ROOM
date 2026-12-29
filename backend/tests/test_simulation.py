import pytest

from app.agents import COMMAND, SEC, Registry
from app.database import Base, Environment, Incident, database
from app.runtime import advance, approve, trigger
from app.scenarios import CATALOG, Trigger
from app.simulation import initial, simulate


def test_deterministic():
    a = simulate(initial(), 1, 123)
    assert a == simulate(initial(), 1, 123)
    assert a[1]["summary"]["healthy"] == 9
    assert a[1]["summary"]["rps"] == len(a[3])
    assert len({t["trace_id"] for t in a[3]}) == len(a[3])
    assert all(t["data"]["spans"][0]["duration"] == t["duration"] for t in a[3])


def test_role():
    with pytest.raises(PermissionError):
        Registry(None, None).call(SEC, "check_database")
    with pytest.raises(PermissionError):
        Registry(None, None).call(COMMAND, "run_command")


@pytest.mark.parametrize("key", list(CATALOG))
@pytest.mark.parametrize("difficulty", ["Easy", "Medium", "Hard"])
def test_incident(key, difficulty):
    factory = database("sqlite://")
    Base.metadata.create_all(factory.kw["bind"])
    with factory.begin() as db:
        env = Environment(
            id=1,
            tick=0,
            settings={"seed": 42, "auto_investigate": True},
            state=initial(),
        )
        db.add(env)
        advance(db, env)
        trigger(db, env, Trigger(scenario=key, difficulty=difficulty), "test")
        advance(db, env)
        i = db.get(Incident, env.active)
        assert not i.diagnosis
        for _ in range(10):
            advance(db, env)
        assert i.status == "Awaiting approval"
        assert i.diagnosis["cause"] == key
        assert i.diagnosis["evidence"]["log_id"]
        with pytest.raises(ValueError):
            approve(db, env, i, "repair", "test", False)
        approve(db, env, i, "repair", "test", True)
        for _ in range(90):
            advance(db, env)
            if not env.active:
                break
        assert i.status == "Resolved"
        assert i.report["recovery"][-1]["data"]["passed"]
