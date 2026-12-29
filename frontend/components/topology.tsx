import { useState, useMemo, useEffect } from "react";
import {
  ReactFlow,
  Background,
  Handle,
  Position,
  Controls,
  BaseEdge,
  getBezierPath,
  type NodeProps,
  type EdgeProps,
  type Node,
} from "@xyflow/react";
import {
  Network,
  Layers3,
  Boxes,
  CreditCard,
  Database,
  KeyRound,
  Globe,
  BellRing,
  Box,
  Workflow,
  Server,
  Maximize2,
  Activity,
} from "lucide-react";
import type { Service } from "@/lib/types";
import { nav } from "@/lib/api";
import { Panel, Badge, Modal, Data } from "./shared";
import type { CSSProperties } from "react";
const layout: Record<string, [number, number, typeof Boxes, string, string]> = {
  gateway: [0, 129, Globe, "#7daaff", "API Gateway"],
  auth: [222, 0, KeyRound, "#bd94ff", "Auth Service"],
  orders: [222, 199, Box, "#7499ff", "Order Service"],
  payment: [444, 87, CreditCard, "#4ad2a0", "Payment"],
  inventory: [444, 200, Boxes, "#f7b76b", "Inventory"],
  queue: [444, 313, Workflow, "#c18cf7", "Message Queue"],
  notifications: [666, 313, BellRing, "#f4a672", "Notifications"],
  postgres: [666, 144, Database, "#7badff", "PostgreSQL"],
  redis: [666, 0, Layers3, "#fb8386", "Redis Cache"],
};
const mobilePositions: Record<string, [number, number]> = {
  gateway: [1, 0],
  auth: [0, 1],
  redis: [0, 2],
  orders: [1.65, 1],
  payment: [1.12, 2],
  inventory: [2.24, 2],
  queue: [0.43, 3],
  postgres: [1.94, 3],
  notifications: [0.43, 4],
};
type ServiceNode = Node<
  { service: Service; full: boolean; narrow: boolean },
  "service"
>;
function BoxNode({
  data: { service: s, full, narrow },
}: NodeProps<ServiceNode>) {
  const [, , Icon, color, title] = layout[s.id];
  const normal = s.status === "HEALTHY",
    recover = s.status === "RECOVERING",
    warning = ["DEGRADED", "WARNING"].includes(s.status);
  return (
    <div
      className={
        "flow-node " +
        (normal ? "" : recover ? "recovering" : warning ? "warning" : "fault")
      }
      style={{ "--node-delay": `${(s.id.length % 5) * 0.18}s` } as CSSProperties}
      title={s.name + " · " + s.status}
    >
      <Handle type="target" position={narrow ? Position.Top : Position.Left} />
      <div className="row">
        <span className="node-icon" style={{ color, background: color + "16" }}>
          <Icon size={18} />
        </span>
        <b>
          {narrow
            ? title
                .replace(" Service", "")
                .replace("Message ", "")
                .replace("API ", "")
            : title}
        </b>
        <i className="signal" />
      </div>
      <div className="node-stats">
        {s.rps} req/s <span>·</span> {s.latency} ms
      </div>
      {!normal && <small>{s.status}</small>}
      {full && (
        <div className="node-details">
          CPU {s.cpu}% · RAM {s.memory}%<br />
          {s.errors}% errors
        </div>
      )}
      <Handle
        type="source"
        position={narrow ? Position.Bottom : Position.Right}
      />
    </div>
  );
}
function Wire(p: EdgeProps) {
  const [d] = getBezierPath({ ...p, curvature: 0.4 });
  const bad = p.data?.bad;
  return (
    <>
      <BaseEdge
        path={d}
        style={{ stroke: bad ? "#ed6977" : "#455d8a", strokeWidth: 1.75 }}
      />
      <circle r={bad ? 3.5 : 2.6} fill={bad ? "#ff8590" : "#8cb8ff"}>
        <animateMotion
          dur={bad ? "1s" : "3s"}
          repeatCount="indefinite"
          path={d}
          begin={"-" + (p.id.length % 5) + "s"}
        />
      </circle>
    </>
  );
}
const nodeTypes = { service: BoxNode },
  edgeTypes = { wire: Wire };
export function Topology({
  services,
  full = false,
}: {
  services: Record<string, Service>;
  full?: boolean;
}) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    const q = window.matchMedia("(max-width: 680px)");
    const update = () => setNarrow(q.matches);
    update();
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  const [selected, select] = useState<string>();
  const nodes = useMemo(
    () =>
      Object.values(services).map((service) => ({
        id: service.id,
        position: narrow
          ? {
              x: mobilePositions[service.id][0] * 159,
              y: mobilePositions[service.id][1] * (full ? 158 : 103),
            }
          : {
              x: layout[service.id][0],
              y: layout[service.id][1] * (full ? 1.45 : 1),
            },
        type: "service" as const,
        data: { service, full, narrow },
      })),
    [services, full, narrow],
  );
  const edges = useMemo(
    () =>
      Object.values(services).flatMap((s) =>
        s.deps.map((t) => ({
          source: s.id === "notifications" ? t : s.id,
          target: s.id === "notifications" ? s.id : t,
          id: s.id + t,
          type: "wire",
          data: {
            bad: s.status !== "HEALTHY" || services[t].status !== "HEALTHY",
          },
        })),
      ),
    [services],
  );
  const s = selected && services[selected];
  return (
    <Panel
      title="Service topology"
      icon={<Network />}
      className={"topo " + (full ? "large" : "")}
      action={
        <div className="row">
          <span className="count">{nodes.length} services</span>
          {!full && (
            <button
              className="icon-btn"
              aria-label="Expand topology"
              onClick={() => nav("infrastructure")}
            >
              <Maximize2 size={15} />
            </button>
          )}
        </div>
      }
    >
      <div className="map">
        <ReactFlow
          key={String(narrow)}
          nodes={nodes}
          edges={edges}
          fitView
          fitViewOptions={{ padding: narrow ? 0.035 : 0.085, maxZoom: 1.45 }}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          nodesDraggable={false}
          nodesConnectable={false}
          elementsSelectable={false}
          zoomOnScroll={full}
          panOnDrag={full}
          zoomOnDoubleClick={full}
          minZoom={0.22}
          maxZoom={2}
          onNodeClick={(_, n) => select(n.id)}
          proOptions={{ hideAttribution: true }}
          colorMode="dark"
        >
          <Background color="#293345" gap={18} size={1.15} />
          {full && <Controls showInteractive={false} />}
        </ReactFlow>
      </div>
      <div className="legend">
        <span>
          <i />
          Healthy
        </span>
        <span>
          <i />
          Degraded
        </span>
        <span>
          <i />
          Critical
        </span>
        <span>
          <i />
          Recovering
        </span>
      </div>
      {s && (
        <Modal title={s.name} close={() => select(undefined)}>
          <div className="row">
            <Badge value={s.status} />
            <span className="muted">
              {s.deps.length
                ? s.deps.map((d) => services[d].name).join(" · ")
                : "No outbound dependencies"}
            </span>
          </div>
          <Data
            values={{
              "Requests / s": s.rps,
              "Latency (ms)": s.latency,
              "Error rate": s.errors + "%",
              CPU: s.cpu + "%",
              Memory: s.memory + "%",
              ...s.metrics,
            }}
          />
          <button
            className="btn primary"
            onClick={() => {
              select(undefined);
              nav("logs/" + s.id);
            }}
          >
            View live logs
          </button>
        </Modal>
      )}
    </Panel>
  );
}
export function ServiceTable({
  services,
}: {
  services: Record<string, Service>;
}) {
  return (
    <Panel title="Service metrics" icon={<Server />}>
      <div className="scroll">
        <table>
          <thead>
            <tr>
              {[
                "Service",
                "State",
                "Req/s",
                "Avg latency",
                "Errors",
                "CPU",
                "Memory",
              ].map((x) => (
                <th key={x}>{x}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {Object.values(services).map((s) => (
              <tr key={s.id}>
                <td>{s.name}</td>
                <td>
                  <Badge value={s.status} />
                </td>
                <td>{s.rps}</td>
                <td>{s.latency} ms</td>
                <td>{s.errors}%</td>
                <td>{s.cpu}%</td>
                <td>{s.memory}%</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
