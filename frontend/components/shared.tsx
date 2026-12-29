import {
  X,
  Clock3,
  ArrowUpRight,
  ShieldCheck,
  ServerCog,
  Network,
  Database,
  ScanFace,
  Activity,
  ChevronDown,
} from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import type { ReactNode } from "react";
import { useEffect, useState } from "react";
import { api, nav } from "@/lib/api";

export function useResource<T>(path: string, refresh?: unknown) {
  const [state, set] = useState<{ path: string; value?: T; error?: string }>({
    path,
  });
  useEffect(() => {
    if (!path) return;
    let live = true;
    api<T>(path)
      .then((value) => {
        if (live) set({ path, value });
      })
      .catch((e) => {
        if (live) set({ path, error: e.message });
      });
    return () => {
      live = false;
    };
  }, [path, refresh]);
  return state.path === path ? state : { path };
}
export const icons = [ScanFace, ServerCog, Database, Network, ShieldCheck];
export const hues = ["#9d90ff", "#6daaff", "#f8b86c", "#4ed5d8", "#53d5a5"];
export function AgentIcon({ index }: { index: number }) {
  const Icon = icons[index] || Activity,
    color = hues[index];
  return (
    <span
      className="agent-icon"
      style={{ color, background: color + "15", borderColor: color + "26" }}
    >
      <Icon size={19} />
    </span>
  );
}
export function Panel({
  title,
  action,
  children,
  className = "",
  icon,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
  icon?: ReactNode;
}) {
  return (
    <section className={"panel " + className}>
      <div className="panel-title">
        <h2>
          {icon}
          {title}
        </h2>
        {action}
      </div>
      {children}
    </section>
  );
}
export function Jump({ to, children }: { to: string; children: ReactNode }) {
  return (
    <button className="jump" onClick={() => nav(to)}>
      {children}
      <ArrowUpRight size={14} />
    </button>
  );
}
export function Badge({ value }: { value: string }) {
  const lower = value.toLowerCase();
  const tone = /crit|off|failed|sev-1|error|alert/.test(lower)
    ? "red"
    : /warning|degraded|await|sev-2|inconclusive/.test(lower)
      ? "amber"
      : /healthy|resolved|passed|success|verified|complete|live|info/.test(
            lower,
          )
        ? "green"
        : /idle|debug/.test(lower)
          ? "muted"
          : "blue";
  return (
    <span className={"badge " + tone}>
      <i />
      {value.toUpperCase() === value && !value.startsWith("SEV")
        ? value[0] + lower.slice(1)
        : value}
    </span>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root
      open
      onOpenChange={(v) => {
        if (!v) close();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="overlay" />
        <Dialog.Content className="modal" aria-describedby={undefined}>
          <div className="row between">
            <Dialog.Title>{title}</Dialog.Title>
            <Dialog.Close className="icon-btn" aria-label="Close">
              <X size={18} />
            </Dialog.Close>
          </div>
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Range({
  value,
  change,
}: {
  value: number;
  change: (n: number) => void;
}) {
  return (
    <label className="range">
      <Clock3 size={15} />
      <select
        aria-label="Time range"
        value={value}
        onChange={(e) => change(+e.target.value)}
      >
        {[60, 300, 900, 3600].map((n) => (
          <option key={n} value={n}>
            {n === 3600
              ? "Last hour"
              : n === 60
                ? "Last minute"
                : "Last " + n / 60 + " min"}
          </option>
        ))}
      </select>
      <ChevronDown size={14} />
    </label>
  );
}
export function Data({ values }: { values: Record<string, unknown> }) {
  return (
    <dl>
      {Object.entries(values).map(([k, v]) => (
        <div key={k}>
          <dt>{k.replaceAll("_", " ")}</dt>
          <dd>{String(v)}</dd>
        </div>
      ))}
    </dl>
  );
}
