from random import Random
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

NAMES = dict(
    gateway="API Gateway",
    auth="Authentication",
    orders="Order Service",
    payment="Payment Service",
    inventory="Inventory",
    notifications="Notifications",
    postgres="PostgreSQL",
    redis="Redis Cache",
    queue="Message Queue",
)
DEPS = dict(
    gateway=["orders", "auth"],
    auth=["redis"],
    orders=["payment", "inventory", "queue"],
    payment=["postgres"],
    inventory=["postgres"],
    notifications=["queue"],
    queue=[],
    redis=[],
    postgres=[],
)
APPS = list(DEPS)[:6]
# Diagnostic signatures are public engineering knowledge. The selected fault is private.
# label, targets, observable counter, diagnostic log, corrective operation, prevention
CATALOG = {
    "pool": (
        "Connection pool exhaustion",
        ["postgres"],
        "pool_pct",
        "Timed out acquiring connection",
        "Increase connection pool",
        "Alert on sustained pool utilization over 85%.",
    ),
    "slow": (
        "Slow queries",
        ["postgres"],
        "slow_queries",
        "Sequential scan exceeded budget",
        "Restore query index",
        "Track query plans and latency budgets.",
    ),
    "database": (
        "Database unavailable",
        ["postgres"],
        "connection_failures",
        "Database rejected connection",
        "Restore database availability",
        "Exercise failover health checks.",
    ),
    "lock": (
        "Lock contention",
        ["postgres"],
        "blocked_queries",
        "Transaction waiting on lock",
        "Release blocking transaction",
        "Bound transaction lifetime.",
    ),
    "transaction": (
        "High transaction latency",
        ["postgres"],
        "commit_ms",
        "Commit exceeded latency budget",
        "Restore commit capacity",
        "Monitor write saturation.",
    ),
    "crash": (
        "Service crash",
        APPS,
        "exit_count",
        "Process exited unexpectedly",
        "Restart service",
        "Configure process supervision.",
    ),
    "latency": (
        "High response latency",
        APPS,
        "worker_wait_ms",
        "Workers waiting for capacity",
        "Increase worker capacity",
        "Alert on worker wait times.",
    ),
    "memory": (
        "Memory pressure",
        APPS + ["redis"],
        "gc_ms",
        "Allocation stalled during collection",
        "Reclaim simulated memory",
        "Set memory pressure alarms.",
    ),
    "cpu": (
        "CPU saturation",
        APPS,
        "run_queue",
        "Runnable tasks delayed",
        "Increase CPU allocation",
        "Set capacity headroom targets.",
    ),
    "timeout": (
        "Request timeout",
        APPS,
        "deadline_misses",
        "Handler exceeded deadline",
        "Reset stalled workers",
        "Add bounded worker deadlines.",
    ),
    "dependency": (
        "Dependency unavailable",
        APPS + ["redis"],
        "open_circuits",
        "Dependency circuit open",
        "Reconnect dependency",
        "Exercise circuit breaker recovery.",
    ),
    "loss": (
        "Packet loss",
        list(DEPS),
        "lost_packets",
        "Packets dropped on link",
        "Reroute simulated traffic",
        "Alert on transport retransmissions.",
    ),
    "network": (
        "Network latency",
        list(DEPS),
        "link_ms",
        "Link round-trip time elevated",
        "Restore link latency",
        "Monitor per-link latency.",
    ),
    "reset": (
        "Connection reset",
        list(DEPS),
        "resets",
        "Peer reset connection",
        "Rebuild simulated connections",
        "Track reset rates by link.",
    ),
    "partition": (
        "Communication failure",
        list(DEPS),
        "unreachable",
        "Link unreachable",
        "Restore simulated link",
        "Test redundant routes.",
    ),
    "backlog": (
        "Queue backlog",
        ["queue"],
        "overflow",
        "Queue depth above threshold",
        "Increase consumer count",
        "Scale consumers using queue depth.",
    ),
    "consumer": (
        "Consumer failure",
        ["queue", "notifications"],
        "consumer_exits",
        "Consumer went offline",
        "Restart consumer",
        "Monitor consumer heartbeats.",
    ),
    "delay": (
        "Message processing delay",
        ["queue", "notifications"],
        "delivery_lag",
        "Delivery exceeded time budget",
        "Restore processing capacity",
        "Alert on oldest message age.",
    ),
    "duplicate": (
        "Duplicate messages",
        ["queue"],
        "duplicates",
        "Message identifier already delivered",
        "Enable deduplication",
        "Check idempotency per message.",
    ),
    "payment": (
        "Payment processing failure",
        ["payment"],
        "declines",
        "Payment validation failed",
        "Restore payment processor",
        "Track provider decline ratios.",
    ),
    "inventory": (
        "Invalid inventory reservation",
        ["inventory"],
        "rejected_reservations",
        "Invalid stock reservation",
        "Reconcile reservations",
        "Validate stock invariants.",
    ),
    "order": (
        "Order processing failure",
        ["orders"],
        "rejected_orders",
        "Order validation failed",
        "Restore order processing",
        "Run order workflow checks.",
    ),
    "cache": (
        "Cache inconsistency",
        ["redis"],
        "stale_reads",
        "Stale session version",
        "Invalidate stale entries",
        "Monitor cache version mismatch.",
    ),
}


class Payload(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Trigger(Payload):
    scenario: str = "random"
    target: str = "auto"
    severity: Literal["SEV-1", "SEV-2", "SEV-3"] = "SEV-2"
    difficulty: Literal["Easy", "Medium", "Hard"] = "Medium"
    cascade: bool = False
    seed: int | None = Field(None, ge=0, le=2147483647)


def inject(spec, env):
    rng = Random(
        spec.seed if spec.seed is not None else env.settings["seed"] + env.tick
    )
    choices = [
        k
        for k, (_, targets, *_) in CATALOG.items()
        if spec.scenario in ("random", k)
        and (spec.target == "auto" or spec.target in targets)
    ]
    if not choices:
        raise ValueError("Select a supported scenario and target.")
    key = rng.choice(choices)
    target = spec.target if spec.target != "auto" else rng.choice(CATALOG[key][1])
    return {
        **spec.model_dump(),
        "key": key,
        "source": target,
        "start": env.tick + 1,
        "cascade": spec.difficulty == "Hard"
        or (spec.difficulty == "Medium" and spec.cascade),
    }


def effects(fault, tick):
    if not fault or fault.get("fixed"):
        return {}
    target = fault["source"]
    age = tick - fault["start"]
    impacted = {target: "origin"}
    if fault["difficulty"] == "Easy":
        return impacted
    for _ in range(4 if fault["cascade"] else 1):
        for s in list(impacted):
            neighbors = [k for k, v in DEPS.items() if s in v] or DEPS[s]
            for n in neighbors:
                impacted.setdefault(n, "dependency")
    if fault["difficulty"] == "Hard" and age < 3:
        impacted.pop(target)
    return impacted


def options(key):
    return [
        {"id": "mitigate", "label": "Reduce incoming load"},
        {"id": "repair", "label": CATALOG[key][4]},
    ]
