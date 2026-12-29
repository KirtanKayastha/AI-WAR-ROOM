import type { Entry } from "./types";
export const base =
  process.env.NEXT_PUBLIC_API_URL ||
  (typeof window === "undefined"
    ? "http://localhost:8000/api"
    : location.protocol + "//" + location.hostname + ":8000/api");
export const socketUrl = base
  .replace(/^http/, "ws")
  .replace(/\/api\/?$/, "/ws");
export async function api<T>(
  path: string,
  body?: unknown,
  method = body === undefined ? "GET" : "POST",
): Promise<T> {
  const res = await fetch(base + path, {
    credentials: "include",
    method,
    headers: body !== undefined ? { "Content-Type": "application/json" } : {},
    body: JSON.stringify(body),
  });
  if (!res.ok)
    throw Error(
      (await res.json().catch(() => ({}))).detail ||
        "Connection failed. Try again.",
    );
  return res.json();
}
export function merge<T extends Entry>(a: T[], b: T[], count = 500) {
  return Array.from(new Map([...a, ...b].map((x) => [x.id, x])).values())
    .sort((a, b) => b.id - a.id)
    .slice(0, count);
}
export const clock = (timestamp: string) =>
  new Date(timestamp).toLocaleTimeString("en-GB", { hour12: false });
export const serial = (id: number) => "INC-" + String(id).padStart(4, "0");
export const nav = (url: string) => {
  location.hash = url;
};
