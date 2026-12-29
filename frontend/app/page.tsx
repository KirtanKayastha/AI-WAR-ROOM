"use client";
import { useEffect, useState } from "react";
import { motion } from "framer-motion";
import {
  LayoutDashboard,
  Network,
  Siren,
  UsersRound,
  ScrollText,
  Waypoints,
  ChartNoAxesCombined,
  Files,
  Settings2,
  PanelLeft,
  Bell,
  ChevronRight,
  ChevronDown,
  FlaskConical,
  ChevronsUpDown,
  Zap,
  Activity,
  ShoppingBag,
  Menu,
  X,
  Radio,
  ArrowUpRight,
  ShieldCheck,
} from "lucide-react";
import { useRoom } from "@/lib/use-room";
import { api, nav, serial, clock } from "@/lib/api";
import type { Account } from "@/lib/types";
import { Badge, Modal, Range, Empty, Jump } from "@/components/shared";
import { Button } from "@/components/ui/button";
import { Metrics, Chart, Analytics } from "@/components/charts";
import { Topology, ServiceTable } from "@/components/topology";
import {
  ActivityFeed,
  AgentList,
  Trigger,
  IncidentList,
  IncidentDetail,
  Timeline,
} from "@/components/investigation";
import { LogViewer, Traces, Report, Playback } from "@/components/telemetry";
import { Settings } from "@/components/settings";

const pages = [
  ["overview", "Overview", LayoutDashboard],
  ["infrastructure", "Infrastructure", Network],
  ["incidents", "Incidents", Siren],
  ["agents", "Agents", UsersRound],
  ["logs", "Live logs", ScrollText],
  ["traces", "Traces", Waypoints],
  ["analytics", "Analytics", ChartNoAxesCombined],
  ["reports", "Incident reports", Files],
  ["settings", "Settings", Settings2],
] as const;
function Brand() {
  return (
    <div className="brand">
      <svg width="32" height="34" viewBox="0 0 34 36" fill="none" aria-hidden>
        <path d="M17 1 32 9.5V26L17 35 2 26V9.5Z" fill="#5286ff" />
        <path d="m2 9.5 15 8.6V35L2 26Z" fill="#3266df" />
        <path d="m32 9.5-15 8.6V35l15-9Z" fill="#244cb3" />
        <path
          d="M7 14.5 12 23l5-12 5 12 5-8.5"
          stroke="white"
          strokeWidth="2.7"
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      </svg>
      <strong>AI War Room</strong>
    </div>
  );
}
function Login({
  accept,
  initial,
}: {
  accept: (m: Account) => void;
  initial: string;
}) {
  const [error, set] = useState(initial);
  return (
    <main className="center">
      <section className="panel pad w-full max-w-sm">
        <Brand />
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              accept(
                await api<Account>(
                  "/session",
                  Object.fromEntries(new FormData(e.currentTarget)),
                ),
              );
            } catch (e) {
              set((e as Error).message);
            }
          }}
        >
          <p>{error}</p>
          <label>
            Username
            <input name="name" required />
          </label>
          <label>
            Password
            <input type="password" name="password" required />
          </label>
          <Button variant="default">Sign in</Button>
        </form>
      </section>
    </main>
  );
}
export default function Home() {
  const {
    room,
    online,
    logs,
    traces,
    history,
    account,
    setAccount,
    auth,
    error,
    retry,
  } = useRoom();
  const [route, setRoute] = useState("overview"),
    [collapsed, fold] = useState(false),
    [mobile, open] = useState(false),
    [range, change] = useState(60),
    [modal, show] = useState(""),
    [pending, wait] = useState(false),
    [seen, mark] = useState(0);
  useEffect(() => {
    const read = () => {
      setRoute(location.hash.slice(1) || "overview");
      open(false);
      show("");
      window.scrollTo(0, 0);
    };
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);
  useEffect(() => {
    if (pending && room?.active) {
      wait(false);
      nav("incidents/" + room.active.id);
    }
  }, [pending, room?.active]);
  if (!account && auth) return <Login accept={setAccount} initial={error} />;
  if (!room || !account)
    return (
      <div className="center">
        <Brand />
        <p>{error || "Connecting to simulator…"}</p>
        {error && <Button onClick={retry}>Reconnect</Button>}
      </div>
    );
  const [slug, arg, third, fourth] = route.split("/");
  const [page, title] =
    pages.find(([s]) => s === slug) ||
    (slug === "replay" ? ["replay", "Incident replay"] : pages[0]);
  const id = Number(arg),
    data = room.snapshot.data,
    active = room.active,
    can = account.role !== "Viewer";
  const recent = history.slice(-range);
  const notifications = room.events.filter((e) =>
    ["detection", "diagnosis", "verification", "resolved"].includes(e.kind),
  );
  const notice = room.settings.notifications && notifications[0]?.id > seen;
  const caption =
    page === "overview"
      ? "System overview"
      : arg && ["incidents", "reports", "replay"].includes(page)
        ? serial(id) +
          (page === "reports" ? " report" : page === "replay" ? " replay" : "")
        : title;
  const status = !online
    ? "Connecting"
    : data.summary.healthy === 9
      ? "All systems operational"
      : "Service disruption";
  return (
    <div
      className={
        "shell " +
        (collapsed ? "collapsed " : "") +
        (mobile ? "mobile-open" : "")
      }
    >
      {mobile && (
        <button
          aria-label="Close navigation"
          className="scrim"
          onClick={() => open(false)}
        />
      )}
      <aside>
        <Brand />
        <button className="environment" onClick={() => show("env")}>
          <span className="env-icon">
            <ShoppingBag size={17} />
          </span>
          <span className="grow">
            <b>Storefront</b>
            <small>Simulated production</small>
          </span>
          <ChevronsUpDown size={15} />
        </button>
        <nav>
          {pages.map(([s, label, Icon], index) => (
            <div key={s} className={s === "settings" ? "settings-link" : ""}>
              {index === 0 && <div className="nav-heading">Workspace</div>}
              {index === 4 && <div className="nav-heading">Observability</div>}
              <a
                href={"#" + s}
                aria-label={label}
                title={label}
                aria-current={
                  page === s || (s === "reports" && page === "replay")
                    ? "page"
                    : undefined
                }
                onClick={() => open(false)}
              >
                <Icon size={17} />
                <span>{label}</span>
                {s === "incidents" && active && <em>1</em>}
              </a>
            </div>
          ))}
        </nav>
        <div className="session-card">
          <div className="row">
            <Radio size={16} />
            <b>Simulator</b>
            <span>{room.settings.speed}×</span>
          </div>
          <div className="row">
            <i className={"signal " + (!online ? "bad" : "")} />
            {online ? "Connected" : "Reconnecting"}
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header>
          <div className="row">
            <button
              className="icon-btn desktop"
              aria-label="Toggle sidebar"
              onClick={() => fold(!collapsed)}
            >
              <PanelLeft size={17} />
            </button>
            <button
              className="icon-btn mobile"
              aria-label="Open navigation"
              onClick={() => open(true)}
            >
              <Menu size={19} />
            </button>
            <div className="divider" />
            <span className="crumb">Workspace</span>
            <ChevronRight size={14} className="crumb" />
            <b>{title}</b>
          </div>
          <div className="row head-actions">
            <span className="health">
              <i
                className={
                  "signal " +
                  (status !== "All systems operational" ? "bad" : "")
                }
              />
              {status}
            </span>
            <button className="mode" onClick={() => nav("settings")}>
              <FlaskConical size={14} />
              Simulation mode
            </button>
            <div className="divider" />
            <button
              className="icon-btn relative"
              aria-label="Notifications"
              onClick={() => {
                mark(notifications[0]?.id || 0);
                show("notifications");
              }}
            >
              <Bell size={18} />
              {notice && <i />}
            </button>
            <button
              className="avatar"
              aria-label="Local account"
              onClick={() => nav("settings")}
            >
              {account.name.slice(0, 2).toUpperCase()}
            </button>
          </div>
        </header>
        <main>
          <div className="page-head">
            <div className="row">
              <h1>{caption}</h1>
              {online &&
                ["overview", "infrastructure", "logs", "agents"].includes(
                  page,
                ) && (
                  <span className="live">
                    <i className="signal" />
                    Live
                  </span>
                )}
            </div>
            <div className="row">
              {["overview", "analytics"].includes(page) && (
                <Range value={range} change={change} />
              )}
              {can &&
                !(page === "incidents" && active?.id === id) &&
                page !== "replay" &&
                page !== "settings" &&
                (active ? (
                  <Button
                    variant="destructive"
                    onClick={() => nav("incidents/" + active.id)}
                  >
                    <Siren size={16} />
                    {serial(active.id)}
                  </Button>
                ) : (
                  <Button
                    variant="destructive"
                    disabled={pending || !online}
                    onClick={() => show("trigger")}
                  >
                    <Zap size={16} fill="currentColor" />
                    {pending ? "Monitoring…" : "Break something"}
                  </Button>
                ))}
            </div>
          </div>
          {error && <p role="alert">{error}</p>}
          {active && page !== "incidents" && page !== "replay" && (
            <button
              className="banner"
              onClick={() => nav("incidents/" + active.id)}
            >
              <Badge value={active.severity} />
              {active.title}
              <span>{active.status}</span>
              <ArrowUpRight size={16} />
            </button>
          )}
          <motion.div
            key={route}
            initial={{ opacity: 0, y: 3 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18 }}
            className="content"
          >
            {page === "overview" && (
              <>
                <Metrics history={recent} />
                <div className="split dashboard">
                  <Topology services={data.services} />
                  <AgentList room={room} />
                </div>
                <div className="twocol lower">
                  <Chart history={recent} />
                  <ActivityFeed room={room} logs={logs} />
                </div>
                <ServiceTable services={data.services} />
              </>
            )}
            {page === "infrastructure" && (
              <>
                <Topology services={data.services} full />
                <ServiceTable services={data.services} />
              </>
            )}
            {page === "incidents" &&
              (id ? (
                <IncidentDetail
                  history={recent}
                  id={id}
                  room={room}
                  logs={logs}
                  write={can}
                />
              ) : (
                <IncidentList room={room} />
              ))}
            {page === "agents" && (
              <div className="twocol">
                <AgentList room={room} full />
                <Timeline
                  title="Agent activity"
                  events={room.events.filter((e) => e.actor in room.agents)}
                />
              </div>
            )}
            {page === "logs" && (
              <LogViewer
                room={room}
                logs={logs}
                service={arg === "incident" ? "" : arg}
                incident={third ? +third : undefined}
              />
            )}
            {page === "traces" && (
              <Traces
                traces={traces}
                id={arg === "incident" ? fourth : arg}
                incident={third ? +third : undefined}
              />
            )}
            {page === "analytics" && <Analytics history={recent} />}
            {page === "reports" &&
              (id ? <Report id={id} /> : <IncidentList room={room} reports />)}
            {page === "replay" && <Playback id={id} />}
            {page === "settings" && (
              <Settings initial={room.settings} account={account} />
            )}
          </motion.div>
        </main>
      </div>
      {modal === "trigger" && (
        <Trigger room={room} close={() => show("")} run={() => wait(true)} />
      )}
      {modal === "notifications" && (
        <Modal title="Notifications" close={() => show("")}>
          {!notifications.length && (
            <Empty>No recent incident notifications</Empty>
          )}
          {notifications.slice(0, 12).map((e) => (
            <button
              key={e.id}
              className="notice"
              onClick={() => {
                show("");
                nav("incidents/" + e.incident_id);
              }}
            >
              <small>
                {clock(e.timestamp)} · {e.actor}
              </small>
              {e.message}
            </button>
          ))}
        </Modal>
      )}
      {modal === "env" && (
        <Modal title="Environment" close={() => show("")}>
          <div className="row">
            <ShoppingBag size={16} />
            <b>Storefront / Production</b>
            <Badge value="Live" />
          </div>
          <p>
            This local workspace contains one simulated e-commerce environment.
            All nine services run inside the simulator.
          </p>
          <Jump to="settings">Simulation settings</Jump>
        </Modal>
      )}
    </div>
  );
}
