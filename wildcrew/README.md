# WildCrew — Intelligence Unleashed

**Canonical product: native agent desktop, derived from OpenClaw.** See [desktop build track](desktop/README.md). The browser document review workspace is an optional utility, not the WildCrew desktop application. Native DMG publication requires successful packaging and verification.


Start the standalone local document-review workspace: `bash wildcrew/start-studio.sh`, then open http://127.0.0.1:18808. See [Studio guide](STUDIO.md). Uses your installed Ollama model, no Gateway required for this bounded workflow.

Development candidate: OpenClaw source import pending. MIT context extension, local Gateway client, and hardware probe are source code; no release binary or live multi-agent acceptance is claimed.

## Upstream
Full clone, run bash wildcrew/import-upstream.sh, merge resulting branch without squash/rebase. The import may be large. For subsequent reviewed releases use bash wildcrew/sync-upstream.sh vYYYY.MM.DD. Preserve root LICENSE and never push private workspaces.

## macOS / Linux
After import use upstream Node >=24.16 <25 or >=26.1 and pnpm 12.15.0, pnpm install --frozen-lockfile, pnpm build. Use dedicated --profile wildcrew. The pinned native profile defaults to loopback port 30728 (derived from the upstream profile hash). Existing explicitly configured port 18799 remains supported: set WILDCREW_PORT=18799 for the standalone client, and set gateway_port to the actual configured port in the existing AI Council route. Do not change or stop an existing OpenClaw service. Follow upstream onboarding, configure only a local Ollama model with native base URL (no /v1), no cloud fallbacks, explicit research and review agents with separate workspaces and least-privilege tools. Enable authenticated loopback chatCompletions. Install context plugin from wildcrew/extensions/wildcrew-context and select plugins.slots.contextEngine=wildcrew-context. Never copy production credentials.

Run node --test wildcrew/crew.test.mjs wildcrew/extensions/wildcrew-context/bounded.test.mjs. Run node wildcrew/benchmark.mjs EXACT_INSTALLED_MODEL 1, then 2, 4, 8 if preceding stages pass. Set WILDCREW_GATEWAY_TOKEN privately, WILDCREW_MODEL=ollama/EXACT_INSTALLED_MODEL, and run node wildcrew/crew.mjs wildcrew/example-mission.json ./local-mission-state.

The client collects advisory results, not independent verification. It resumes undispatched work and never automatically replays uncertain gateway effects. If run.lock remains after interruption, verify the original process stopped and reconcile the gateway session before removing lock. No autonomous Head Agent or native desktop package yet. CI fixtures do not count as model runs.
