"""One deterministic, one-second logical step. No I/O or wall clock."""

from math import ceil, sin
from random import Random

from .scenarios import CATALOG, DEPS, NAMES, effects


def initial():
    return dict(
        stock=900,
        queue=0,
        sessions=0,
        orders=0,
        controls={
            "connection_capacity": 40,
            "consumers": 12,
            "worker_capacity": 1,
            "cache_generation": 1,
            "restart_generation": 0,
            "link_generation": 0,
            "recoveries": [],
        },
    )


def pct(a, b):
    return round(100 * a / max(b, 1), 2)


def percentile(seq, q):
    return sorted(seq)[max(0, ceil(q * len(seq)) - 1)] if seq else 0


def simulate(state, tick, seed, fault=None):
    rng = Random((seed << 32) + tick)
    state = state.copy()
    controls = state["controls"].copy()
    state["controls"] = controls
    impacts = effects(fault, tick)
    key = fault["key"] if fault else None
    load = max(4, round(8 + sin(tick / 11) * 2 + rng.uniform(-2, 2)))
    load = max(2, round(load / controls.get("worker_capacity", 1)))
    if fault and fault.get("reduced"):
        load = max(3, load // 2)
    services = {
        s: dict(id=s, name=name, deps=DEPS[s], rps=0, failed=0, latency=0, metrics={})
        for s, name in NAMES.items()
    }
    logs, traces = [], []

    def log(s, level, msg, trace=None, category="traffic"):
        logs.append(
            dict(
                service=s,
                severity=level,
                message=msg,
                trace_id=trace,
                data={"category": category, "request_id": trace},
            )
        )

    for s, role in impacts.items():
        if role == "origin":
            _, _, counter, reason, *_ = CATALOG[key]
            services[s]["metrics"][counter] = dict(
                pool=100, network=490, transaction=720, latency=620, memory=550
            ).get(key, load)
            log(s, "ERROR", reason, category="diagnostic")
        else:
            services[s]["metrics"]["dependency_timeouts"] = 1
            log(
                s,
                "WARNING",
                "Downstream request exceeded retry budget",
                category="dependency",
            )
    # Simulate the critical path and compensate inventory on failed checkout.
    for i in range(load):
        login = i % 4 == 0
        path = (
            ["gateway", "auth", "redis"]
            if login
            else [
                "gateway",
                "orders",
                "inventory",
                "postgres",
                "payment",
                "postgres",
                "queue",
            ]
        )
        trace = f"{seed:08x}{tick:010x}{i:04x}"
        spans = []
        elapsed = 0
        for j, s in enumerate(path):
            p = services[s]
            role = impacts.get(s)
            duration = (
                rng.randint(2, 9)
                if s in ("queue", "redis", "postgres", "gateway")
                else rng.randint(8, 28)
            )
            if s == "payment":
                duration += rng.randint(20, 65)
            bad = False
            if role:
                factor = {"SEV-1": 1.4, "SEV-2": 1, "SEV-3": 0.6}[fault["severity"]]
                subtle = fault["difficulty"] == "Hard" and role == "origin"
                duration += int(
                    rng.randint(75, 145) if subtle else rng.randint(430, 970) * factor
                )
                bad = (
                    key in ("crash", "database", "partition") and role == "origin"
                ) or rng.random() < (0.15 if subtle else 0.49 * factor)
            p["rps"] += 1
            p["latency"] += duration
            p["failed"] += int(bad)
            parent = (
                None
                if j == 0
                else (j - 1 if s in ("redis", "postgres", "orders", "auth") else 1)
            )
            spans.append(
                dict(
                    id=j,
                    service=s,
                    start=elapsed,
                    duration=duration,
                    parent=parent,
                    failed=bad,
                )
            )
            elapsed += duration
            if bad:
                break
        if not login and not bad:
            state["orders"] += 1
            state["stock"] -= 1
            state["queue"] += 2 if key == "duplicate" and impacts else 1
        if login and not bad:
            state["sessions"] += 1
        for span in reversed(spans):
            span["duration"] = max(
                span["duration"],
                max(
                    (
                        c["start"] + c["duration"] - span["start"]
                        for c in spans
                        if c["parent"] == span["id"]
                    ),
                    default=0,
                ),
            )
        route = "/session" if login else "/checkout"
        status = 504 if bad and elapsed >= 500 else (503 if bad else 200)
        traces.append(
            dict(
                trace_id=trace,
                duration=elapsed,
                failed=bad,
                data=dict(path=route, status=status, spans=spans),
            )
        )
        if bad or i < 2:
            log(
                s if bad else "gateway",
                "ERROR" if bad else "INFO",
                f"POST {route} · HTTP {status} in {elapsed} ms",
                trace,
                "response",
            )
    if state["stock"] < 100:
        state["stock"] += 800
    state["sessions"] = max(0, state["sessions"] - rng.randint(1, 3))
    if impacts and key == "backlog" and not fault.get("reduced"):
        state["queue"] += 18
    capacity = (
        0
        if impacts
        and key in ("consumer", "crash", "partition")
        and "notifications" in impacts
        else controls["consumers"]
    )
    if impacts and key in ("delay", "backlog", "consumer"):
        capacity = 0 if key == "consumer" else max(2, controls["consumers"] // 6)
    if fault and fault.get("fixed") and state["queue"] > controls["consumers"]:
        # Scale the simulated consumers to drain even a long-lived incident.
        capacity = max(capacity, ceil(state["queue"] / 2) + controls["consumers"])
    delivered = min(state["queue"], capacity)
    state["queue"] -= delivered
    notify = services["notifications"]
    notify.update(rps=delivered, latency=delivered * rng.randint(10, 30))
    if "notifications" in impacts and delivered:
        notify.update(failed=delivered, latency=delivered * 650)
        state["queue"] += delivered
    if delivered and not notify["failed"]:
        log("notifications", "INFO", f"Delivered {delivered} order updates")
    for s, p in services.items():
        n = p["rps"]
        role = impacts.get(s)
        source = role == "origin"
        p["latency"] = round(p["latency"] / max(n, 1))
        p["errors"] = pct(p["failed"], n)
        p["cpu"] = min(100, round(4 + n * 3 + rng.uniform(0, 6) + p["latency"] * 0.02))
        p["memory"] = min(
            99, round(20 + n * 2 + state["queue"] * 0.03 + rng.uniform(0, 4))
        )
        if source and key == "memory":
            p["memory"] = 99
        if source and key == "cpu":
            p["cpu"] = 100
        # Derive health from the observable counters even when traffic is zero.
        offline = any(
            p["metrics"].get(k)
            for k in ("connection_failures", "exit_count", "unreachable")
        )
        p["status"] = (
            "OFFLINE"
            if offline
            else (
                "CRITICAL"
                if p["errors"] >= 40 or p["latency"] >= 550
                else "DEGRADED"
                if p["metrics"].get("dependency_timeouts") or p["errors"]
                else "WARNING"
                if p["metrics"]
                else "HEALTHY"
            )
        )
        if fault and fault.get("fixed") and s in fault.get("affected", []):
            p["status"] = "RECOVERING"
        m = p["metrics"]
        ok = n - p["failed"]
        if s == "postgres":
            pool = controls["connection_capacity"]
            m.update(
                connection_capacity=pool,
                connections=min(pool, n * 2),
                transactions=ok,
                failed_queries=p["failed"],
                query_ms=p["latency"],
            )
            m["pool_pct"] = 100 if source and key == "pool" else pct(
                m["connections"], pool
            )
            m.setdefault("slow_queries", 0)
        if s == "orders":
            m.update(
                completed=state["orders"],
                pending=0,
                created=sum(
                    t["data"]["path"] == "/checkout" and not t["failed"] for t in traces
                ),
            )
        if s == "auth":
            m.update(
                sessions=state["sessions"],
                successful_logins=sum(
                    t["data"]["path"] == "/session" and not t["failed"] for t in traces
                ),
            )
        if s == "redis":
            m.update(hit_pct=pct(ok, n), misses=n - ok, connected=not offline)
        if s == "inventory":
            m.update(stock=state["stock"], reservations=ok, failed_reservations=n - ok)
        if s == "payment":
            m.update(success_pct=pct(ok, n), pending=0)
        if s in ("notifications", "queue"):
            m.update(
                backlog=state["queue"],
                processed=delivered - notify["failed"],
                consumers=ceil(capacity / 12),
                failed_deliveries=notify["failed"],
            )
    times = [t["duration"] for t in traces]
    failed = sum(t["failed"] for t in traces)
    services["gateway"]["metrics"].update(
        success=load - failed,
        failures=failed,
        timeouts=sum(t["data"]["status"] == 504 for t in traces),
        active=round(sum(times) / 1000),
    )
    summary = dict(
        tick=tick,
        rps=load,
        errors=pct(failed, load),
        failed=failed,
        success=load - failed,
        latency=round(sum(times) / load),
        p95=percentile(times, 0.95),
        p99=percentile(times, 0.99),
        healthy=sum(p["status"] == "HEALTHY" for p in services.values()),
        backlog=state["queue"],
        connections=services["postgres"]["metrics"]["connections"],
    )
    return state, dict(summary=summary, services=services), logs, traces
