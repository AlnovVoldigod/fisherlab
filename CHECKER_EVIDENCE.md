# FisherLab Stage 1: evidence by release

This is an operator summary, not checker output. It does not announce a PASS for any unlisted build.

## Current release 19d976e: 2026-12-26 12:45 UTC / 26 December 19:45 WIB

The official checker (unmodified `59efd7299d35`, Chrome 159, Ubuntu WSL2) tested the production HTTPS URLs. Both returned **P1, P2, P3, P4, P5 and P6 PASS (exit 0)**.

| Target | Build tested | From commit | Cloudflare ID |
|---|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [36ab591c](https://36ab591c.fisherlab-bench.pages.dev/) | `a6f95a7` | `36ab591c-3c0f-44d1-91fa-32f3f5f8f7e6` |
| [Registry](https://fisherlab-registry.pages.dev/) | [26c9cf5d](https://26c9cf5d.fisherlab-registry.pages.dev/) | `a6f95a7` | `26c9cf5d-9e22-46ca-b106-f168b04f6bd0` |
| Publisher router (Worker) | version cea7e217 | `19d976e` | `cea7e217-3001-48b2-ae99-53fdf739ae51` |

- **P2 was answered by a real model on both sites:** HTTP 200 on visit 1, from `@cf/meta/llama-3.3-70b-instruct-fp8-fast`.
- **What changed since `0903a30`:** both sites were redesigned around the run sheet, which now fits a phone; the audit text counts only runs carried out as planned; the router compares figures in a reply with the results, keeps the tools' answer if the model fails, and removes repair figures that a later step has made out of date.
- **Partner checks:** Bench to `trial_desk`, Bench to Registry and Registry to Bench returned OK (exit 0). The last two carry the `.html` redirect WARNING.
- **Live security checks** (our own script, from WSL): 16 PASS, 0 FAIL.
- P3-P6 are scripted checks, not a human pilot.
- **Scope:** these results cover the three builds above. This record, a note about using your own key and a new preview image were added afterwards, in a Bench update with a different deployment ID.

### Sample prompts with the free model: 26 December 2026

Run by the author on the live sites. These are not checker results, and the samples are very small.

| Sample prompt | Worker `c19a10b2` (about 12:20 UTC) | Worker `cea7e217` (about 12:45 UTC) |
|---|---|---|
| I lost R03 and moved R07 | **Wrong, 2 of 2.** The repair was right, but the interval width was given as 1.04x instead of 1.15x. | Correct, 2 of 2 (1.15x) |
| Ask the Registry to audit it | Correct, 1 of 1 | Not repeated |
| Find the contaminated run | Correct, 1 of 1 (R11). It also called B the largest effect; without R11 the largest is A. | Not repeated |
| Was my best result just luck? | Correct, 1 of 1 (chance 0.3416, expected best 37.87) | Not repeated |

The wrong width was the true value after the first of the two changes. The model quoted that older result, and the router accepted it because the number was in the conversation. Worker `cea7e217` removes such outdated figures first.

### A visitor's own key: 26 December 2026, about 13:00 UTC

One Google AI Studio key on live Bench `36ab591c`, with the R03 and R07 prompt.

| Model | What happened |
|---|---|
| `models/gemini-3.8-flash` (the runtime's default for a Google key) | No answer: HTTP 503 "high demand" four times, and one try hit the 90-second limit |
| `models/gemini-3.5-flash` | Three calls succeeded, then the 90-second limit was reached |
| `models/gemini-3.5-flash-lite` | Correct, 2 of 2. Both chose +1 run with 94.4% of the information; the first gave the interval width as 1.15x, the second did not mention it. |

- **Where the key went:** only to `generativelanguage.googleapis.com`, in the `Authorization` header. It was in no URL and no request body. The page sent nothing to our router or to the Registry in these runs.
- **Private text:** a marker factor name and a marker private note appeared in none of the recorded requests.
- **The router's figure checks do not apply here**, because these calls do not pass through it. The outdated 1.04x figure did reach the model, so another model may still quote it. Compare the reply with the page.
- **Delete setup leaves a copy:** the runtime removes the saved setup, but the key stays in that tab's session storage, and in use, until the tab is closed.
- Not tested: other providers, Mozilla Otari, and a Registry call while a visitor's key is in use.

## Releases between 0903a30 and 19d976e

The same checker revision also returned P1-P6 PASS (exit 0) on both sites for these builds:

| Checked (UTC) | Bench | Registry | Worker | P2 answered by |
|---|---|---|---|---|
| 23 December, 07:43 and 07:47 | `1f476101` | `ff849602` | `d9eef4f9` | a real model |
| 23 December, 08:08 | `2da45853` | `ff849602` | `9648dc79` | the quota message |
| 23 December, 08:23 | `bcf51553` | `ff849602` | `c19a10b2` | the quota message |
| 26 December, 11:52 | `36ab591c` | `26c9cf5d` | `c19a10b2` | a real model |

On 23 December at 07:43 the Registry run was stopped at our script's 180-second limit without a verdict. The run at 07:47 passed. The cause was not found.

## Release 0903a30: 2026-12-22 14:43 UTC / 22 December 21:43 WIB

The official checker (unmodified `59efd7299d35`, Chrome 159, Ubuntu WSL2) tested the production HTTPS URLs. Both returned **P1, P2, P3, P4, P5 and P6 PASS (exit 0)**.

| Target | Build tested | Cloudflare ID |
|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [bf73fcb8](https://bf73fcb8.fisherlab-bench.pages.dev/) | `bf73fcb8-f89f-49ad-aaa7-dce6a333aeac` |
| [Registry](https://fisherlab-registry.pages.dev/) | [ff849602](https://ff849602.fisherlab-registry.pages.dev/) | `ff849602-d46a-4a0a-a1af-e9d55c777bfd` |
| Publisher router (Worker) | version 94fae613 (unchanged) | `94fae613-0fbc-4045-a71c-5448aabd0620` |

- **P2 passed on a quota message, not on a model answer.** The router answered HTTP 200 with "Today's free demo allowance is used up". Assistant replies from a real model have not been checked on this release.
- **What changed since `091fb9c`:** the reference runtime was updated, unmodified, to upstream revision `a54a1e4`; the analysis panel states when too few runs make its tests unreliable; the page shows what the assistant changed.
- **Partner checks:** Bench to `trial_desk`, Bench to Registry and Registry to Bench returned OK (exit 0). The last two carry the `.html` redirect WARNING.
- **Live security checks:** 16 PASS, 0 FAIL. Otari BYOK was not tested.
- This record was added afterwards in a documentation-only Bench update with a different deployment ID.

### Sample prompts with a real model: 23 December 2026, about 07:25 to 07:45 UTC

Run by the author on the live `0903a30` sites, after the free allocation had reset. These are not checker results, and the samples are very small.

| Sample prompt | What happened |
|---|---|
| I lost R03 and moved R07 | 1 try. Both events were recorded and the page's own result was shown, but the model failed before writing its reply ("momentarily busy"). |
| Ask the Registry to audit it | No complete run. The author's connection was reset, either to the router or, once, to the Registry after the router had answered. |
| Find the contaminated run | 2 tries. One named run R11 correctly; one answered without naming a run. |
| Was my best result just luck? | 2 tries. One returned 34.16%; in one the partner tool failed to fetch. |

## Release 091fb9c: 2026-12-22 14:23 UTC / 22 December 21:23 WIB

The official checker (unmodified `59efd7299d35`, Chrome 159, Ubuntu WSL2) tested the production HTTPS URLs. Both returned **P1, P2, P3, P4, P5 and P6 PASS (exit 0)**.

| Target | Build tested | Cloudflare ID |
|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [e5d79c04](https://e5d79c04.fisherlab-bench.pages.dev/) | `e5d79c04-5e2d-4fe4-8980-ae5a396bfc42` |
| [Registry](https://fisherlab-registry.pages.dev/) | [8cdd2ab2](https://8cdd2ab2.fisherlab-registry.pages.dev/) | `8cdd2ab2-2189-4cfd-95fc-182fd81200d3` |
| Publisher router (Worker) | version 94fae613 | `94fae613-0fbc-4045-a71c-5448aabd0620` |

- **P2 passed on a quota message, not on a model answer.** The router answered HTTP 200 with "Today's free demo allowance is used up". Assistant replies from a real model have not been checked on this release.
- **Partner checks:** Bench to `trial_desk`, Bench to Registry and Registry to Bench returned OK (exit 0). The last two carry the `.html` redirect WARNING.
- Otari BYOK was not tested.

## Earlier release afd5289: 2026-12-22 12:44 UTC / 22 December 19:44 WIB

The official checker tested the production HTTPS URLs below. Both returned **P1, P2, P3, P4, P5 and P6 PASS (exit 0)**, with no FAIL, no WARN and no rejected tool names.

| Target | Immutable build tested | From commit | Cloudflare ID |
|---|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [b43b9edf](https://b43b9edf.fisherlab-bench.pages.dev/) | `19037c0` | `b43b9edf-d6db-4a3c-bad6-5376b717ea71` |
| [Registry](https://fisherlab-registry.pages.dev/) | [d73a4c38](https://d73a4c38.fisherlab-registry.pages.dev/) | `e898cdc` | `d73a4c38-6dc9-42f3-9fec-5740f54a2f1e` |
| Publisher router (Worker) | version 41cc16c9 | `afd5289` | `41cc16c9-7ac6-4572-84fb-47aa1e34b42f` |

**Scope:** these results cover the three builds above. Since the `e898cdc` record below, only the router, its tests and the evidence files changed; the app code on both sites is the same. This evidence-only update was added afterwards. The checker was not re-run on the documentation-only Bench update that carries it, whose deployment ID differs from `b43b9edf`.

Checker: [unmodified revision 59efd7299d35](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md), run in Chrome 159 on Ubuntu WSL2. P3–P6 were scripted checks, not a human pilot. The Registry declares no partner, so its P5 result reads "No partner." Otari BYOK was not tested.

**P2 in full:** the router answered HTTP 200 on visit 1 on both sites, with replies from `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. No retry was needed.

**Partner checks** (official `check_partner.mjs`, same revision, live HTTPS):

| Direction | Result |
|---|---|
| Bench -> `trial_desk` (`outofhowmany.pages.dev`) | OK, exit 0 |
| Bench -> Registry | OK, exit 0, 1 WARNING |
| Registry -> Bench | OK, exit 0, 1 WARNING |

Both warnings are the Cloudflare Pages redirect from `/bridge/action-bridge.html` to `/bridge/action-bridge`, which the runtime follows.

**Live `trial_desk` chat** (2026-12-22 12:39 UTC, one real turn on live Bench with Worker `41cc16c9`; FisherLab's own test, not part of Stage 1). The prompt was the Bench sample question: how often does luck alone produce 39/50 when picking the best of 12 tries with average 32.5?

- **Answer:** chance `0.3416` (34.2%) and expected best score `37.87`. An independent binomial calculation gives the same values.
- **Calls:** 6 chat calls in 30 s, all HTTP 200. The partner's `website_best_score` succeeded the first time.
- **Consent:** 1 prompt. No request reached the partner site before it was allowed.
- **Privacy:** marker text was first placed in the private hypothesis and one private factor name. None of the private values appeared in 55 captured payloads, and the `slyData` field sent to the partner was empty.
- **Browser:** 0 console errors, 0 CSP or Trusted Types violations.
- **Before `afd5289`:** the same question took 18 calls and 62 s, all HTTP 200, and ended without an answer. The model had written its numbers as text, and the browser runtime refused them. The router now converts numeric text to a number only where the tool's own schema asks for one.
- **Limits:** this is a single turn. `website_explain_gate` was not called in it; its fix is confirmed only by an offline replay of the earlier turn. The partner's agent instructions also mention `website_check_trials`, which its bridge does not offer; that mismatch is on the partner site and was left alone.

**Live security check:** `scripts/verify_live_security.mjs` against production with Worker `41cc16c9` gave 16 PASS, 0 FAIL, 0 WARN from WSL. This is FisherLab's own script, not part of Stage 1.

**Repro ZIP:** `fisherlab-repro-kit.zip` was rebuilt with this updated evidence document. Its code is unchanged from `e898cdc`. It does not include the router.

## Earlier release e898cdc: 2026-12-22 12:12 UTC / 22 December 19:12 WIB

The official checker tested the production HTTPS URLs below. Both returned **P1, P2, P3, P4, P5 and P6 PASS (exit 0)**, with no FAIL, no WARN and no rejected tool names.

| Target | Immutable build tested | Cloudflare ID |
|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [82cf340b](https://82cf340b.fisherlab-bench.pages.dev/) | `82cf340b-ffc2-4051-8cec-b348328bc847` |
| [Registry](https://fisherlab-registry.pages.dev/) | [d73a4c38](https://d73a4c38.fisherlab-registry.pages.dev/) | `d73a4c38-6dc9-42f3-9fec-5740f54a2f1e` |
| Publisher router (Worker) | version d3f52074 | `d3f52074-c9ee-45b2-b5c9-d9969b4c9493` |

**Scope:** these results cover commit `e898cdc` (Bench `82cf340b`, Registry `d73a4c38`). This record was published afterwards in a documentation-only Bench update, `b43b9edf`. The checker had not been run on that update at the time; the afd5289 record above covers it.

Checker: [unmodified revision 59efd7299d35](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md), run in Chrome 159 on Ubuntu WSL2. P3–P6 were scripted checks, not a human pilot. The Registry declares no partner, so its P5 result reads "No partner." Otari BYOK was not tested.

**P2 in full:** the router answered HTTP 200 on both sites, with replies from `@cf/meta/llama-3.3-70b-instruct-fp8-fast`. The Registry passed on visit 1. On Bench, visit 1 sent no model request; the checker's own retry, visit 2, returned HTTP 200. The cause of the first miss was not found. In a follow-up with the router blocked, 12 of 12 fresh visits to the live Bench sent the request.

**Partner checks** (official `check_partner.mjs`, same revision, live HTTPS):

| Direction | Result |
|---|---|
| Bench -> `trial_desk` (`outofhowmany.pages.dev`) | OK, exit 0 |
| Bench -> Registry | OK, exit 0, 1 WARNING |
| Registry -> Bench | OK, exit 0, 1 WARNING |

Both warnings are the Cloudflare Pages redirect from `/bridge/action-bridge.html` to `/bridge/action-bridge`, which the runtime follows. The largest `trial_desk` tool schema measured was 1,190 of the router's 4,096-character cap. No real chat turn through `trial_desk` had been run at that point; see the afd5289 record above.

**Live security check:** `scripts/verify_live_security.mjs` against production gave 16 PASS, 0 FAIL, 0 WARN from WSL. This is FisherLab's own script, not part of Stage 1. Runs from the author's Windows network each had 1 to 4 failures, all dropped connections and none a wrong response.

**Repro ZIP:** `fisherlab-repro-kit.zip` was rebuilt at that point with the evidence document. Its code was unchanged from `e898cdc`.

## Verified app build 042b159: 2026-12-21 UTC / 22 December 2026 WIB

The official checker tested the production HTTPS URLs below. Both returned **P1, P2, P3, P4, P5 and P6 PASS (exit 0)**.

| Target | Immutable app tested | Cloudflare Pages deployment ID |
|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [d617580f](https://d617580f.fisherlab-bench.pages.dev/) | `d617580f-908c-4c01-b8f0-a6a3f432ea04` |
| [Registry](https://fisherlab-registry.pages.dev/) | [9d39d782](https://9d39d782.fisherlab-registry.pages.dev/) | `9d39d782-679f-49a4-9db7-625437edf073` |

Checker: [unmodified revision 59efd7299d35](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md), run in Chrome on Ubuntu WSL2. P2 made one real request per site to the existing publisher route; both returned HTTP 200. Otari BYOK was not tested. P3–P6 were scripted checks, not a human pilot.

These results cover build 042b159 only. The code has changed since then: security hardening in both sites and the publisher router, corrections to the statistics core, and interface updates. The vendored Open Agentic Web runtime files are unchanged. Newer versions were checked separately; see the sections above.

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
