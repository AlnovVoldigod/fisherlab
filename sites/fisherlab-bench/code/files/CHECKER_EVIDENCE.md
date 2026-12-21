# FisherLab Stage 1: evidence by release

This is an operator summary, not checker output. It does not announce a PASS for any unlisted build.

## Public revision 2771829: 2026-12-21 UTC / 22 December WIB

| Target checked on its production hostname | Immutable served build | Official Stage 1 result |
|---|---|---|
| [Bench](https://fisherlab-bench.pages.dev/) | [958c33a6](https://958c33a6.fisherlab-bench.pages.dev/) | P1-P6 PASS, exit 0 |
| [Registry](https://fisherlab-registry.pages.dev/) | [56f70559](https://56f70559.fisherlab-registry.pages.dev/) | P1-P6 PASS, exit 0 |

The public HTTPS files were matched to these builds. The [official checker](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md) was at revision 59efd7299d35. Live runs used Linux Chrome in Ubuntu WSL2. P2 used the publisher-funded route (HTTP 200); Otari BYOK was not exercised. P3-P6 are the official checker's scripted checks, not an independent human pilot or a claim about arbitrary agent prompts.

## Older revision 44a8da5: 21 December 2026 UTC

- Production HTTPS: **FAIL (exit 1 at P1)** on both origins; P2-P6 were **not checked**. Separate published-file checks passed; they did not supersede the failed page checks.
- Loopback with local-site mode: **PASS (exit 0)** on both sites, with **S2 WARN** for HTTP. These were not production HTTPS passes. Otari BYOK was skipped.
- The historical raw log is preserved without editing in the working repository. This summary is what ships on the public evidence page and in its ZIP.

Use the [official checker instructions](https://github.com/cognizant-ai-labs/agentic-web/blob/59efd7299d35fc4b49153d3c8436178a2c523254/conformance/README.md) to recheck the currently served URLs. The browser benchmark button and the Node tests cover application fixtures, not Stage 1.
