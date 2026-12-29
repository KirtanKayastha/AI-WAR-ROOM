# Architecture notes

AI War Room keeps the simulator, API, persistence, and browser console as separate
boundaries. The diagram below shows the request and event paths used by the local
demo.

```mermaid
flowchart LR
    operator[Operator in browser]
    ui[Next.js console]
    api[FastAPI API]
    runtime[Runtime coordinator]
    agents[Deterministic agents]
    sim[Simulation engine]
    db[(SQLite or PostgreSQL)]
    reports[Reports and replay]

    operator --> ui
    ui <-->|REST + WebSocket| api
    api --> runtime
    runtime --> agents
    runtime --> sim
    runtime <--> db
    runtime --> reports
    reports --> api
```

The simulator never connects to production infrastructure. It generates synthetic
services, telemetry, traces, incidents, and recovery outcomes inside the local
application boundary.

## Boundaries

`backend/app/simulation.py` is a pure deterministic model. It accepts the prior simulated state, logical tick, seed, and a private fault injection, then returns the next state, service frame, structured logs, and traces. It has no database or network access.

`backend/app/runtime.py` is the persistence boundary. It advances the simulator, detects incidents, writes the journal, invokes deterministic investigators, executes approved recovery operations, and verifies health.

`backend/app/agents.py` exposes the role-scoped diagnostic registry. It receives observable records only. The hidden injected key is never placed in an agent observation.

`backend/app/main.py` provides REST and WebSocket transport, session authorization, rate limits, pagination, export endpoints, and the background clock.

`frontend/lib/use-room.ts` is the WebSocket synchronizer. REST provides the initial snapshot and historical data. Incremental packets are merged by immutable record ID so reconnects do not duplicate activity or telemetry.

## Incident lifecycle

`Detected → Investigating → Awaiting approval → Recovering → Verifying → Verified → Resolved`

If a mitigation does not restore health within the verification window, the state becomes `Recovery failed` and a new explicit recovery approval is required. A report is generated only after three consecutive passing health checks.

## Security model

Agent tools are allow-listed per role. Recovery calls map to predefined simulation controls. The API stores only password hashes and session-token digests. WebSockets require an allowed origin and a valid session on every packet. Request bodies are size-limited and mutating requests are rate-limited.
