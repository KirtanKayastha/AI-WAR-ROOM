import { useState, useRef, useEffect } from "react";
import { useVirtualizer } from "@tanstack/react-virtual";
import {
  Play,
  Pause,
  Copy,
  ArrowDownUp,
  FileSearch,
  Waypoints,
  Download,
  History,
  ChevronRight,
} from "lucide-react";
import type {
  Overview,
  Trace,
  Log,
  Incident,
  Replay,
  Journal,
} from "@/lib/types";
import { api, base, merge, clock, nav, serial } from "@/lib/api";
import { Panel, Empty, Modal, Data, Badge, useResource, Jump } from "./shared";
import { Button } from "./ui/button";
import { Timeline } from "./investigation";
import { Topology } from "./topology";
import { Chart } from "./charts";

export function LogViewer({
  room,
  logs,
  service = "",
  incident,
}: {
  room: Overview;
  logs: Log[];
  service?: string;
  incident?: number;
}) {
  const [filter, set] = useState(service),
    [level, setLevel] = useState(""),
    [query, search] = useState(""),
    [paused, pause] = useState<Log[]>(),
    [ascending, sort] = useState(false),
    [selected, select] = useState<Log>(),
    [copied, copy] = useState(false),
    [follow, toggle] = useState(true),
    [range, change] = useState(0);
  const [before, page] = useState(0);
  const path =
    "/logs?limit=500&service=" +
    filter +
    "&severity=" +
    level +
    "&q=" +
    encodeURIComponent(query) +
    (incident ? "&incident_id=" + incident : "") +
    (before ? "&before=" + before : "");
  const { value, error } = useResource<Log[]>(path);
  const data = before ? value || [] : merge(value || [], logs, 1000);
  const rows = (paused || data).filter(
    (l) =>
      (!incident || l.incident_id === incident) &&
      (!range || l.tick >= room.snapshot.tick - range) &&
      (!filter || filter === l.service) &&
      (!level || level === l.severity) &&
      [l.message, l.trace_id, l.data.category]
        .join(" ")
        .toLowerCase()
        .includes(query.toLowerCase()),
  );
  if (ascending) rows.reverse();
  const parent = useRef<HTMLDivElement>(null);
  const virtual = useVirtualizer({
    count: rows.length,
    getScrollElement: () => parent.current,
    estimateSize: () => 45,
    overscan: 10,
  });
  useEffect(() => {
    if (!paused && follow && rows.length)
      virtual.scrollToIndex(ascending ? rows.length - 1 : 0, {
        align: ascending ? "end" : "start",
      });
  }, [rows.length, rows[0]?.id, paused, follow, ascending, virtual]);
  return (
    <Panel
      title={incident ? serial(incident) + " logs" : "Log explorer"}
      icon={<FileSearch />}
      action={
        <Button onClick={() => pause(paused ? undefined : data)}>
          {paused ? <Play size={14} /> : <Pause size={14} />}
          {paused ? "Resume" : "Pause"}
        </Button>
      }
    >
      <div className="toolbar">
        <input
          placeholder="Search logs or trace ID"
          value={query}
          onChange={(e) => {
            search(e.target.value);
            page(0);
          }}
        />
        <select
          aria-label="Service"
          value={filter}
          onChange={(e) => {
            set(e.target.value);
            page(0);
          }}
        >
          <option value="">All services</option>
          {Object.values(room.snapshot.data.services).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
        <select
          aria-label="Severity"
          value={level}
          onChange={(e) => {
            setLevel(e.target.value);
            page(0);
          }}
        >
          <option value="">All levels</option>
          {["DEBUG", "INFO", "WARNING", "ERROR", "CRITICAL"].map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select
          aria-label="Log range"
          value={range}
          onChange={(e) => change(+e.target.value)}
        >
          <option value="0">All times</option>
          {[1, 5, 15, 60].map((n) => (
            <option key={n} value={n * 60}>
              {n} min
            </option>
          ))}
        </select>
        <Button aria-label="Reverse order" onClick={() => sort(!ascending)}>
          <ArrowDownUp size={15} />
        </Button>
        <label className="check">
          <input
            type="checkbox"
            checked={follow}
            onChange={(e) => toggle(e.target.checked)}
          />
          Follow
        </label>
      </div>
      <div ref={parent} className="virtual">
        {!rows.length && (
          <Empty>
            {error || (!value ? "Loading logs…" : "No matching logs")}
          </Empty>
        )}
        <div style={{ height: virtual.getTotalSize(), position: "relative" }}>
          {virtual.getVirtualItems().map((v) => {
            const l = rows[v.index];
            return (
              <button
                className="log-row"
                key={l.id}
                style={{ transform: "translateY(" + v.start + "px)" }}
                onClick={() => {
                  copy(false);
                  select(l);
                }}
              >
                <span className="time">{clock(l.timestamp)}</span>
                <Badge value={l.severity} />
                <b>{l.service}</b>
                <span>{l.message}</span>
                <span>{l.trace_id?.slice(-10)}</span>
              </button>
            );
          })}
        </div>
      </div>
      <div className="toolbar">
        {before > 0 && (
          <Button
            onClick={() => {
              pause(undefined);
              page(0);
            }}
          >
            Latest
          </Button>
        )}
        {value?.length === 500 && (
          <Button
            onClick={() => {
              pause(undefined);
              page(value[499].id);
            }}
          >
            Older logs
          </Button>
        )}
      </div>
      {selected && (
        <Modal title={"Log #" + selected.id} close={() => select(undefined)}>
          <pre>{JSON.stringify(selected, null, 2)}</pre>
          <footer>
            {selected.trace_id && (
              <Jump to={"traces/" + selected.trace_id}>Open trace</Jump>
            )}
            <Button
              onClick={async () => {
                await navigator.clipboard.writeText(JSON.stringify(selected));
                copy(true);
              }}
            >
              <Copy size={14} />
              {copied ? "Copied" : "Copy log"}
            </Button>
          </footer>
        </Modal>
      )}
    </Panel>
  );
}
export function Traces({
  traces,
  id,
  incident,
}: {
  traces: Trace[];
  id?: string;
  incident?: number;
}) {
  const [query, filter] = useState(""),
    [failed, toggle] = useState(false);
  const { value: focused } = useResource<Trace>(
    id ? "/traces/" + encodeURIComponent(id) : "",
  );
  const { value, error } = useResource<Trace[]>(
    "/traces?limit=300" + (incident ? "&incident_id=" + incident : ""),
  );
  const list = merge(value || [], traces)
    .filter(
      (t) =>
        (!incident || t.incident_id === incident) &&
        (!failed || t.failed) &&
        (t.trace_id + t.data.path).includes(query),
    )
    .slice(0, 100);
  const selected = id
    ? focused ||
      value?.find((t) => t.trace_id === id) ||
      list.find((t) => t.trace_id === id)
    : list[0];
  const max =
    selected && Math.max(...selected.data.spans.map((s) => s.duration));
  return (
    <>
      <div className="toolbar panel">
        <input
          placeholder="Search trace ID or path"
          value={query}
          onChange={(e) => filter(e.target.value)}
        />
        <label className="check">
          <input
            type="checkbox"
            checked={failed}
            onChange={(e) => toggle(e.target.checked)}
          />
          Failed only
        </label>
      </div>
      <div className="split reverse">
        <Panel
          title={incident ? serial(incident) : "Requests"}
          icon={<Waypoints />}
        >
          <div className="trace-list">
            {list.map((t) => (
              <button
                key={t.id}
                className={"list-item " + (t === selected ? "chosen" : "")}
                onClick={() =>
                  nav(
                    (incident
                      ? "traces/incident/" + incident + "/"
                      : "traces/") + t.trace_id,
                  )
                }
              >
                <span className={t.failed ? "red" : "green"}>
                  {t.data.status}
                </span>
                <span className="grow">
                  {t.data.path}
                  <small>
                    {clock(t.timestamp)} · {t.trace_id.slice(-8)}
                  </small>
                </span>
                <b>{t.duration} ms</b>
              </button>
            ))}
            {!list.length && <Empty>{error || "No matching traces"}</Empty>}
          </div>
        </Panel>
        <Panel
          title="Trace waterfall"
          action={
            selected && <Badge value={selected.failed ? "Failed" : "Success"} />
          }
        >
          {selected ? (
            <div className="pad stack">
              <p className="time">{selected.trace_id}</p>
              <h2>
                POST {selected.data.path} · {selected.duration} ms
              </h2>
              {selected.data.spans.map((s) => (
                <div key={s.id} className="span">
                  <div className="row between">
                    <b>
                      {s.id} · {s.service}
                    </b>
                    <span className="muted">
                      {s.parent === null ? "Root" : "Parent " + s.parent} ·{" "}
                      {s.duration} ms
                    </span>
                  </div>
                  <div className="track">
                    <div
                      style={{
                        width: (s.duration / selected.duration) * 100 + "%",
                        marginLeft: (s.start / selected.duration) * 100 + "%",
                        background: s.failed
                          ? "var(--red)"
                          : s.duration === max
                            ? "var(--amber)"
                            : "var(--blue)",
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <Empty>Select a request</Empty>
          )}
        </Panel>
      </div>
    </>
  );
}
export function Report({ id }: { id: number }) {
  const { value: i, error } = useResource<
    Incident & { timeline: Journal[]; downtime_seconds: number }
  >("/reports/" + id);
  const [failure, set] = useState("");
  async function download(format: string) {
    try {
      const res = await fetch(
        base + "/reports/" + id + "/export?format=" + format,
        { method: "POST", credentials: "include" },
      );
      if (!res.ok) throw Error("Export failed. Try again.");
      const link = document.createElement("a");
      link.href = URL.createObjectURL(await res.blob());
      link.download = serial(id) + "." + format;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 3000);
    } catch (e) {
      set((e as Error).message);
    }
  }
  if (!i?.diagnosis) return <Empty>{error || "Loading report…"}</Empty>;
  return (
    <>
      <section className="panel pad stack">
        <div className="row wrap">
          <Badge value={i.severity} />
          <Badge value={i.status} />
          <span className="muted">{i.downtime_seconds} seconds</span>
        </div>
        <h2 className="headline">{i.title}</h2>
        <p>
          {i.affected.join(" · ")} | {new Date(i.created).toLocaleString()} –{" "}
          {new Date(i.resolved!).toLocaleString()}
        </p>
        <b>{i.diagnosis.summary}</b>
        <p>
          {i.diagnosis.evidence.message} · {i.diagnosis.confidence}% confidence
        </p>
        <p>Prevention · {i.diagnosis.prevention}</p>
        <div className="row wrap">
          <Button variant="default" onClick={() => nav("replay/" + id)}>
            <History size={15} />
            Replay
          </Button>
          {["pdf", "md", "json"].map((f) => (
            <Button key={f} onClick={() => download(f)}>
              <Download size={15} />
              {f.toUpperCase()}
            </Button>
          ))}
        </div>
        {failure && <p role="alert">{failure}</p>}
      </section>
      <Timeline events={i.timeline} />
    </>
  );
}
export function Playback({ id }: { id: number }) {
  const [tick, seek] = useState(0),
    [speed, rate] = useState(1),
    [playing, play] = useState(false),
    [replay, set] = useState<Replay>(),
    [error, fail] = useState("");
  useEffect(() => {
    let valid = true;
    api<Replay>("/incidents/" + id + "/replay?tick=" + tick)
      .then((r) => {
        if (valid) {
          set(r);
          if (r.tick === r.end) play(false);
        }
      })
      .catch((e) => {
        fail(e.message);
        play(false);
      });
    return () => {
      valid = false;
    };
  }, [id, tick]);
  useEffect(() => {
    if (!playing || !replay) return;
    const timer = setTimeout(() => seek(replay.tick + 1), 1000 / speed);
    return () => clearTimeout(timer);
  }, [replay, playing, speed]);
  if (!replay || error) return <Empty>{error || "Loading recording…"}</Empty>;
  return (
    <>
      <div className="toolbar panel">
        <Button
          onClick={() => {
            if (replay.tick === replay.end) seek(replay.start);
            play(!playing);
          }}
        >
          {playing ? <Pause size={14} /> : <Play size={14} />}
          {playing ? "Pause" : "Play"}
        </Button>
        <input
          aria-label="Recording position"
          type="range"
          min={replay.start}
          max={replay.end}
          value={tick || replay.start}
          onChange={(e) => {
            play(false);
            seek(+e.target.value);
          }}
        />
        <span>
          {replay.tick - replay.start} / {replay.end - replay.start}s
        </span>
        <select
          aria-label="Speed"
          value={speed}
          onChange={(e) => rate(+e.target.value)}
        >
          {[0.5, 1, 2, 4].map((n) => (
            <option key={n} value={n}>
              {n}×
            </option>
          ))}
        </select>
      </div>
      <div className="split">
        <Topology services={replay.snapshot.data.services} />
        <Timeline
          title="Recorded events"
          events={[...replay.events].reverse()}
        />
      </div>
      <div className="twocol">
        <Chart history={replay.history} metric="latency" />
        <Panel title="Recorded logs">
          {replay.logs.slice(0, 5).map((l) => (
            <div className="signal-row" key={l.id}>
              {clock(l.timestamp)} · {l.message}
            </div>
          ))}
        </Panel>
      </div>
    </>
  );
}
