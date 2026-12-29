"""Deterministic investigators receive observations only, never injection state."""

from dataclasses import dataclass
from typing import Protocol

from pydantic import Field

from .scenarios import CATALOG, DEPS, NAMES, Payload, options

COMMAND = "Incident Commander"
BACK = "Backend Engineer"
DB = "Database Engineer"
NET = "Network Engineer"
SEC = "Security Analyst"
ROLES = {
    COMMAND: "Assign investigations, resolve disagreements and coordinate recovery.",
    BACK: "Inspect request paths, workers and queue consumers.",
    DB: "Review query performance, locks and connection pressure.",
    NET: "Check connectivity, dependencies and transport faults.",
    SEC: "Review synthetic session events and unusual access failures.",
}
SPECIALISTS = list(ROLES)[1:]
SCOPES = {
    BACK: list(NAMES),
    DB: ["postgres"],
    NET: list(NAMES),
    SEC: ["auth", "redis", "gateway"],
}
COMMON = {
    "inspect_service",
    "query_logs",
    "get_metrics",
    "inspect_dependencies",
    "compare_metrics",
    "check_service_health",
}
TOOLS = {
    COMMAND: COMMON | {"recommend_recovery"},
    BACK: COMMON | {"inspect_queue", "trace_request"},
    DB: COMMON | {"check_database"},
    NET: COMMON | {"trace_request"},
    SEC: COMMON,
}
NETWORK = {"network", "reset", "loss", "partition"}


class Arguments(Payload):
    service_id: str | None = None
    severity: str | None = None
    keyword: str = Field("", max_length=128)
    category: str | None = None
    request_id: str | None = None
    metric: str = "latency"
    before: int = 0
    after: int = 2147483647


@dataclass(frozen=True)
class Observations:
    services: dict
    baseline: dict
    logs: list
    traces: list
    history: list
    diagnosis: dict | None = None


class Registry:
    def __init__(self, obs, record):
        self.obs = obs
        self.record = record

    def call(self, role, tool, **raw):
        if tool not in TOOLS.get(role, set()):
            raise PermissionError("Tool unavailable for role")
        a = Arguments(**raw)
        s = a.service_id
        if s and s not in SCOPES.get(role, NAMES):
            raise PermissionError("Service outside scope")
        if tool in COMMON and s not in NAMES:
            raise ValueError("Unknown service")
        o = self.obs
        p = o.services.get(s, {})
        if tool == "inspect_service":
            result = p
        elif tool == "query_logs":
            result = [
                log_entry
                for log_entry in o.logs
                if log_entry["service"] == s
                and a.before <= log_entry["tick"] <= a.after
                and (not a.severity or log_entry["severity"] == a.severity)
                and a.keyword.lower() in log_entry["message"].lower()
                and (not a.category or log_entry["data"]["category"] == a.category)
                and (not a.request_id or log_entry["trace_id"] == a.request_id)
            ][:5]
        elif tool == "get_metrics":
            result = [
                {
                    "tick": t,
                    "value": frame[s].get(a.metric, frame[s]["metrics"].get(a.metric)),
                }
                for t, frame in o.history
                if a.before <= t <= a.after
            ]
        elif tool == "inspect_dependencies":
            result = {
                "calls": DEPS[s],
                "callers": [k for k, v in DEPS.items() if s in v],
            }
        elif tool == "check_database":
            result = o.services["postgres"]["metrics"]
        elif tool == "inspect_queue":
            result = o.services["queue"]["metrics"]
        elif tool == "trace_request":
            result = next((t for t in o.traces if t["trace_id"] == a.request_id), None)
            if not result:
                raise ValueError("Unknown request")
        elif tool == "compare_metrics":
            result = {"before": o.baseline[s], "after": p}
        elif tool == "check_service_health":
            result = {"status": p["status"], "error_pct": p["errors"]}
        elif tool == "recommend_recovery":
            if not o.diagnosis:
                raise ValueError("Diagnosis required")
            result = options(o.diagnosis["cause"])
        self.record("tool", role, tool, {"input": raw, "result": result})
        return result


class Investigator(Protocol):
    def investigate(self, role: str, registry: Registry) -> dict: ...


class Deterministic:
    def investigate(self, role, registry):
        def run(tool, **args):
            return registry.call(role, tool, **args)

        if role == DB:
            run("check_database")
        if role == BACK:
            run("inspect_queue")
        if role in (BACK, NET) and registry.obs.traces:
            slow = max(registry.obs.traces, key=lambda t: t["duration"])
            run("trace_request", request_id=slow["trace_id"])
        if role == SEC:
            run("query_logs", service_id="auth", severity="ERROR")
        signals = []
        for s in SCOPES[role]:
            if registry.obs.services[s]["status"] == "HEALTHY":
                continue
            p = run("inspect_service", service_id=s)
            links = run("inspect_dependencies", service_id=s)
            signals.append(f"{p['name']} {p['latency']} ms, {p['errors']}% errors")
            for key, (label, targets, metric, msg, *_) in CATALOG.items():
                specialist = (
                    NET
                    if key in NETWORK
                    else DB
                    if s == "postgres"
                    else SEC
                    if s in ("auth", "redis")
                    else BACK
                )
                if specialist != role or s not in targets:
                    continue
                value = p["metrics"].get(metric, 0)
                if value <= 0 or (metric == "pool_pct" and value < 100):
                    continue
                logs = run(
                    "query_logs", service_id=s, keyword=msg, category="diagnostic"
                )
                change = run("compare_metrics", service_id=s)
                values = run("get_metrics", service_id=s, metric=metric)
                prior = change["before"]["metrics"].get(metric, 0)
                if logs and value > prior and values:
                    return dict(
                        cause=key,
                        source=s,
                        confidence=min(
                            98,
                            80
                            + 3 * len(logs)
                            + 2 * len(links["calls"] + links["callers"]),
                        ),
                        summary=f"{label} at {p['name']}. {metric.replace('_', ' ').capitalize()} changed from {prior} to {value}.",
                        evidence=dict(
                            log_id=logs[0]["id"],
                            message=msg,
                            metric=metric,
                            before=prior,
                            after=value,
                            dependencies=links,
                        ),
                    )
        return dict(
            summary=" · ".join(signals[:3]) or "No abnormal signals in scope.",
            confidence=70 if signals else 90,
        )


def correlate(findings, affected):
    candidates = [f for f in findings if f.get("cause") and f.get("evidence")]
    if not candidates or len({(f["cause"], f["source"]) for f in candidates}) != 1:
        return None
    f = candidates[0]
    neighbors = {s for group in f["evidence"]["dependencies"].values() for s in group}
    if len(affected) > 1 and not set(neighbors).intersection(affected):
        return None
    return {
        **f,
        "affected": affected,
        "factors": [
            NAMES[k] + " experienced propagated errors"
            for k in affected
            if k != f["source"]
        ],
        "prevention": CATALOG[f["cause"]][5],
    }
