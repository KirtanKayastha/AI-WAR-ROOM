import { useId } from "react";
import {
  Area,
  AreaChart,
  ResponsiveContainer,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  Activity,
  Timer,
  HeartPulse,
  TriangleAlert,
  ArrowLeftRight,
  ChartNoAxesCombined,
} from "lucide-react";
import type { Stats } from "@/lib/types";
import { Panel, useResource, Data } from "./shared";
import { clock } from "@/lib/api";

function Spark({ values, color }: { values: number[]; color: string }) {
  const id = useId().replaceAll(":", "");
  const min = Math.min(...values),
    delta = Math.max(...values) - min;
  const coords = values.map((v, i) => [
    (100 * i) / Math.max(1, values.length - 1),
    delta ? 32 - (27 * (v - min)) / delta : 22,
  ]);
  const d = coords
    .map(([x, y], i) => (i ? " L " + x + " " + y : "M " + x + " " + y))
    .join("");
  return (
    <svg
      className="spark"
      preserveAspectRatio="none"
      viewBox="0 0 100 40"
      aria-hidden
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity=".33" />
          <stop offset="100%" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={d + " L 100 40 L 0 40 Z"} fill={"url(#" + id + ")"} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="1.7"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  );
}
export function Metrics({ history }: { history: Stats[] }) {
  const now = history.at(-1)!;
  if (!now) return null;
  const metrics = [
    {
      title: "Service health",
      icon: HeartPulse,
      key: "healthy",
      value: now.healthy,
      unit: "/ 9",
      color: "#43d9a1",
      hint:
        now.healthy === 9 ? "All operational" : 9 - now.healthy + " affected",
    },
    {
      title: "Throughput",
      icon: ArrowLeftRight,
      key: "rps",
      value: now.rps,
      unit: "req/s",
      color: "#76a2ff",
      hint:
        history.reduce((s, x) => s + x.rps, 0).toLocaleString() + " requests",
    },
    {
      title: "Avg. latency",
      icon: Timer,
      key: "latency",
      value: now.latency,
      unit: "ms",
      color: "#b295ff",
      hint: "P95  " + now.p95 + " ms",
    },
    {
      title: "Error rate",
      icon: TriangleAlert,
      key: "errors",
      value: now.errors.toFixed(2),
      unit: "%",
      color: now.errors ? "#ff707c" : "#f4b65d",
      hint:
        history.reduce((s, x) => s + x.failed, 0).toLocaleString() +
        " failed requests",
    },
  ] as const;
  return (
    <div className="metrics">
      {metrics.map(({ title, icon: Icon, key, value, unit, color, hint }) => (
        <section className="metric panel" key={key}>
          <h3>
            <Icon size={16} color={color} />
            {title}
          </h3>
          <div className="value">
            {value}
            <span>{unit}</span>
          </div>
          <div
            className={
              "hint " +
              (key === "healthy" ? (now.healthy === 9 ? "green" : "amber") : "")
            }
          >
            {hint}
          </div>
          <Spark values={history.slice(-32).map((h) => h[key])} color={color} />
        </section>
      ))}
    </div>
  );
}
export function Chart({
  history,
  metric = "rps",
}: {
  history: Stats[];
  metric?: "rps" | "latency" | "errors" | "backlog";
}) {
  const [title, color, unit] = {
    rps: ["Request throughput", "#699cff", "req/s"],
    latency: ["Response latency", "#ad93ff", "ms"],
    errors: ["Error rate", "#ff7982", "%"],
    backlog: ["Queue backlog", "#f6b753", "jobs"],
  }[metric];
  const id = useId().replaceAll(":", "");
  const data = history.filter(
    (_, i) =>
      i % Math.ceil(history.length / 180) === 0 || i === history.length - 1,
  );
  return (
    <Panel
      title={title}
      icon={<Activity />}
      action={<span className="count">{unit}</span>}
    >
      <div className="chart">
        <ResponsiveContainer width="100%" height="100%" minWidth={0}>
          <AreaChart
            data={data}
            margin={{ top: 12, right: 14, left: -18, bottom: 0 }}
          >
            <defs>
              <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
                <stop offset="0%" stopColor={color} stopOpacity=".34" />
                <stop offset="100%" stopColor={color} stopOpacity=".02" />
              </linearGradient>
            </defs>
            <CartesianGrid
              vertical={false}
              stroke="#252d3b"
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey={data.at(-1)?.timestamp ? "timestamp" : "tick"}
              minTickGap={30}
              tickFormatter={(v) =>
                typeof v === "string" ? clock(v) : String(v)
              }
              tick={{ fontSize: 10, fill: "#8996ab" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              tick={{ fontSize: 10, fill: "#8996ab" }}
              axisLine={false}
              tickLine={false}
              allowDecimals={false}
            />
            <Tooltip
              labelFormatter={(v) =>
                typeof v === "string" ? clock(v) : "Tick " + v
              }
              contentStyle={{
                background: "#151c29",
                border: "1px solid #30394b",
                borderRadius: 8,
                fontSize: 12,
              }}
            />
            <Area
              type="monotone"
              dataKey={metric}
              stroke={color}
              strokeWidth={2}
              fill={"url(#" + id + ")"}
              isAnimationActive={false}
            />
          </AreaChart>
        </ResponsiveContainer>
      </div>
    </Panel>
  );
}
export function Analytics({ history }: { history: Stats[] }) {
  const { value, error } = useResource<{
    resolved: number;
    counts: Record<string, number>;
    mttr: number;
  }>("/analytics");
  return (
    <>
      <Metrics history={history} />
      <div className="twocol">
        <Chart history={history} />
        <Chart history={history} metric="latency" />
        <Chart history={history} metric="errors" />
        <Chart history={history} metric="backlog" />
      </div>
      <Panel title="Incident history" icon={<ChartNoAxesCombined />}>
        {value ? (
          <Data
            values={{
              Resolved: value.resolved,
              "Mean time to resolution": value.mttr + " s",
              ...value.counts,
            }}
          />
        ) : (
          error || "Loading…"
        )}
      </Panel>
    </>
  );
}
