# FisherLab Stage 1: evidence by release

This is an operator summary, not checker output. It does not announce a PASS for any unlisted build.

## Current release e898cdc: 2026-12-22 12:12 UTC / 22 December 19:12 WIB

The official checker tested the production HTTPS URLs below. Both returned **P1, P2, P3, P4, P5 and P6 PASS (exit 0)**, with no FAIL, no WARN and no rejected tool names.

| Target | Immutable build tested | Cloudflare ID |
|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [82cf340b](https://82cf340b.fisherlab-bench.pages.dev/) | `82cf340b-ffc2-4051-8cec-b348328bc847` |
| [Registry](https://fisherlab-registry.pages.dev/) | [d73a4c38](https://d73a4c38.fisherlab-registry.pages.dev/) | `d73a4c38-6dc9-42f3-9fec-5740f54a2f1e` |
| Publisher router (Worker) | version d3f52074 | `d3f52074-c9ee-45b2-b5c9-d9969b4c9493` |

**Scope:** these results cover commit `e898cdc` (Bench `82cf340b`, Registry `d73a4c38`). This evidence-only update was added afterwards. The checker was not re-run on the documentation-only Bench update, whose deployment ID differs from the Bench build tested above.

Checker: [unmodified revision 59efd7299d35](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md), run in Chrome 159 on Ubuntu WSL2. P3–P6 were scripted checks, not a human pilot. The Registry declares no partner, so its P5 result reads "No partner." Otari BYOK was not tested.

**P2 in full:** the router answered HTTP 200 on both sites, with replies from `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. The Registry passed on visit 1. On Bench, visit 1 sent no model request; the checker's own retry, visit 2, returned HTTP 200. The cause of the first miss was not found. In a follow-up with the router blocked, 12 of 12 fresh visits to the live Bench sent the request.

**Partner checks** (official `check_partner.mjs`, same revision, live HTTPS):

| Direction | Result |
|---|---|
| Bench -> `trial_desk` (`outofhowmany.pages.dev`) | OK, exit 0 |
| Bench -> Registry | OK, exit 0, 1 WARNING |
| Registry -> Bench | OK, exit 0, 1 WARNING |

Both warnings are the Cloudflare Pages redirect from `/bridge/action-bridge.html` to `/bridge/action-bridge`, which the runtime follows. The largest `trial_desk` tool schema measured was 1,190 of the router's 4,096-character cap. A real live chat turn through `trial_desk` has not yet been run manually.

**Live security check:** `scripts/verify_live_security.mjs` against production gave 16 PASS, 0 FAIL, 0 WARN from WSL. This is FisherLab's own script, not part of Stage 1. Runs from the author's Windows network each had 1 to 4 failures, all dropped connections and none a wrong response.

**Repro ZIP:** `fisherlab-repro-kit.zip` was rebuilt with this updated evidence document. Its code is unchanged from `e898cdc`.

## Verified app build 042b159: 2026-12-21 UTC / 22 December 2026 WIB

The official checker tested the production HTTPS URLs below. Both returned **P1, P2, P3, P4, P5 and P6 PASS (exit 0)**.

| Target | Immutable app tested | Cloudflare Pages deployment ID |
|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [d617580f](https://d617580f.fisherlab-bench.pages.dev/) | `d617580f-908c-4c01-b8f0-a6a3f432ea04` |
| [Registry](https://fisherlab-registry.pages.dev/) | [9d39d782](https://9d39d782.fisherlab-registry.pages.dev/) | `9d39d782-679f-49a4-9db7-625437edf073` |

Checker: [unmodified revision 59efd7299d35](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md), run in Chrome on Ubuntu WSL2. P2 made one real request per site to the existing publisher route; both returned HTTP 200. Otari BYOK was not tested. P3–P6 were scripted checks, not a human pilot.

These results cover build 042b159 only. The code has changed since then: security hardening in both sites and the publisher router, corrections to the statistics core, and interface updates. The vendored Open Agentic Web runtime files are unchanged. The newer version was checked separately; see the e898cdc section above.

## Public revision 4d6af64: 2026-12-21 22:16 UTC / 22 December 05:16 WIB

| Public target at test time | Immutable served build | Official Stage 1 |
|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [db945c93](https://db945c93.fisherlab-bench.pages.dev/) | P1-P6 PASS, exit 0 |
| [Registry](https://fisherlab-registry.pages.dev/) | [db5a6c88](https://db5a6c88.fisherlab-registry.pages.dev/) | P1-P6 PASS, exit 0 |

The tested production files matched these immutable deployments. The unmodified official checker 59efd7299d35 ran in Ubuntu WSL2 with Chrome. One existing publisher-route request per site returned HTTP 200 for P2. Otari BYOK was not exercised. P3-P6 were scripted official visits, not a human pilot. This is redacted evidence for this one revision, not the raw log or a certificate for later deployments.

## Public revision 2771829: 2026-12-21 UTC / 22 December WIB

| Target checked on its production hostname | Immutable served build | Official Stage 1 result |
|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [958c33a6](https://958c33a6.fisherlab-bench.pages.dev/) | P1-P6 PASS, exit 0 |
| [Registry](https://fisherlab-registry.pages.dev/) | [56f70559](https://56f70559.fisherlab-registry.pages.dev/) | P1-P6 PASS, exit 0 |

The public HTTPS files were matched to these builds. The [official checker](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md) was at revision 59efd7299d35. Live runs used Linux Chrome in Ubuntu WSL2. P2 used the publisher-funded route (HTTP 200); Otari BYOK was not exercised. P3-P6 are the official checker's scripted checks, not an independent human pilot or a claim about arbitrary agent prompts.

## Older revision 44a8da5: 21 December 2026 UTC

- Production HTTPS: **FAIL (exit 1 at P1)** on both origins; P2-P6 were **not checked**. Separate published-file checks passed; they did not supersede the failed page checks.
- Loopback with local-site mode: **PASS (exit 0)** on both sites, with **S2 WARN** for HTTP. These were not production HTTPS passes. Otari BYOK was skipped.
- The historical raw log is preserved without editing in the working repository. The public page carries a versioned summary, not raw checker logs. The current repro ZIP is described in the e898cdc section above.

Use the [official checker instructions](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md) to recheck the currently served URLs. The browser benchmark button and the Node tests cover application fixtures, not Stage 1.
