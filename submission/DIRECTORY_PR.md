# Directory listing: ready to send, not sent

Target: `docs/agentic_websites.md` in `cognizant-ai-labs/agentic-web`. Add these rows at the end of the table (URL, Name, Description, DevPost Team, Agent URL). Format and links checked on 26 December 2026; neither site was listed yet. Check the team name first: it must match the Devpost team.

```text
|https://fisherlab-bench.pages.dev/|FisherLab Bench| When runs in a two-level factorial experiment are lost or moved, shows which effects can still be estimated and what each repair buys: information kept, interval width and spare runs. The page does the maths and needs no key. Asks FisherLab Protocol Registry and Out of How Many? after a consent card. Callable by peers: its bridge shares read-only repair planning for the caller's own design.| AlnovVoldigod | [Link](https://fisherlab-bench.pages.dev/fisherlab_bench.network.json) |
|https://fisherlab-registry.pages.dev/|FisherLab Protocol Registry| Compares reported experiment runs with a sealed plan and lists the missing, moved, off-target and unmeasured ones. Checks consistency, not honesty. Callable by peers: its bridge audits a run sheet against an example plan or against the caller's own SHA-256 sealed plan.| AlnovVoldigod | [Link](https://fisherlab-registry.pages.dev/protocol_registry.network.json) |
```

Pull request title: `Add FisherLab Bench and FisherLab Protocol Registry to the directory`

Body: Adds two linked agentic websites for repairing and checking factorial experiments. Both pass the Stage 1 checker (`59efd7299d35`) on 26 December 2026 (Bench build `36ab591c`, Registry build `26c9cf5d`).
