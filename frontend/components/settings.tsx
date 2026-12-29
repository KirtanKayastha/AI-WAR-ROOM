import { useState } from "react";
import type { Preferences, Account } from "@/lib/types";
import { api } from "@/lib/api";
import { Panel, Data } from "./shared";
import { Button } from "./ui/button";
export function Settings({
  initial,
  account,
}: {
  initial: Preferences;
  account: Account;
}) {
  const [values, set] = useState(initial),
    [message, notify] = useState("");
  const can = account.role === "Owner";
  async function save() {
    try {
      await api("/settings", values, "PUT");
      notify("Settings saved");
    } catch (e) {
      notify((e as Error).message);
    }
  }
  return (
    <div className="twocol">
      <Panel title="Simulation">
        <form
          className="pad"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={!can} className="stack">
            <label>
              Simulation speed
              <select
                value={values.speed}
                onChange={(e) => set({ ...values, speed: +e.target.value })}
              >
                {[0.25, 0.5, 1, 2, 4].map((v) => (
                  <option key={v} value={v}>
                    {v}×
                  </option>
                ))}
              </select>
            </label>
            <label>
              Random seed
              <input
                type="number"
                min={0}
                max={2147483647}
                required
                value={values.seed}
                onChange={(e) => set({ ...values, seed: +e.target.value })}
              />
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={values.auto_investigate}
                onChange={(e) =>
                  set({ ...values, auto_investigate: e.target.checked })
                }
              />
              Automatically start investigations
            </label>
            <label className="check">
              <input
                type="checkbox"
                checked={values.notifications}
                onChange={(e) =>
                  set({ ...values, notifications: e.target.checked })
                }
              />
              Show incident notifications
            </label>
            <h2>AI provider preferences</h2>
            <p>
              Simulation mode is active. Provider calls and credential storage
              are disabled in this build.
            </p>
            <label>
              Provider
              <select
                value={values.provider}
                onChange={(e) => set({ ...values, provider: e.target.value })}
              >
                {[
                  "Disabled",
                  "Gemini",
                  "Groq",
                  "OpenRouter",
                  "OpenAI compatible",
                ].map((v) => (
                  <option key={v}>{v}</option>
                ))}
              </select>
            </label>
            <label>
              Model
              <input
                maxLength={100}
                value={values.model}
                placeholder="Optional model preference"
                onChange={(e) => set({ ...values, model: e.target.value })}
              />
            </label>
            {can && <Button variant="default">Save settings</Button>}
          </fieldset>
          <p role="status">{message}</p>
        </form>
      </Panel>
      <div className="stack">
        <Panel title="Local session">
          <Data
            values={{
              Account: account.name,
              Role: account.role,
              Environment: "Storefront",
              Mode: "Simulation",
            }}
          />
          <div className="pad">
            {account.name === "demo" ? (
              <p>
                Single-user demo. Set OWNER_PASSWORD on the API to enable named
                accounts.
              </p>
            ) : (
              <Button
                onClick={async () => {
                  await api("/session", undefined, "DELETE");
                  location.reload();
                }}
              >
                Sign out
              </Button>
            )}
          </div>
        </Panel>
        {can && account.name !== "demo" && (
          <Panel title="Add account">
            <form
              className="pad"
              onSubmit={async (e) => {
                e.preventDefault();
                const form = e.currentTarget;
                try {
                  await api("/users", Object.fromEntries(new FormData(form)));
                  form.reset();
                  notify("Account created");
                } catch (e) {
                  notify((e as Error).message);
                }
              }}
            >
              <label>
                Username
                <input name="name" required />
              </label>
              <label>
                Password
                <input
                  type="password"
                  name="password"
                  minLength={10}
                  required
                />
              </label>
              <label>
                Role
                <select name="role">
                  <option>Viewer</option>
                  <option>Operator</option>
                </select>
              </label>
              <Button>Create account</Button>
            </form>
          </Panel>
        )}
      </div>
    </div>
  );
}
