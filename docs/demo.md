# Demo walkthrough

This walkthrough uses the local simulation mode. It needs no external API keys.

For the complete operator reference, see the [AI War Room user guide](user-guide.md).

## Screenshot sequence

1. Start on the [system overview](screenshots/dashboard.png). Nine synthetic
   services are healthy and the topology shows their dependencies.
2. Open **Break something** in the [failure injection dialog](screenshots/failure-injection.png).
3. Let the deterministic agents collect evidence. The [investigation view](screenshots/investigation-evidence.png)
   shows specialist findings, tool-backed evidence, and the proposed root cause.
4. Choose a recovery action. The [approval gate](screenshots/recovery-approval.png)
   makes the operator decision explicit before changing simulation state.
5. After verification, open the [resolved report](screenshots/resolved-report.png)
   to inspect the timeline, prevention guidance, replay, and export controls.

## Reproduce an incident

Run the app using the commands in the root README, then use the following values
in **Break something**.

| Scenario | Target | Expected diagnosis | Recovery |
| --- | --- | --- | --- |
| `pool` | PostgreSQL | Connection pool exhaustion | Increase connection pool |
| `network` | Payment Service | Network latency | Restore link latency |
| `consumer` | Message Queue | Consumer failure | Restart consumer |
| `cache` | Redis Cache | Cache inconsistency | Invalidate stale entries |

The **Medium** difficulty setting gives a short investigation sequence. **Hard**
adds a more subtle origin signal and a wider cascade. The optional mitigation
action intentionally demonstrates a failed verification path before the repair
action is approved.

## What the demo proves

- Synthetic telemetry can detect a known failure without a language model.
- Specialist agents can only call their allow-listed diagnostic tools.
- The commander correlates findings before proposing recovery.
- Recovery requires an explicit operator approval and is health-checked.
- Incident evidence is persisted and can be replayed or exported.
