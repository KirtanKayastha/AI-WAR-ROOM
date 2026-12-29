# AI War Room

> **Simulation disclaimer**  AI War Room is a local, isolated production-incident
> simulator. Every service, metric, log, trace, incident, agent finding, and
> recovery action shown in the console is synthetic. It never connects to a real
> production environment, executes commands against infrastructure, or changes a
> real database.

AI War Room models a storefront environment, injects deterministic failures, gives
specialist agents evidence-backed diagnostic tools, and requires operator approval
before simulated recovery.

## What is included

- Nine simulated services with dependency topology, request traffic, metrics, logs, and traces.
- Seeded incidents covering database, service, network, queue, and application failures.
- Easy, Medium, and Hard incidents with optional cascades.
- Five deterministic investigation agents with role-scoped structured tools.
- Live WebSocket updates for metrics, logs, incident events, agent activity, and topology state.
- Recovery approval, verification, failed-recovery handling, incident replay, analytics, and reports.
- JSON, Markdown, and PDF report exports.
- Local demo session, optional Owner/Operator/Viewer accounts, request validation, rate limits, WebSocket origin checks, audit events, and retention pruning.
- An `AIProvider` protocol for future Gemini, Groq, OpenRouter, or OpenAI-compatible adapters. Provider calls are disabled in this release and simulation output is always labeled as simulation.

The application database stores the simulator journal. It is separate from the
simulated PostgreSQL service shown in the topology.

## Screenshots

The captures below are from the local deterministic demo. They show the complete
operator flow from a healthy topology through diagnosis, approval, and a resolved
incident report.

![System overview with service topology and investigation agents](docs/screenshots/dashboard.png)

![Failure injection dialog](docs/screenshots/failure-injection.png)

![Investigation evidence and root-cause diagnosis](docs/screenshots/investigation-evidence.png)

![Operator approval gate for a simulated recovery](docs/screenshots/recovery-approval.png)

![Resolved incident report with replay and export actions](docs/screenshots/resolved-report.png)

The console is responsive on smaller screens as well.

![Mobile overview](docs/screenshots/mobile.png)

See [the demo walkthrough](docs/demo.md) for the screenshot sequence and
reproducible incident examples. See the [full user guide](docs/user-guide.md)
for detailed operating instructions, lifecycle states, scenario reference, and
troubleshooting.

### Detailed UI views

![Service topology close-up](docs/screenshots/service-topology.png)

![Investigation timeline close-up](docs/screenshots/investigation-timeline.png)

![Diagnosis and recovery close-up](docs/screenshots/diagnosis-panel.png)

![Recovery approval close-up](docs/screenshots/approval-dialog.png)

![Report summary close-up](docs/screenshots/report-summary.png)

![Report timeline close-up](docs/screenshots/report-timeline.png)

## Run locally

Requirements are Node.js 24 or newer and Python 3.12 or newer. PostgreSQL is recommended for deployment. The default local configuration uses SQLite so the demo starts without credentials.

```powershell
Copy-Item .env.example backend/.env
py -3.12 -m venv backend/.venv
backend/.venv/Scripts/python.exe -m pip install -r backend/requirements-dev.txt
backend/.venv/Scripts/alembic.exe upgrade head
backend/.venv/Scripts/python.exe -m uvicorn app.main:app --app-dir backend --reload --port 8000
```

In another terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000`. The default demo account is `demo` with an empty password. Set `OWNER_PASSWORD` before starting the API to provision an Owner account and disable demo access. Use Settings to configure the seed, simulation speed, and investigation behavior.

## Docker Compose

```powershell
Copy-Item .env.example .env
# Edit .env and set DB_PASSWORD to a local value before starting Compose.
docker compose up --build
```

Compose runs PostgreSQL for application persistence, the FastAPI API on port 8000, and Next.js on port 3000. The simulated PostgreSQL and Redis services remain in the simulation domain.

## Test and quality checks

```powershell
backend/.venv/Scripts/python.exe -m pytest -q
cd frontend
npm run check
npm test
npm run build
npm run e2e
```

The backend suite covers all registered scenario types at all three difficulty levels, role permissions, validation, persistence across restart, WebSockets, recovery failures, exports, and replay. The browser suite covers desktop and mobile layouts, topology inspection, five incident investigations, failed recovery, reports, and replay.

## Architecture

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

The simulator advances one logical second at a time. Every request receives a
deterministic trace ID. Logs, traces, metric snapshots, events, findings, tool
executions, recovery actions, and reports are persisted. A 30-day default
retention policy removes unlinked high-frequency telemetry while preserving
incident evidence. See [the architecture notes](docs/architecture.md) for the
boundary and lifecycle details.

## Incident walkthroughs

Each walkthrough follows the same four stages. Detection comes from synthetic
health and telemetry signals. Investigation uses role-scoped deterministic tools.
Root cause is correlated from observable evidence. Recovery changes a predefined
simulation control only after operator approval.

### Connection pool exhaustion

1. **Detection**  Inject `pool` against `postgres`. PostgreSQL reaches 100% pool
   utilization, checkout traces slow down, and dependent services report errors.
2. **Investigation**  The Database Engineer compares the baseline pool metric,
   queries the diagnostic timeout log, and checks the dependency graph.
3. **Root cause**  The Incident Commander correlates the finding as connection
   pool exhaustion at PostgreSQL and records the affected payment and inventory
   paths.
4. **Recovery**  Approve **Increase connection pool**. Three consecutive health
   checks pass and the report records the prevention guidance.

### Network latency

1. **Detection**  Inject `network` against `payment`. The simulated link latency
   rises and checkout traces propagate the delay through orders and PostgreSQL.
2. **Investigation**  The Network Engineer traces the slowest request, inspects
   dependencies, and compares link metrics with the healthy baseline.
3. **Root cause**  The diagnosis identifies elevated network latency at Payment
   Service with evidence from the link metric and affected trace.
4. **Recovery**  Approve **Restore link latency**. The simulator increments its
   link generation and verifies the topology before resolution.

### Queue consumer failure

1. **Detection**  Inject `consumer` against `queue`. Consumers go offline,
   notification delivery stalls, and backlog grows.
2. **Investigation**  The Backend Engineer inspects queue metrics and request
   traces while the commander correlates the propagated notifications impact.
3. **Root cause**  The diagnosis identifies a failed queue consumer from the
   consumer exit signal and delivery lag.
4. **Recovery**  Approve **Restart consumer**. Consumer capacity returns and the
   backlog drains during verification.

### Cache inconsistency

1. **Detection**  Inject `cache` against `redis`. Stale session reads degrade the
   authentication path and produce synthetic access failures.
2. **Investigation**  The Security Analyst queries authentication errors, checks
   Redis health, and compares the cache generation with the baseline.
3. **Root cause**  The diagnosis identifies a cache inconsistency at Redis Cache
   and lists the authentication impact as a propagated factor.
4. **Recovery**  Approve **Invalidate stale entries**. The cache generation is
   advanced inside the simulator and health checks complete.

## Deterministic mode works without API keys

The default provider is `Disabled`. All five investigation roles use the
deterministic implementation in `backend/app/agents.py`, with seeded simulation
state and role-scoped diagnostic tools. You can run the local SQLite demo without
Gemini, Groq, OpenRouter, OpenAI-compatible credentials, or any network access.
The provider interface in `backend/app/providers.py` is a future integration seam.
It does not make external calls in this release, and simulated findings are never
presented as LLM output.

## Secret handling and repository verification

Keep local configuration in ignored files. `.env.example` contains placeholders
only. Docker Compose requires `DB_PASSWORD` from your local `.env` and does not
ship a fallback database password. Local SQLite files, logs, virtual environments,
`.local/` captures, credential directories, and key material are ignored by Git.

Before committing, run the checks in [docs/security.md](docs/security.md). They
confirm that environment files, database credentials, API keys, and local secret
files are absent from the Git index and that tracked text contains no populated
credential assignments.

## Current limitations and roadmap

- AI provider adapters are an interface only. No external API key is required or used.
- Authentication is local account/session based. Multi-tenant environments and SSO are not included.
- The PDF exporter is intentionally compact and uses stored incident evidence.
- Redis is optional for future distributed coordination. The local event fan-out uses asyncio.
- Future phases can add real provider adapters, richer role administration, alert policies, and deployment observability without changing the agent or simulation interfaces.
