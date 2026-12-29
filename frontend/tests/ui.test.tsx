import { test, expect, vi } from "vitest";
import { render, fireEvent, screen, cleanup } from "@testing-library/react";
import { Range, Badge } from "@/components/shared";
import { Trigger } from "@/components/investigation";
import { merge } from "@/lib/api";
import type { Overview } from "@/lib/types";
test("range changes use seconds", () => {
  const change = vi.fn();
  render(<Range value={60} change={change} />);
  fireEvent.change(screen.getByLabelText("Time range"), {
    target: { value: "300" },
  });
  expect(change).toHaveBeenCalledWith(300);
  cleanup();
});
test("hard failures enforce cascades and show supported targets", () => {
  const room = {
    scenarios: { pool: { name: "Pool", targets: ["db"] } },
    snapshot: {
      data: {
        services: { db: { name: "Postgres" }, gateway: { name: "Gateway" } },
      },
    },
  } as unknown as Overview;
  render(<Trigger room={room} close={() => {}} run={() => {}} />);
  fireEvent.change(screen.getByLabelText("Difficulty"), {
    target: { value: "Hard" },
  });
  expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(true);
  fireEvent.change(screen.getByLabelText("Incident type"), {
    target: { value: "pool" },
  });
  expect(screen.queryByText("Gateway")).toBeNull();
  cleanup();
});
test("duplicate stream packets do not duplicate timeline entries", () => {
  const row = { id: 1, timestamp: "", incident_id: 1, tick: 1 };
  expect(merge([row], [row, { ...row, id: 2 }])).toEqual([
    { ...row, id: 2 },
    row,
  ]);
});
