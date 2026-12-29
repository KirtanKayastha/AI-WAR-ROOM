import { useState } from "react";
import {
  UsersRound,
  ChevronRight,
  ListTree,
  Radio,
  CheckCheck,
  ShieldAlert,
  Zap,
  ClipboardList,
  AlertTriangle,
  ArrowRight,
  FileText,
  History,
} from "lucide-react";
import type { Overview, Incident, Journal, Log } from "@/lib/types";
import { api, clock, merge, nav, serial } from "@/lib/api";
import {
  AgentIcon,
  Badge,
  Modal,
  Panel,
  Jump,
  Empty,
  useResource,
  Data,
} from "./shared";
import { Chart } from "./charts";
import type { Stats } from "@/lib/types";
import { Button } from "./ui/button";

export function Trigger({
  room,
  close,
  run,
}: {
  room: Overview;
  close: () => void;
  run: () => void;
}) {
  const [scenario, choose] = useState("random"),
    [target, setTarget] = useState("auto"),
    [difficulty, setDifficulty] = useState("Medium"),
    [severity, setSeverity] = useState("SEV-2"),
    [cascade, toggle] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const services = room.snapshot.data.services;
  async function submit() {
    setBusy(true);
    try {
      await api("/incidents/trigger", {
        scenario,
        target,
        difficulty,
        severity,
        cascade,
      });
      run();
      close();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <Modal title="Break something" close={close}>
      <p>
        Inject a failure into the simulated store. Recovery will wait for your
        approval.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label>
          Incident type
          <select
            value={scenario}
            onChange={(e) => {
              choose(e.target.value);
              setTarget("auto");
            }}
          >
            <option value="random">Random incident</option>
            {Object.entries(room.scenarios).map(([k, v]) => (
              <option key={k} value={k}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
        <label>
          Target service
          <select value={target} onChange={(e) => setTarget(e.target.value)}>
            <option value="auto">Choose automatically</option>
            {(room.scenarios[scenario]?.targets || Object.keys(services)).map(
              (s) => (
                <option key={s} value={s}>
                  {services[s].name}
                </option>
              ),
            )}
          </select>
        </label>
        <div className="twocol">
          <label>
            Severity
            <select
              value={severity}
              onChange={(e) => setSeverity(e.target.value)}
            >
              {["SEV-1", "SEV-2", "SEV-3"].map((s, i) => (
                <option key={s} value={s}>
                  {s} · {["Critical", "Major", "Minor"][i]}
                </option>
              ))}
            </select>
          </label>
          <label>
            Difficulty
            <select
              value={difficulty}
              onChange={(e) => setDifficulty(e.target.value)}
            >
              {["Easy", "Medium", "Hard"].map((s) => (
                <option key={s}>{s}</option>
              ))}
            </select>
          </label>
        </div>
        <label className="check">
          <input
            type="checkbox"
            checked={
              difficulty === "Hard" || (difficulty === "Medium" && cascade)
            }
            onChange={(e) => toggle(e.target.checked)}
            disabled={difficulty !== "Medium"}
          />
          Cascading failure
        </label>
        {error && <p role="alert">{error}</p>}
        <footer>
          <Button type="button" onClick={close}>
            Cancel
          </Button>
          <Button variant="destructive" disabled={busy}>
            <Zap size={16} />
            Inject failure
          </Button>
        </footer>
      </form>
    </Modal>
  );
}
export function AgentList({
  room,
  full = false,
}: {
  room: Overview;
  full?: boolean;
}) {
  const [agent, pick] = useState("");
  const details = useResource<Journal[]>(
    agent ? "/agents/" + encodeURIComponent(agent) : "",
    agent ? room.events[0]?.id : 0,
  );
  const incident = room.active;
  const events = incident
    ? room.events.filter((e) => e.incident_id === incident.id)
    : [];
  return (
    <Panel
      title="Investigation agents"
      icon={<UsersRound />}
      className="agents"
      action={!full ? <Jump to="agents">View all</Jump> : undefined}
    >
      <div className="roster">
        {Object.entries(room.agents).map(([name, description], idx) => {
          const finding = events.find(
            (e) => e.actor === name && e.kind === "finding",
          );
          const step = events.filter((e) => e.kind === "finding").length + 1;
          const status =
            !incident || incident.status === "Detected"
              ? "Idle"
              : finding
                ? "Completed"
                : idx === 0
                  ? incident.diagnosis
                    ? "Reporting"
                    : "Analyzing"
                  : idx === step
                    ? "Investigating"
                    : "Waiting";
          return (
            <button
              className="roster-item"
              key={name}
              onClick={() => pick(name)}
            >
              <AgentIcon index={idx} />
              <span>
                <b>{name}</b>
                <small>
                  {full
                    ? finding?.message || description
                    : [
                        "Coordination",
                        "Application services",
                        "Data & storage",
                        "Connectivity",
                        "Access & identity",
                      ][idx]}
                </small>
              </span>
              <Badge value={status} />
            </button>
          );
        })}
      </div>
      {agent && (
        <Modal title={agent} close={() => pick("")}>
          <p>{room.agents[agent]}</p>
          <Timeline events={details.value || []} title="Recent activity" />
        </Modal>
      )}
    </Panel>
  );
}
export function ActivityFeed({ room, logs }: { room: Overview; logs: Log[] }) {
  const rows = room.events
    .filter((e) => !["tool", "task", "health"].includes(e.kind))
    .slice(0, 4);
  const health = room.events.find((e) => e.kind === "health");
  const stream = [...rows, ...(health ? [health] : []), ...logs.slice(0, 4)]
    .sort((a, b) => b.tick - a.tick)
    .slice(0, 5);
  return (
    <Panel
      title="Live activity"
      icon={<Radio />}
      action={<Jump to="logs">Live logs</Jump>}
    >
      {stream.map((e) => (
        <button
          key={("kind" in e ? "e" : "l") + e.id}
          className="feed-line"
          onClick={() =>
            nav(
              e.incident_id
                ? "incidents/" + e.incident_id
                : "service" in e
                  ? "logs/" + e.service
                  : "infrastructure",
            )
          }
        >
          <span className="time">{clock(e.timestamp)}</span>
          <i
            className={
              "signal " +
              ("severity" in e && e.severity === "ERROR" ? "bad" : "")
            }
          />
          <b>
            {"actor" in e
              ? e.actor
              : room.snapshot.data.services[e.service]?.name}
          </b>
          <span>{e.message}</span>
        </button>
      ))}
    </Panel>
  );
}
export function Timeline({
  events,
  title = "Investigation timeline",
}: {
  events: Journal[];
  title?: string;
}) {
  const [tools, show] = useState(false);
  const visible = events.filter((e) => tools || e.kind !== "tool");
  return (
    <Panel
      title={title}
      icon={<ListTree />}
      action={
        <label className="check">
          <input
            type="checkbox"
            checked={tools}
            onChange={(e) => show(e.target.checked)}
          />
          Tool calls
        </label>
      }
    >
      <div className="timeline">
        {visible.length === 0 && <Empty>No events yet</Empty>}
        {visible.map((e) => (
          <details key={e.id}>
            <summary>
              <span className="time">{clock(e.timestamp)}</span>
              <div>
                <b>{e.actor}</b>
                <span className="tag">{e.kind}</span>
                <p>{e.message}</p>
              </div>
              <ChevronRight size={14} />
            </summary>
            <pre>
              {JSON.stringify(
                Object.keys(e.data).length
                  ? e.data
                  : { tick: e.tick, timestamp: e.timestamp },
                null,
                2,
              )}
            </pre>
          </details>
        ))}
      </div>
    </Panel>
  );
}
export function IncidentList({
  room,
  reports = false,
}: {
  room: Overview;
  reports?: boolean;
}) {
  const [query, filter] = useState(""),
    [status, change] = useState(""),
    [before, page] = useState(0);
  const { value, error } = useResource<Incident[]>(
    (reports ? "/reports" : "/incidents") +
      "?limit=50" +
      (before ? "&before=" + before : ""),
    room.active?.status,
  );
  const list = value?.filter(
    (i) =>
      (i.title + serial(i.id) + i.severity)
        .toLowerCase()
        .includes(query.toLowerCase()) &&
      (!status || status === i.status),
  );
  return (
    <Panel
      title={reports ? "Resolved incidents" : "Incident history"}
      icon={<ClipboardList />}
    >
      <div className="toolbar">
        <input
          placeholder="Search title, ID or severity"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        {!reports && (
          <select
            aria-label="Status"
            value={status}
            onChange={(e) => change(e.target.value)}
          >
            <option value="">All statuses</option>
            {Array.from(new Set(value?.map((i) => i.status))).map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        )}
      </div>
      {!list?.length ? (
        <Empty>
          {error ||
            (!value
              ? "Loading…"
              : query || status
                ? "No matching incidents"
                : reports
                  ? "Resolve an incident to generate its report."
                  : "No incidents yet. Use Break something to begin.")}
        </Empty>
      ) : (
        list.map((i) => (
          <button
            className="list-item"
            key={i.id}
            onClick={() => nav((reports ? "reports/" : "incidents/") + i.id)}
          >
            <span className="time">{serial(i.id)}</span>
            <Badge value={i.severity} />
            <div className="grow">
              <b>{i.title}</b>
              <small>
                {new Date(i.created).toLocaleString()} · {i.difficulty}
              </small>
            </div>
            <Badge value={i.status} />
            <ChevronRight size={16} />
          </button>
        ))
      )}
      <div className="row px-5">
        {before > 0 && <Button onClick={() => page(0)}>Latest</Button>}
        {value?.length === 50 && (
          <Button onClick={() => page(value[49].id)}>Older</Button>
        )}
      </div>
    </Panel>
  );
}
export function IncidentDetail({
  id,
  room,
  logs,
  write,
  history,
}: {
  id: number;
  room: Overview;
  logs: Log[];
  write: boolean;
  history: Stats[];
}) {
  const active = room.active?.id === id ? room.active : null;
  const data = useResource<Incident>("/incidents/" + id, !!active);
  const timeline = useResource<Journal[]>(
    "/incidents/" + id + "/timeline",
    active?.status,
  );
  const recorded = useResource<Log[]>(
    "/logs?incident_id=" + id,
    active?.status,
  );
  const i = active || data.value;
  const events = merge(
    timeline.value || [],
    room.events.filter((e) => e.incident_id === id),
  );
  const [error, setError] = useState(""),
    [choice, choose] = useState<{ id: string; label: string }>(),
    [busy, setBusy] = useState(false);
  async function command(op: string) {
    setBusy(true);
    setError("");
    try {
      await api(
        "/incidents/" + id + "/" + op,
        choice ? { action: choice.id, approved: true } : undefined,
        "POST",
      );
      choose(undefined);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  if (!i) return <Empty>{data.error || "Loading incident…"}</Empty>;
  const d = i.diagnosis,
    resolved = i.status === "Resolved";
  const recent = merge(
    recorded.value || [],
    logs.filter((l) => l.incident_id === id),
  ).filter((l) => l.severity !== "INFO");
  return (
    <>
      <section className="panel pad stack">
        <div className="row wrap">
          <Badge value={i.severity} />
          <Badge value={i.status} />
          <span className="muted">
            {i.difficulty} · {new Date(i.created).toLocaleString()}
          </span>
        </div>
        <h2 className="headline">{i.title}</h2>
        <p>
          {i.affected
            .map((s) => room.snapshot.data.services[s].name)
            .join(" · ")}
        </p>
        <div className="row wrap">
          {write && ["Detected", "Inconclusive"].includes(i.status) && (
            <Button
              disabled={busy}
              variant="default"
              onClick={() => command("investigate")}
            >
              Start investigation
            </Button>
          )}
          {resolved && (
            <>
              <Button variant="default" onClick={() => nav("reports/" + id)}>
                <FileText size={15} />
                View report
              </Button>
              <Button onClick={() => nav("replay/" + id)}>
                <History size={15} />
                Replay
              </Button>
            </>
          )}
          <Jump to={"logs/incident/" + id}>Incident logs</Jump>
          <Jump to={"traces/incident/" + id}>Request traces</Jump>
        </div>
      </section>
      <div className="split">
        <Timeline events={events} />
        <div className="stack">
          <Panel title="Diagnosis & recovery" icon={<ShieldAlert />}>
            <div className="pad stack">
              {d ? (
                <>
                  <div className="row between">
                    <b>Root cause</b>
                    <Badge value={d.confidence + "% confidence"} />
                  </div>
                  <p>{d.summary}</p>
                  <p>
                    Log #{d.evidence.log_id} · {d.evidence.message}
                  </p>
                  {d.factors.map((f) => (
                    <small key={f}>{f}</small>
                  ))}
                  {write &&
                    ["Awaiting approval", "Recovery failed"].includes(
                      i.status,
                    ) && (
                      <>
                        {i.status === "Recovery failed" && (
                          <p role="alert">
                            Verification failed. The incident remains open.
                          </p>
                        )}
                        <b>Choose a recovery action</b>
                        {[...d.actions].reverse().map((a) => (
                          <Button
                            key={a.id}
                            variant={a.id === "repair" ? "default" : "outline"}
                            onClick={() => choose(a)}
                          >
                            {a.label}
                            <ArrowRight size={14} />
                          </Button>
                        ))}
                      </>
                    )}
                  {resolved && (
                    <p className="green">
                      Recovery verified ·{" "}
                      {new Date(i.resolved!).toLocaleString()}
                    </p>
                  )}
                </>
              ) : (
                <p>
                  {i.status === "Investigating"
                    ? "Specialists are correlating metrics, logs and dependencies."
                    : i.status === "Inconclusive"
                      ? "Conflicting evidence. Request another investigation."
                      : "Waiting for investigation."}
                </p>
              )}
              {error && <p role="alert">{error}</p>}
            </div>
          </Panel>
          {active && <Chart history={history.slice(-60)} metric="latency" />}
          <Panel title="Observed signals" icon={<AlertTriangle />}>
            {recent.slice(0, 5).map((l) => (
              <div key={l.id} className="signal-row">
                <span className="time">
                  {clock(l.timestamp)} · {l.service}
                </span>
                <p>{l.message}</p>
              </div>
            ))}
          </Panel>
        </div>
      </div>
      {choice && (
        <Modal title="Approve recovery" close={() => choose(undefined)}>
          <b>{choice.label}</b>
          <p>
            This operation changes only the simulation. The monitor will check
            service health before resolving the incident.
          </p>
          {error && <p role="alert">{error}</p>}
          <footer>
            <Button onClick={() => choose(undefined)}>Cancel</Button>
            <Button
              variant="default"
              disabled={busy}
              onClick={() => command("recover")}
            >
              <CheckCheck size={16} />
              Approve recovery
            </Button>
          </footer>
        </Modal>
      )}
    </>
  );
}
