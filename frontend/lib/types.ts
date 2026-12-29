export type Service = {
  name: string;
  id: string;
  status: string;
  deps: string[];
  rps: number;
  errors: number;
  latency: number;
  cpu: number;
  memory: number;
  metrics: Record<string, string | number | boolean>;
};
export type Stats = {
  tick: number;
  rps: number;
  errors: number;
  latency: number;
  healthy: number;
  backlog: number;
  connections: number;
  p95: number;
  p99: number;
  success: number;
  failed: number;
  timestamp?: string;
};
export type Snapshot = {
  tick: number;
  timestamp: string;
  data: { services: Record<string, Service>; summary: Stats };
};
export type Entry = {
  id: number;
  incident_id: number | null;
  tick: number;
  timestamp: string;
};
export type Journal = Entry & {
  kind: string;
  actor: string;
  message: string;
  data: Record<string, unknown>;
};
export type Log = Entry & {
  service: string;
  severity: string;
  message: string;
  trace_id: string | null;
  data: Record<string, unknown>;
};
export type Trace = Entry & {
  trace_id: string;
  duration: number;
  failed: boolean;
  data: {
    path: string;
    status: number;
    spans: {
      id: number;
      service: string;
      duration: number;
      start: number;
      parent: number | null;
      failed: boolean;
    }[];
  };
};
export type Diagnosis = {
  summary: string;
  confidence: number;
  prevention: string;
  actions: { id: string; label: string }[];
  factors: string[];
  evidence: {
    log_id: number;
    message: string;
    metric: string;
    before: number;
    after: number;
  };
};
export type Incident = {
  id: number;
  title: string;
  status: string;
  created: string;
  severity: string;
  difficulty: string;
  affected: string[];
  resolved: string | null;
  diagnosis: Diagnosis | null;
};
export type Preferences = {
  speed: number;
  seed: number;
  notifications: boolean;
  auto_investigate: boolean;
  provider: string;
  model: string;
};
export type Overview = {
  snapshot: Snapshot;
  active: Incident | null;
  settings: Preferences;
  scenarios: Record<string, { name: string; targets: string[] }>;
  agents: Record<string, string>;
  events: Journal[];
};
export type Account = { name: string; role: string };
export type Replay = {
  start: number;
  end: number;
  tick: number;
  snapshot: Snapshot;
  history: Stats[];
  logs: Log[];
  events: Journal[];
};
export type Packet = Pick<
  Overview,
  "snapshot" | "active" | "settings" | "events"
> & { logs: Log[]; traces: Trace[] };
