import { useEffect, useRef, useState } from "react";
import type { Account, Overview, Log, Trace, Stats, Packet } from "./types";
import { api, merge, socketUrl } from "./api";

export function useRoom() {
  const [account, setAccount] = useState<Account | null>(null),
    [room, setRoom] = useState<Overview>(),
    [online, setOnline] = useState(false);
  const [auth, setAuth] = useState(false),
    [error, setError] = useState(""),
    [logs, setLogs] = useState<Log[]>([]),
    [traces, setTraces] = useState<Trace[]>([]),
    [history, setHistory] = useState<Stats[]>([]);
  const [version, setVersion] = useState(0),
    last = useRef(0);
  useEffect(() => {
    let done = false;
    async function session() {
      try {
        const me = await api<Account>("/session").catch(() =>
          api<Account>("/session", {}),
        );
        if (!done) setAccount(me);
      } catch (e) {
        if (!done) {
          setAuth(true);
          setError((e as Error).message);
        }
      }
    }
    void session();
    return () => {
      done = true;
    };
  }, []);
  useEffect(() => {
    if (!account) return;
    let done = false,
      socket: WebSocket | undefined,
      timer: number;
    async function sync() {
      try {
        const [snapshot, stats, initialLogs, initialTraces] = await Promise.all(
          [
            api<Overview>("/dashboard/overview"),
            api<Stats[]>("/metrics?seconds=3600"),
            api<Log[]>("/logs"),
            api<Trace[]>("/traces"),
          ],
        );
        if (done) return;
        setRoom(snapshot);
        setHistory([
          ...stats.filter((point) => point.tick < snapshot.snapshot.tick).slice(-3599),
          {...snapshot.snapshot.data.summary,timestamp:snapshot.snapshot.timestamp},
        ]);
        setLogs(initialLogs);
        setTraces(initialTraces);
        last.current = snapshot.snapshot.tick;
        setError("");
      } catch (e) {
        if (!done) setError((e as Error).message);
      }
    }
    async function start() {
      await sync();
      if (done) return;
      const ws = (socket = new WebSocket(socketUrl));
      ws.onmessage = (e) => {
        if (done) return;
        const { snapshot, active, events, settings, logs, traces } = JSON.parse(
          e.data,
        ) as Packet;
        setOnline(true);
        if (snapshot.tick > last.current + 1) {
          last.current = snapshot.tick;
          void sync();
          return;
        }
        if (snapshot.tick <= last.current) return;
        last.current = snapshot.tick;
        setRoom((prev) =>
          prev
            ? {
                ...prev,
                snapshot,
                active,
                settings,
                events: merge(prev.events, events, 300),
              }
            : prev,
        );
        setHistory((prev) => [
          ...prev.slice(-3599),
          { ...snapshot.data.summary, timestamp: snapshot.timestamp },
        ]);
        setLogs((prev) => merge(prev, logs));
        setTraces((prev) => merge(prev, traces));
      };
      ws.onclose = (e) => {
        if (done) return;
        setOnline(false);
        if (e.code === 1008) {
          setAccount(null);
          setAuth(true);
          setError("Sign in to reconnect.");
          return;
        }
        timer = window.setTimeout(start, 2000);
      };
    }
    void start();
    return () => {
      done = true;
      clearTimeout(timer);
      socket?.close();
    };
  }, [account, version]);
  return {
    room,
    account,
    setAccount,
    auth,
    error,
    online,
    logs,
    traces,
    history,
    retry: () => setVersion((x) => x + 1),
  };
}
