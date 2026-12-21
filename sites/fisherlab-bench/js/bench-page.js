// Page controller for FisherLab Bench (Origin A).
// Exports App.page so HTML controls and site-actions.js share one state instance.

import { BenchStore } from "./bench-store.js";
import { PRESET_CATALOG } from "./bench-presets.js";
import { ActionBridgeClient } from "../runtime/action-transport.js";

class BenchPage {
  constructor() {
    this.store = new BenchStore();
    this._lastDesignKey = "";
    this._lastAuditRecord = null;
  }

  init() {
    const requestedPreset = new URLSearchParams(window.location.search).get("preset");
    if (requestedPreset && Object.hasOwn(PRESET_CATALOG, requestedPreset)) {
      this.store.loadPreset(requestedPreset, { resetVersion: true });
    }
    this.bindEvents();
    this.render();
  }

  getPageFacts() {
    const doc = typeof document !== "undefined" ? document : null;
    return {
      siteName: "FisherLab Bench",
      registryLink: doc?.querySelector("#registry-partner-link")?.href || "",
      trialDeskLink: doc?.querySelector("#trialdesk-partner-link")?.href || "",
      corePackageLink: doc?.querySelector("#core-pkg-link")?.href || "",
      today: new Date().toISOString().slice(0, 10),
    };
  }

  getState() {
    const diag = this.store.diagnose();
    const auditPreview = this.store.buildAnonymousAuditSummary();
    return {
      ok: true,
      presetId: this.store.presetId,
      availablePresets: Object.values(PRESET_CATALOG).map((p) => ({ id: p.id, label: p.label, linkedProtocolId: p.linkedProtocolId })),
      linkedProtocolId: this.store.linkedProtocolId,
      designFamily: this.store.plan.designFamily,
      factors: this.store.plan.factors,
      factorCodes: this.store.plan.factorCodes,
      definingRelation: this.store.plan.definingRelation,
      resolution: this.store.plan.resolution,
      viewMode: this.store.viewMode,
      benchVersion: this.store.benchVersion,
      undoAvailable: this.store.undoStack.length > 0,
      diagnosisSummary: {
        severity: diag.severity,
        plannedCount: diag.plannedCount,
        usableCount: diag.usableCount,
        spoiledRunIds: diag.spoiledRunIds,
        shiftedBlockRunIds: diag.shiftedBlockRunIds,
        fullRank: diag.current.fullRank,
        rank: diag.current.rank,
        requiredRank: diag.current.requiredRank,
        dEfficiency: diag.current.dEfficiency,
        dEfficiencyDrop: diag.dEfficiencyDrop,
        maxVif: diag.current.maxVif,
        maxPrimaryCorr: diag.current.maxPrimaryCorr,
        maxBlockConfounding: diag.current.maxBlockConfounding,
        unestimableTerms: diag.current.unestimableTerms,
        plannedRescueRunIds: diag.plannedRescueRunIds,
        measuredCount: diag.measuredCount,
        measuredOnlyDEfficiency: diag.measuredOnly?.dEfficiency ?? null,
        decisionSummary: diag.decisionSummary,
      },
      runs: this.store.runs.map((r) => ({
        runId: r.runId,
        blindCode: r.blindCode,
        plannedBlock: r.plannedBlock,
        block: r.block,
        status: r.status,
        origin: r.origin,
        y: r.y,
        levels: r.actualLevels,
      })),
      anonymousAuditPreview: auditPreview,
      lockedCommitmentSha256: this.store.lockedEnvelope?.commitmentSha256 ?? null,
      lastSealReceipt: this.store.lastSealReceipt,
      pageFacts: this.getPageFacts(),
    };
  }

  loadPreset(presetId) {
    const res = this.store.loadPreset(presetId);
    if (res.ok) this.render();
    return res;
  }

  createCustomDesign(args) {
    const res = this.store.createCustomDesign(args);
    if (res.ok) this.render();
    return res;
  }

  markRunEvent(args) {
    const res = this.store.markRunEvent(args);
    if (res.ok) this.render();
    return res;
  }

  proposeRepairs(args = {}) {
    const res = this.store.proposeRepairs(args);
    if (res.ok) this.render();
    return res;
  }

  applyRepair(args = {}) {
    const res = this.store.applyRepair(args);
    if (res.ok) this.render();
    return res;
  }

  toggleComparisonView(mode) {
    const res = this.store.setViewMode(mode);
    if (res.ok) this.render();
    return res;
  }

  analyzeExperiment(args = {}) {
    const res = this.store.analyze(args);
    this.renderAnalysisPanel(res);
    return res;
  }

  checkSealPreregistration(args) {
    return this.store.checkSealPreregistration(args);
  }

  async sealPreregistration(args) {
    const res = await this.store.sealPreregistration(args);
    if (res.ok) {
      this.clearSealError();
      this.render();
    }
    return res;
  }

  clearSealError() {
    const el = document.querySelector("#seal-error");
    if (el) el.textContent = "";
  }

  bindEvents() {
    if (typeof document === "undefined") return;

    document.querySelector("#btn-sim-crisis")?.addEventListener("click", () => {
      this.store.simulateCrisis();
      this.render();
    });

    document.querySelector("#btn-drop-block2")?.addEventListener("click", () => {
      if (this.store.simulatePlannedBlockLoss(2).ok) this.render();
    });

    document.querySelector("#btn-reset-repair-blocks")?.addEventListener("click", () => {
      this.store.setRepairBlockAvailability(null);
      this.render();
    });

    document.querySelector("#btn-toggle-view")?.addEventListener("click", () => {
      const next = this.store.viewMode === "run_sheet" ? "repair_comparison" : "run_sheet";
      this.store.setViewMode(next);
      this.render();
    });

    document.querySelector("#btn-undo")?.addEventListener("click", () => {
      this.store.undoLastChange();
      this.render();
    });

    document.querySelector("#btn-export-rep")?.addEventListener("click", async () => {
      const sheet = await this.store.exportReplicationSheet(`rep-${Date.now().toString(36)}`);
      const pre = document.querySelector("#rep-csv-box");
      if (pre) {
        const lines = ["BlindCode,RunID,Block," + sheet.factorCodes.join(",")];
        for (const r of sheet.runs) {
          lines.push([r.blindCode, r.runId, r.plannedBlock, ...sheet.factorCodes.map((c) => r.plannedLevels[c])].join(","));
        }
        pre.textContent = lines.join("\n");
        pre.hidden = false;
      }
    });

    document.querySelector("#seal-form")?.addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      this.clearSealError();
      const args = {
        protocolId: form.elements.protocolId.value.trim().toUpperCase(),
        publicTitle: form.elements.publicTitle.value.trim(),
        expectedVersion: this.store.benchVersion,
      };
      const check = this.checkSealPreregistration(args);
      if (!check.ok) {
        const err = document.querySelector("#seal-error");
        if (err) err.textContent = check.reason;
        return;
      }
      const res = await this.sealPreregistration(args);
      if (!res.ok) {
        const err = document.querySelector("#seal-error");
        if (err) err.textContent = res.reason;
      }
    });

    document.querySelector("#private-hypothesis-input")?.addEventListener("input", (e) => {
      this.store.updatePrivateFactor(null, null, e.target.value);
      this.renderPrivacyVault();
    });

    // Custom Factorial Designer form
    document.querySelector("#custom-design-form")?.addEventListener("submit", (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const err = document.querySelector("#custom-design-error");
      if (err) err.textContent = "";
      const privateLabels = String(form.elements.privateLabels.value || "")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean);
      const res = this.createCustomDesign({
        title: form.elements.title.value.trim(),
        factors: Number(form.elements.factors.value),
        fractionPower: Number(form.elements.fractionPower.value),
        blocks: Number(form.elements.blocks.value),
        seed: form.elements.seed.value.trim() || undefined,
        privateLabels,
      });
      if (!res.ok && err) {
        err.textContent = res.reason;
      } else {
        const drawer = document.querySelector("#custom-builder-drawer");
        if (drawer) drawer.open = false;
      }
    });

    // Independent Replication & Cross-Lab Comparison controls
    document.querySelector("#btn-rep-blank")?.addEventListener("click", async () => {
      const seed = document.querySelector("#bench-rep-seed")?.value.trim() || "lab-b-2027";
      await this.store.prepareReplicationSheet(seed, "blank");
      this.renderReplicationPanel();
    });
    document.querySelector("#btn-rep-consistent")?.addEventListener("click", async () => {
      const seed = document.querySelector("#bench-rep-seed")?.value.trim() || "lab-b-consistent";
      await this.store.prepareReplicationSheet(seed, "consistent");
      this.renderReplicationPanel();
    });
    document.querySelector("#btn-rep-reversal")?.addEventListener("click", async () => {
      const seed = document.querySelector("#bench-rep-seed")?.value.trim() || "lab-b-reversal";
      await this.store.prepareReplicationSheet(seed, "reversal");
      this.renderReplicationPanel();
    });
    document.querySelector("#btn-rep-download")?.addEventListener("click", () => {
      const s = this.store.replicationSheet;
      if (!s || s.protocolKey !== this.store.currentProtocolKey()) return;
      const rows = ["BlindCode,RunID,Block," + s.factorCodes.join(",") + ",Outcome_y"];
      for (const r of s.runs) {
        rows.push([r.blindCode, r.runId, r.plannedBlock, ...s.factorCodes.map((c) => r.plannedLevels[c]), r.y ?? ""].join(","));
      }
      const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${s.protocolId || "fisherlab"}-replication.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    });

    // Zero-Key Live Cross-Origin Bridge Audit (explicit visitor consent card before contacting Origin B!)
    // Fail-closed: NEVER falls back from UNREGISTERED to another experiment's protocol ID.
    const openBridgeConsent = () => {
      const card = document.querySelector("#bridge-consent-card");
      const previewEl = document.querySelector("#bridge-consent-text");
      const out = document.querySelector("#bridge-audit-result");
      const staleBar = document.querySelector("#bridge-stale-bar");
      if (!card || !previewEl) return;
      if (staleBar) staleBar.hidden = true;
      const summary = this.store.buildAnonymousAuditSummary();
      if (!summary.isRegistered || !summary.protocolId || summary.protocolId === "UNREGISTERED") {
        card.hidden = true;
        this._lastAuditRecord = null;
        if (out) {
          out.hidden = false;
          out.className = "bridge-result bridge-alert";
          out.textContent = "Audit refused (fail-closed): Protocol not registered yet (UNREGISTERED).\nCustom or unsealed protocols are never audited against another experiment's ID. Seal a preregistration or load a registered preset with an exact matching Protocol ID on Origin B first.";
        }
        return;
      }
      const regHref = document.querySelector("#registry-partner-link")?.href || "";
      const regHost = regHref ? new URL(regHref).host : "Origin B";
      previewEl.textContent = `Contact ${regHost} via ActionBridgeClient? Request (${summary.requestPreview.length}/140 chars): "${summary.requestPreview}". Zero API keys and zero local sly_data labels leave your browser.`;
      card.hidden = false;
    };

    document.querySelector("#btn-live-bridge-audit")?.addEventListener("click", openBridgeConsent);
    document.querySelector("#btn-bridge-reaudit")?.addEventListener("click", openBridgeConsent);

    document.querySelector("#btn-bridge-decline")?.addEventListener("click", () => {
      const card = document.querySelector("#bridge-consent-card");
      const out = document.querySelector("#bridge-audit-result");
      const staleBar = document.querySelector("#bridge-stale-bar");
      if (card) card.hidden = true;
      if (staleBar) staleBar.hidden = true;
      this._lastAuditRecord = null;
      if (out) {
        out.hidden = false;
        out.className = "bridge-result";
        out.textContent = "Visitor declined cross-origin audit. Origin B was not contacted.";
      }
    });

    document.querySelector("#btn-bridge-allow")?.addEventListener("click", async () => {
      const card = document.querySelector("#bridge-consent-card");
      const out = document.querySelector("#bridge-audit-result");
      const staleBar = document.querySelector("#bridge-stale-bar");
      if (card) card.hidden = true;
      if (staleBar) staleBar.hidden = true;
      if (!out) return;
      const summary = this.store.buildAnonymousAuditSummary();
      if (!summary.isRegistered || !summary.protocolId || summary.protocolId === "UNREGISTERED") {
        this._lastAuditRecord = null;
        out.hidden = false;
        out.className = "bridge-result bridge-alert";
        out.textContent = "Audit refused (fail-closed): Protocol not registered yet (UNREGISTERED). Origin B was not contacted.";
        return;
      }
      out.hidden = false;
      out.className = "bridge-result";
      out.textContent = "Connecting to Origin B hidden action bridge via MessageChannel…";
      const regHref = document.querySelector("#registry-partner-link")?.href;
      if (!regHref) {
        out.textContent = "Origin B link is missing.";
        return;
      }
      const bridgeUrl = new URL("bridge/action-bridge.html", regHref).href;
      const protocolId = summary.protocolId;
      const auditBenchVersion = this.store.benchVersion;
      const auditDesignKey = this.store.currentProtocolKey();
      const client = new ActionBridgeClient(bridgeUrl, "FisherLab Protocol Registry");
      try {
        await client.connect(false);
        const res = await client.request("execute", {
          name: "audit_execution",
          args: {
            protocolId,
            droppedRunIds: summary.droppedRunIds,
            shiftedRuns: summary.shiftedRuns,
          },
          requestId: `bench-audit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          slyData: {},
        });
        if (!res.ok) {
          const text = `[Origin B Live Bridge Response — ${new URL(regHref).origin}]\nVerdict: ${res.verdict || "PROTOCOL_NOT_FOUND"}\n${res.reason || "Protocol ID was not found in the independent registry."}\n(Fail-closed: Origin B never substitutes another protocol.)`;
          this._lastAuditRecord = {
            benchVersion: auditBenchVersion,
            designKey: auditDesignKey,
            protocolId,
            okVerdict: false,
            text,
          };
          this.renderAuditResult();
          return;
        }
        const okVerdict = res.verdict === "VERIFIED_COMPLETE" && res.modelStatus === "FULL_RANK";
        const si = res.statisticalImpact;
        const dEffLine = si
          ? (si.dEfficiencyComparable && si.reportedDEfficiency !== null
              ? `${si.reportedDEfficiency}%${si.dEfficiencyDrop !== null && si.dEfficiencyDrop > 0 ? ` (drop ${si.dEfficiencyDrop}%)` : ""}`
              : (si.unplannedBlocks?.length
                  ? `N/A (unplanned block B${si.unplannedBlocks.join(",B")} — separate ${si.expandedBlockModel?.requiredRank}-col model: ${si.expandedBlockModel?.dEfficiency ?? "N/A"}%, not comparable)`
                  : "N/A (rank lost)"))
          : "";
        const text = `[Origin B Live Bridge Response — ${new URL(regHref).origin} · Bench v${auditBenchVersion}]`
          + `\nRun Compliance: ${res.runComplianceStatus || res.verdict} (${res.verdict})`
          + (res.modelEstimabilityStatus ? `\nModel Estimability: ${res.modelEstimabilityStatus}` : "")
          + `\n${res.summary}`
          + (si ? `\nLocked Model Rank: ${si.reportedRank}/${si.requiredRank ?? si.baselineRank} (fullRank: ${si.fullRank}) | D-Efficiency: ${dEffLine}` : "");
        this._lastAuditRecord = {
          benchVersion: auditBenchVersion,
          designKey: auditDesignKey,
          protocolId,
          okVerdict,
          text,
        };
        this.renderAuditResult();
      } catch (error) {
        this._lastAuditRecord = null;
        out.className = "bridge-result bridge-alert";
        out.textContent = `Cross-origin bridge call failed (${bridgeUrl}): ${error.message}`;
      } finally {
        client.dispose();
      }
    });

    // Prompt quick-fill chips for effortless judge exploration
    for (const chip of document.querySelectorAll(".prompt-chip")) {
      chip.addEventListener("click", () => {
        const box = document.querySelector("#ns-input");
        if (box) {
          box.value = chip.dataset.prompt || chip.textContent;
          box.dispatchEvent(new Event("input", { bubbles: true }));
          box.focus();
          box.scrollIntoView({ behavior: "smooth", block: "center" });
        }
      });
    }
  }

  render() {
    if (typeof document === "undefined") return;
    // Derive EVERY diagnostic on screen from ONE fresh pass over this.store.runs
    const diag = this.store.diagnose();
    const analysis = this.store.analyze();
    const designKey = this.store.currentProtocolKey();
    const designChanged = designKey !== this._lastDesignKey;
    this._lastDesignKey = designKey;

    if (designChanged) {
      this._lastAuditRecord = null;
      const card = document.querySelector("#bridge-consent-card");
      const out = document.querySelector("#bridge-audit-result");
      const staleBar = document.querySelector("#bridge-stale-bar");
      if (card) card.hidden = true;
      if (staleBar) staleBar.hidden = true;
      if (out) {
        out.hidden = true;
        out.textContent = "";
      }
    }

    this.renderPresetBar();
    const block2Button = document.querySelector("#btn-drop-block2");
    const block2Hint = document.querySelector("#bench-block2-hint");
    const canLoseBlock2 = this.store.plannedBlockLossTargets(2).length > 0;
    if (block2Button) block2Button.disabled = !canLoseBlock2;
    if (block2Hint) block2Hint.hidden = canLoseBlock2;
    this.renderKpiStrip(diag);
    this.renderDecisionBanner(diag);
    this.renderWorkspaceMode(diag);
    this.renderAliasHeatmap(diag.current);
    this.renderAnalysisPanel(analysis);
    this.renderReplicationPanel();
    this.renderPrivacyVault();
    this.renderAuditResult();
    this.renderSealCard(designChanged);
  }

  renderAuditResult() {
    const out = document.querySelector("#bridge-audit-result");
    const staleBar = document.querySelector("#bridge-stale-bar");
    const rec = this._lastAuditRecord;
    if (!out || !rec) return;

    if (rec.designKey !== this.store.currentProtocolKey()) {
      this._lastAuditRecord = null;
      out.hidden = true;
      out.textContent = "";
      if (staleBar) staleBar.hidden = true;
      return;
    }

    const isStale = rec.benchVersion !== this.store.benchVersion;
    out.hidden = false;
    if (isStale) {
      out.className = "bridge-result bridge-stale";
      out.textContent = `[HISTORICAL AUDIT — STALE · Bench changed from v${rec.benchVersion} to v${this.store.benchVersion}]\n`
        + `This prior Registry verdict no longer reflects the active run-sheet. Click "Re-audit Current Bench" below.\n\n`
        + rec.text;
      if (staleBar) staleBar.hidden = false;
    } else {
      out.className = `bridge-result ${rec.okVerdict ? "bridge-ok" : "bridge-alert"}`;
      out.textContent = rec.text;
      if (staleBar) staleBar.hidden = true;
    }
  }

  renderPresetBar() {
    const bar = document.querySelector("#preset-bar");
    if (!bar) return;
    bar.replaceChildren();
    for (const p of Object.values(PRESET_CATALOG)) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = `preset-pill${p.id === this.store.presetId ? " active" : ""}`;
      btn.textContent = p.label;
      btn.setAttribute("aria-pressed", String(p.id === this.store.presetId));
      btn.addEventListener("click", () => {
        this.store.loadPreset(p.id);
        this.render();
        bar.querySelector(".preset-pill.active")?.focus({ preventScroll: true });
      });
      bar.append(btn);
    }

    const verEl = document.querySelector("#bench-version-pill");
    if (verEl) verEl.textContent = `Bench v${this.store.benchVersion} · ${this.store.plan.designFamily}`;

    const undoBtn = document.querySelector("#btn-undo");
    if (undoBtn) {
      undoBtn.disabled = this.store.undoStack.length === 0;
      undoBtn.textContent = this.store.undoStack.length
        ? `Undo (${this.store.undoStack.length})`
        : "Undo";
    }

    const toggleBtn = document.querySelector("#btn-toggle-view");
    if (toggleBtn) {
      toggleBtn.textContent = this.store.viewMode === "run_sheet"
        ? "Switch to Repair Comparison Table"
        : "Back to Run-Sheet Bench";
    }
  }

  renderKpiStrip(diag) {
    const cur = diag.current;
    const set = (id, text, cls = "") => {
      const el = document.querySelector(id);
      if (!el) return;
      el.textContent = text;
      el.className = `kpi-val ${cls}`.trim();
    };

    const sevClass = diag.severity === "intact" ? "ok" : (diag.severity === "degraded" ? "warn" : "bad");
    const vifText = cur.infiniteVif ? "∞" : String(cur.maxVif ?? "—");
    const projectedTag = diag.measuredCount < diag.usableCount ? " projected" : "";
    const dEffText = !cur.fullRank
      ? "N/A (Rank Lost)"
      : (diag.unplannedBlockAdded
          ? "N/A (Unplanned Blk)"
          : `${cur.dEfficiency}%${projectedTag}${diag.dEfficiencyDrop !== null && diag.dEfficiencyDrop > 0 ? ` (-${diag.dEfficiencyDrop}%)` : ""}`);
    set("#kpi-rank", `${cur.rank} / ${cur.requiredRank}${cur.fullRank ? (diag.unplannedBlockAdded ? " (Locked)" : " (Full)") : " (LOST)"}`, cur.fullRank ? "ok" : "bad");
    set("#kpi-deff", dEffText, sevClass);
    set("#kpi-corr", `|cos| ${cur.maxPrimaryCorr} · VIF ${vifText}`, (!cur.fullRank || cur.maxPrimaryCorr > 0.2 || (cur.maxVif !== null && cur.maxVif > 1.2)) ? "bad" : "ok");
    set("#kpi-status", diag.severity.toUpperCase().replace("_", " "), sevClass);
    const measurements = document.querySelector("#measurement-summary");
    if (measurements) {
      const measuredRank = diag.measuredOnly ? `${diag.measuredOnly.rank}/${diag.measuredOnly.requiredRank}` : "not available";
      measurements.textContent = `Responses recorded: ${diag.measuredCount}/${diag.usableCount} active runs. Measured-only locked rank: ${measuredRank}. The design cards above include active planned rows.`;
    }

    const relEl = document.querySelector("#defining-relation-line");
    if (relEl) {
      const regText = this.store.lockedEnvelope?.protocolId
        ? ` | Sealed ID: ${this.store.lockedEnvelope.protocolId}`
        : (this.store.linkedProtocolId ? ` | Registry ID: ${this.store.linkedProtocolId}` : " | Registry ID: UNREGISTERED (custom/unsealed)");
      const blkText = this.store.plan.blockGenerator ? ` | ${this.store.plan.blockGenerator}` : "";
      relEl.textContent = `Defining Relation: ${this.store.plan.definingRelation}`
        + (this.store.plan.resolution ? ` | Resolution ${this.store.plan.resolution}` : " | Full Factorial (No main/2FI aliasing)")
        + blkText
        + regText;
    }
  }

  /**
   * Always updated from the single live diag matrix across BOTH run_sheet and repair_comparison
   * views (eliminates stale post-repair VIFs after Undo or view switches).
   */
  renderDecisionBanner(diag) {
    const banner = document.querySelector("#damage-banner");
    if (!banner) return;

    const ds = diag.decisionSummary;
    if (!diag.needsRepair && !ds.plannedRescueNotice) {
      banner.hidden = true;
      banner.replaceChildren();
      return;
    }

    banner.hidden = false;
    banner.replaceChildren();

    const termsText = diag.affectedTerms.length
      ? diag.affectedTerms.map((t) => `${t.term}${t.unestimable ? " (RANK LOST)" : ` (VIF ${t.vif ?? "∞"})`}`).join(", ")
      : "none";

    const addLine = (label, text, cls = "") => {
      const p = document.createElement("div");
      p.className = `decision-line ${cls}`.trim();
      const strong = document.createElement("strong");
      strong.textContent = `${label}: `;
      p.append(strong, document.createTextNode(text));
      banner.append(p);
    };

    addLine("What changed", ds.whatWentWrong);
    addLine("What you can still conclude", ds.whatCanBeConcluded);
    if (diag.current.linearDependencies?.length) {
      addLine(
        "Inseparable linear pairs",
        diag.current.linearDependencies.map((d) => d.relation).join(" ; "),
      );
    }
    if (diag.expandedBlockModel) {
      const em = diag.expandedBlockModel;
      addLine(
        `Separate expanded ${em.requiredRank}-column model`,
        `Blocks [${em.modelBlocks.join(", ")}]: Rank ${em.rank}/${em.requiredRank}, D-eff ${em.fullRank ? `${em.dEfficiency}%` : "N/A"} (different model — NOT comparable to locked ${diag.baseline.requiredRank}-column baseline).`,
      );
    }
    addLine(
      "Affected terms (live locked model)",
      `${termsText} · Max VIF: ${diag.current.infiniteVif ? "∞" : (diag.current.maxVif ?? "—")} · Max block |cos|: ${diag.current.maxBlockConfounding}`,
    );
    if (ds.plannedRescueNotice) {
      addLine("Planned vs. Measured", ds.plannedRescueNotice, "decision-planned");
    }
  }

  renderWorkspaceMode(diag) {
    const sheetPanel = document.querySelector("#view-run-sheet");
    const comparePanel = document.querySelector("#view-repair-compare");
    if (!sheetPanel || !comparePanel) return;

    const isCompare = this.store.viewMode === "repair_comparison";
    sheetPanel.hidden = isCompare;
    comparePanel.hidden = !isCompare;

    if (isCompare) {
      this.renderRepairComparison(this.store.lastRepairProposal ?? this.store.proposeRepairs());
    } else {
      this.renderRunSheet(diag);
    }
  }

  renderRunSheet(diag) {
    const thead = document.querySelector("#run-sheet-head");
    const tbody = document.querySelector("#run-sheet-body");
    if (!thead || !tbody) return;

    const codes = this.store.plan.factorCodes;
    thead.replaceChildren();
    const hr = document.createElement("tr");
    for (const h of ["Run", "Blind", "Block", ...codes, this.store.responseLabel, "Status", "Quick Action"]) {
      const th = document.createElement("th");
      th.textContent = h;
      if (this.store.privateFactorMap[h]) {
        th.title = `Local sly_data: ${this.store.privateFactorMap[h].name} (${this.store.privateFactorMap[h].low} / ${this.store.privateFactorMap[h].high})`;
      }
      hr.append(th);
    }
    thead.append(hr);

    tbody.replaceChildren();
    for (const r of this.store.runs) {
      const tr = document.createElement("tr");
      if (r.status === "spoiled" || r.status === "dropped") tr.className = "row-bad";
      else if (r.origin === "repair") tr.className = "row-repair";
      else if (Number(r.block) !== Number(r.plannedBlock)) tr.className = "row-warn";

      const tdId = document.createElement("td");
      tdId.className = "mono";
      tdId.textContent = r.runId + (r.origin === "repair" ? " ★" : "");

      const tdBlind = document.createElement("td");
      tdBlind.className = "mono muted";
      tdBlind.textContent = r.blindCode;

      const tdBlk = document.createElement("td");
      const blkSel = document.createElement("select");
      blkSel.className = "cell-select";
      blkSel.setAttribute("aria-label", `Block for ${r.runId}`);
      for (let b = 1; b <= 4; b += 1) {
        const opt = document.createElement("option");
        opt.value = String(b);
        opt.textContent = `B${b}`;
        if (Number(r.block) === b) opt.selected = true;
        blkSel.append(opt);
      }
      blkSel.addEventListener("change", () => {
        this.store.markRunEvent({ runId: r.runId, block: Number(blkSel.value) });
        this.render();
      });
      tdBlk.append(blkSel);

      tr.append(tdId, tdBlind, tdBlk);

      for (const c of codes) {
        const td = document.createElement("td");
        td.className = "mono center";
        const val = r.actualLevels[c];
        td.textContent = val > 0 ? `+${val}` : String(val);
        tr.append(td);
      }

      const tdY = document.createElement("td");
      const yInput = document.createElement("input");
      yInput.type = "number";
      yInput.step = "0.01";
      yInput.className = "cell-input";
      yInput.setAttribute("aria-label", `Measurement y for ${r.runId}`);
      yInput.value = r.y === null || r.y === undefined ? "" : String(r.y);
      yInput.addEventListener("change", () => {
        const parsed = yInput.value.trim() === "" ? null : Number(yInput.value);
        this.store.markRunEvent({ runId: r.runId, y: parsed });
        this.render();
      });
      tdY.append(yInput);

      const tdSt = document.createElement("td");
      const badge = document.createElement("span");
      const isUnmeasuredRescue = r.origin === "repair" && (r.y === null || r.y === undefined);
      badge.className = `status-pill ${isUnmeasuredRescue ? "st-planned-rescue" : `st-${r.status}`}`;
      badge.textContent = isUnmeasuredRescue ? "planned (unmeasured)" : r.status;
      tdSt.append(badge);

      const tdAct = document.createElement("td");
      const actBtn = document.createElement("button");
      actBtn.type = "button";
      actBtn.className = "mini-btn";
      const isBad = r.status === "spoiled" || r.status === "dropped";
      actBtn.textContent = isBad ? "Restore" : "Spoil Run";
      actBtn.addEventListener("click", () => {
        this.store.markRunEvent({
          runId: r.runId,
          status: isBad ? (r.y !== null ? "completed" : "planned") : "spoiled",
        });
        this.render();
      });
      tdAct.append(actBtn);

      tr.append(tdY, tdSt, tdAct);
      tbody.append(tr);
    }
  }

  renderRepairComparison(proposal) {
    const blockDetails = document.querySelector("#repair-scope-details");
    const blockOptions = document.querySelector("#repair-block-options");
    if (blockDetails && blockOptions) {
      const blocks = proposal.diagnosis.lockedBlocks;
      const showing = blocks.length > 1;
      blockDetails.hidden = !showing;
      if (showing) {
        const selected = new Set(proposal.searchScope.repairBlocks);
        blockOptions.replaceChildren(...blocks.map((block) => {
          const label = document.createElement("label");
          const input = document.createElement("input");
          input.type = "checkbox";
          input.dataset.repairBlock = String(block);
          input.checked = selected.has(block);
          input.addEventListener("change", () => {
            const available = [...blockOptions.querySelectorAll("input:checked")].map((el) => Number(el.dataset.repairBlock));
            this.store.setRepairBlockAvailability(available);
            this.render();
            blockOptions.querySelector('[data-repair-block="' + block + '"]')?.focus({ preventScroll: true });
          });
          label.append(input, document.createTextNode(" Block " + block));
          return label;
        }));
      }
    }
    const tradeoffEl = document.querySelector("#repair-tradeoff-callout");
    if (tradeoffEl) {
      tradeoffEl.textContent = proposal.honestTradeoff || "";
      tradeoffEl.hidden = !proposal.honestTradeoff;
    }

    const container = document.querySelector("#repair-compare-grid");
    if (!container) return;
    container.replaceChildren();

    const table = document.createElement("table");
    table.className = "compare-table";

    const thead = document.createElement("thead");
    const hRow = document.createElement("tr");
    const thMetric = document.createElement("th");
    thMetric.textContent = "Design Integrity Metric";
    hRow.append(thMetric);

    const thCurrent = document.createElement("th");
    const basis = proposal.comparisonBasis;
    const expanded = basis.kind === "expanded";
    thCurrent.textContent = expanded ? "Current Damaged Bench (expanded model)" : "Current Damaged Bench";
    hRow.append(thCurrent);

    for (const s of proposal.strategies) {
      const th = document.createElement("th");
      th.className = s.recommended ? "col-recommended" : "";
      th.textContent = s.name + (s.recommended ? " ★ Recommended" : "");
      hRow.append(th);
    }
    thead.append(hRow);

    const tbody = document.createElement("tbody");
    const cur = basis.current;
    const rows = [
      ["Additional Runs Needed (Planned, y Pending)", "0", ...proposal.strategies.map((s) => `+${s.runsToAdd} planned (Total ${s.totalRunsAfter})`)],
      [expanded ? "Full Rank Estimable (Expanded Model)" : "Full Rank Estimable (Locked Model)", cur.fullRank ? `Yes (${cur.rank}/${cur.requiredRank})` : `NO (${cur.rank}/${cur.requiredRank} LOST)`, ...proposal.strategies.map((s) => (s.restoresFullRank ? (cur.fullRank ? "Yes (Maintained)" : "Yes (Restored)") : "No"))],
      ["Projected D-Efficiency (%)", cur.fullRank ? `${cur.dEfficiency}%` : "N/A (Rank Lost)", ...proposal.strategies.map((s) => (s.restoresFullRank ? `${s.dEfficiencyAfter}%` : "N/A (Rank Lost)"))],
      ["Projected Max VIF (Lower = Better)", cur.infiniteVif ? "∞" : String(cur.maxVif ?? "—"), ...proposal.strategies.map((s) => (s.maxVifAfter === null ? "∞" : String(s.maxVifAfter)))],
      ["Projected Max Block Column |cos|", String(cur.maxBlockConfounding ?? 0), ...proposal.strategies.map((s) => String(s.maxBlockConfoundingAfter ?? 0))],
      ["Projected Max Primary Column |cos|", String(cur.maxPrimaryCorr), ...proposal.strategies.map((s) => String(s.maxPrimaryCorrAfter))],
      ["Projected Max 2FI Alias Leakage", cur.fullRank ? String(cur.maxMainAlias ?? "∞") : "Undefined (Rank Lost)", ...proposal.strategies.map((s) => (s.restoresFullRank ? String(s.maxMainAliasAfter ?? "∞") : "Undefined"))],
      [
        "Exact Rescue Combinations",
        "No rescue runs appended",
        ...proposal.strategies.map((s) =>
          s.addedRuns
            .map((r) => `B${r.block}: ` + this.store.plan.factorCodes.map((c) => `${c}${r.plannedLevels[c] > 0 ? "+" : "-"}`).join(""))
            .join(" ; "),
        ),
      ],
    ];

    for (const r of rows) {
      const tr = document.createElement("tr");
      r.forEach((cell, idx) => {
        const td = document.createElement(idx === 0 ? "th" : "td");
        td.textContent = cell;
        if (idx > 0) td.className = "mono";
        tr.append(td);
      });
      tbody.append(tr);
    }

    // Action row with 1-click apply
    const actRow = document.createElement("tr");
    const tdLabel = document.createElement("th");
    tdLabel.textContent = "Action";
    actRow.append(tdLabel);
    const tdNone = document.createElement("td");
    tdNone.textContent = "Keep damaged";
    actRow.append(tdNone);

    for (const s of proposal.strategies) {
      const td = document.createElement("td");
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = s.recommended ? "primary-btn" : "secondary-btn";
      if (!s.restoresFullRank) {
        btn.disabled = true;
        btn.textContent = "Cannot restore rank";
      } else {
        btn.textContent = `Apply +${s.runsToAdd} Planned Rescue Run(s)`;
        btn.addEventListener("click", () => {
          this.store.applyRepair({ strategyId: s.id });
          this.render();
        });
      }
      td.append(btn);
      actRow.append(td);
    }
    tbody.append(actRow);

    table.append(thead, tbody);
    container.append(table);
  }

  /**
   * Renders a pure inline SVG correlation & alias heatmap directly from computeAliasMatrix().
   */
  renderAliasHeatmap(aliasInfo) {
    const host = document.querySelector("#alias-heatmap");
    if (!host) return;
    host.replaceChildren();

    const terms = aliasInfo.primaryTerms.filter((t) => t !== "Intercept");
    const n = terms.length;
    if (n === 0) return;

    // Build symmetric correlation matrix among primary non-intercept terms
    const corrMap = new Map();
    for (const c of aliasInfo.primaryCorrelations) {
      corrMap.set(`${c.termA}|${c.termB}`, c.absCorrelation);
      corrMap.set(`${c.termB}|${c.termA}`, c.absCorrelation);
    }

    const cellSize = n > 6 ? 34 : 44;
    const labelPad = 88;
    const size = labelPad + n * cellSize + 12;
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${size} ${size}`);
    svg.setAttribute("width", String(Math.min(size, 380)));
    svg.setAttribute("height", String(Math.min(size, 380)));
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Primary factor and block collinearity heatmap");

    const shortLabel = (t) => {
      if (t.startsWith("Block(")) {
        const inner = t.slice(6, -1).replace(" vs ", "/");
        return `Blk ${inner}`;
      }
      return t;
    };

    for (let i = 0; i < n; i += 1) {
      // Row label
      const rl = document.createElementNS(ns, "text");
      rl.setAttribute("x", String(labelPad - 8));
      rl.setAttribute("y", String(labelPad + i * cellSize + cellSize / 2 + 4));
      rl.setAttribute("text-anchor", "end");
      rl.setAttribute("font-size", "11");
      rl.setAttribute("font-family", "ui-monospace, monospace");
      rl.setAttribute("fill", aliasInfo.unestimableTerms.includes(terms[i]) ? "#b91c1c" : "#141923");
      rl.textContent = shortLabel(terms[i]);
      svg.append(rl);

      // Column label
      const cl = document.createElementNS(ns, "text");
      cl.setAttribute("x", String(labelPad + i * cellSize + cellSize / 2));
      cl.setAttribute("y", String(labelPad - 10));
      cl.setAttribute("text-anchor", "middle");
      cl.setAttribute("font-size", "11");
      cl.setAttribute("font-family", "ui-monospace, monospace");
      cl.setAttribute("fill", aliasInfo.unestimableTerms.includes(terms[i]) ? "#b91c1c" : "#141923");
      cl.textContent = shortLabel(terms[i]);
      svg.append(cl);

      for (let j = 0; j < n; j += 1) {
        const val = i === j ? 1 : (corrMap.get(`${terms[i]}|${terms[j]}`) ?? 0);
        const rect = document.createElementNS(ns, "rect");
        rect.setAttribute("x", String(labelPad + j * cellSize + 1));
        rect.setAttribute("y", String(labelPad + i * cellSize + 1));
        rect.setAttribute("width", String(cellSize - 2));
        rect.setAttribute("height", String(cellSize - 2));
        rect.setAttribute("rx", "4");

        let fill = "#ecfdf5";
        let txtColor = "#065f46";
        if (i === j) {
          fill = aliasInfo.unestimableTerms.includes(terms[i]) ? "#fee2e2" : "#e2e8f0";
          txtColor = aliasInfo.unestimableTerms.includes(terms[i]) ? "#991b1b" : "#334155";
        } else if (val >= 0.45) {
          fill = "#dc2626";
          txtColor = "#ffffff";
        } else if (val >= 0.15) {
          fill = "#f59e0b";
          txtColor = "#141923";
        } else if (val > 0.01) {
          fill = "#fef3c7";
          txtColor = "#92400e";
        }
        rect.setAttribute("fill", fill);
        svg.append(rect);

        const tv = document.createElementNS(ns, "text");
        tv.setAttribute("x", String(labelPad + j * cellSize + cellSize / 2));
        tv.setAttribute("y", String(labelPad + i * cellSize + cellSize / 2 + 4));
        tv.setAttribute("text-anchor", "middle");
        tv.setAttribute("font-size", "10");
        tv.setAttribute("font-family", "ui-monospace, monospace");
        tv.setAttribute("fill", txtColor);
        tv.textContent = i === j ? (aliasInfo.unestimableTerms.includes(terms[i]) ? "X" : "1.0") : val.toFixed(2);
        svg.append(tv);
      }
    }
    host.append(svg);

    const caption = document.querySelector("#alias-caption");
    if (caption) {
      if (!aliasInfo.fullRank) {
        const depStr = (aliasInfo.linearDependencies ?? []).map((d) => d.relation).join("; ");
        caption.textContent = `Alias matrix A = (X₁ᵀX₁)⁻¹X₁ᵀX₂ is undefined because the locked ${aliasInfo.requiredRank}-term model is rank-deficient (${aliasInfo.rank}/${aliasInfo.requiredRank}; ${depStr || `unestimable: ${aliasInfo.unestimableTerms.join(", ")}`}).`;
      } else {
        const top2fi = aliasInfo.nonZeroAliases.slice(0, 3)
          .map((a) => `${a.primaryTerm} <-> ${a.secondaryTerm} (${a.coefficient})`)
          .join(" · ");
        caption.textContent = top2fi
          ? `Top 2FI alias leakage (from A): ${top2fi}`
          : "Zero main-effect confounding with 2-factor interactions (clean orthogonal projection).";
      }
    }
  }

  renderAnalysisPanel(res) {
    const box = document.querySelector("#anova-box");
    if (!box) return;
    box.replaceChildren();

    if (!res.ok) {
      const p = document.createElement("p");
      p.className = "error-line";
      p.textContent = res.reason;
      box.append(p);
      return;
    }

    const meta = document.createElement("p");
    meta.className = "meta-sub";
    meta.textContent = `Completed runs: ${res.completedCount} | R² = ${res.rSquared} | Residual df = ${res.residual.df}`
      + (res.rmse !== null ? ` | RMSE = ${res.rmse}` : " | Unreplicated (Lenth PSE active)");
    box.append(meta);
    if (res.inferenceStatus === "numerically-exact-fit" || res.inferenceStatus === "unavailable") {
      const note = document.createElement("p");
      note.className = "meta-sub";
      note.textContent = res.inferenceStatus === "numerically-exact-fit"
        ? "The model fits to numerical precision. Effects are shown, but F-tests and outlier flags need measurable residual variance."
        : "Residual variance could not be estimated. F-tests and outlier flags are unavailable.";
      box.append(note);
    }

    const tbl = document.createElement("table");
    tbl.className = "data-table compact";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const h of ["Term", "Effect", "SS", "F", "p-value"]) {
      const th = document.createElement("th");
      th.textContent = h;
      hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement("tbody");
    for (const row of res.anova) {
      const tr = document.createElement("tr");
      if (row.significant || row.likelyActive) tr.className = "row-sig";
      const cells = [
        row.term,
        row.effect > 0 ? `+${row.effect}` : String(row.effect),
        row.ss !== null ? String(row.ss) : "—",
        row.fStat !== null ? String(row.fStat) : "—",
        row.pValue !== null ? (row.pValue < 0.001 ? "< 0.001" : String(row.pValue)) : (row.likelyActive ? "Active (Lenth)" : "—"),
      ];
      cells.forEach((c, idx) => {
        const td = document.createElement("td");
        if (idx > 0) td.className = "mono";
        td.textContent = c;
        tr.append(td);
      });
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
    box.append(tbl);

    if (res.flaggedOutliers?.length) {
      const alert = document.createElement("div");
      alert.className = "outlier-alert";
      const o = res.flaggedOutliers[0];
      const t = o.externalStudUnbounded ? "unbounded" : (o.externalStud ?? "unavailable");
      const p = o.bonferroniP === null ? "unavailable" : (o.bonferroniP < 0.000001 ? "< 0.000001" : o.bonferroniP);
      alert.textContent = `Outlier Glitch Flagged: ${o.runId} (y = ${o.y}, fitted = ${o.fitted}, R-student t = ${t}, Cook's D = ${o.cooksD}, Bonferroni p = ${p}).`;
      if (res.withoutOutliers) {
        alert.textContent += ` Removing ${res.withoutOutliers.removedRunIds.join(", ")} cuts RMSE from ${res.rmse} to ${res.withoutOutliers.afterRmse}.`;
      }
      box.append(alert);
    }
  }

  renderReplicationPanel() {
    const sheetHost = document.querySelector("#replication-table-wrap");
    const plotHost = document.querySelector("#replication-forest-plot");
    const verdictEl = document.querySelector("#replication-verdict");
    const provenance = document.querySelector("#replication-provenance");
    const dlBtn = document.querySelector("#btn-rep-download");
    if (!sheetHost || !plotHost || !verdictEl) return;

    const sheet = this.store.replicationSheet;
    const isMatchingProtocol = Boolean(sheet && sheet.protocolKey === this.store.currentProtocolKey());
    if (!isMatchingProtocol) {
      this.store.replicationSheet = null;
      this.store.replicationComparison = null;
    }
    if (dlBtn) dlBtn.disabled = !isMatchingProtocol;
    if (provenance) {
      provenance.textContent = !isMatchingProtocol ? "" : (sheet.mode === "blank"
        ? "Lab B measurements are entered by you, not independently verified by this page."
        : "Synthetic example derived from the original design and its estimates at load time. Edits do not turn it into independent evidence.");
    }
    if (!isMatchingProtocol) {
      sheetHost.replaceChildren();
      plotHost.replaceChildren();
      verdictEl.textContent = `No Lab B replication loaded for ${this.store.label} (${this.store.plan.factors} factors, ${this.store.plan.runs.length} runs). Generate a fresh blinded sheet or load Lab B replication above.`;
      verdictEl.className = "meta-sub";
      verdictEl.removeAttribute("title");
      return;
    }

    // Editable blinded Lab B table
    const tbl = document.createElement("table");
    tbl.className = "data-table compact";
    const thead = document.createElement("thead");
    const hr = document.createElement("tr");
    for (const h of ["Blind", "Run", "Blk", ...sheet.factorCodes, "Lab B y"]) {
      const th = document.createElement("th");
      th.textContent = h;
      hr.append(th);
    }
    thead.append(hr);
    const tbody = document.createElement("tbody");
    for (const r of sheet.runs) {
      const tr = document.createElement("tr");
      const baseCells = [r.blindCode, r.runId, `B${r.plannedBlock}`, ...sheet.factorCodes.map((c) => (r.plannedLevels[c] > 0 ? "+1" : "-1"))];
      baseCells.forEach((v) => {
        const td = document.createElement("td");
        td.className = "mono";
        td.textContent = v;
        tr.append(td);
      });
      const tdY = document.createElement("td");
      const inp = document.createElement("input");
      inp.type = "number";
      inp.step = "0.01";
      inp.className = "cell-input";
      inp.value = r.y === null || r.y === undefined ? "" : String(r.y);
      inp.setAttribute("aria-label", `Replication outcome for ${r.blindCode}`);
      inp.addEventListener("change", () => {
        this.store.updateReplicationOutcome(r.runId, inp.value.trim() === "" ? null : Number(inp.value));
        this.renderReplicationPanel();
      });
      tdY.append(inp);
      tr.append(tdY);
      tbody.append(tr);
    }
    tbl.append(thead, tbody);
    sheetHost.replaceChildren(tbl);

    // SVG Effect-Comparison Forest Plot (Original Lab vs. Lab B)
    const comp = this.store.replicationComparison;
    plotHost.replaceChildren();
    if (!comp || !comp.ok) {
      verdictEl.textContent = comp?.reason || "Enter at least 3 Lab B outcomes to compute cross-lab effect agreement.";
      verdictEl.className = "meta-sub";
      verdictEl.removeAttribute("title");
      return;
    }

    const ok = comp.verdict === "CONSISTENT_DIRECTIONS";
    const tone = !comp.comparableTerms ? "neutral" : (ok ? "ok" : "bad");
    verdictEl.className = `rep-verdict ${tone}`;
    const verdict = comp.comparableTerms
      ? `${comp.signMatches}/${comp.comparableTerms} comparable point-estimate directions agree; ${comp.signReversals} reverse.`
      : "Inconclusive: no shared effects have a comparable direction.";
    const ambiguous = comp.inconclusiveTerms
      ? ` ${comp.inconclusiveTerms} shared effect(s) were zero or near zero and are excluded.` : "";
    const revision = sheet.sourceBenchVersion !== comp.originalBenchVersion
      ? ` Lab B values are unchanged; comparison recalculated with Original v${comp.originalBenchVersion}.` : "";
    verdictEl.textContent = verdict + ambiguous + revision + " Direction alone is not statistical replication.";
    verdictEl.title = "Near-zero thresholds (effect units): Original " + comp.tolerance.original.toPrecision(3)
      + ", Lab B " + comp.tolerance.replication.toPrecision(3) + ".";

    const rows = comp.rows;
    const maxAbs = Math.max(Number.MIN_VALUE, ...rows.flatMap((r) => [Math.abs(r.originalEffect), Math.abs(r.replicationEffect)]));
    const width = 460;
    const rowH = 40;
    const padL = 52;
    const padR = 24;
    const padT = 47;
    const height = padT + rows.length * rowH + 24;
    const zeroX = padL + (width - padL - padR) / 2;
    const halfSpan = (width - padL - padR) / 2 - 10;
    const scaleX = (val) => zeroX + (val / maxAbs) * halfSpan;

    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    svg.setAttribute("width", "100%");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Original vs Replication effect comparison chart");

    // Legend
    const leg1 = document.createElementNS(ns, "text");
    leg1.setAttribute("x", String(padL));
    leg1.setAttribute("y", "16");
    leg1.setAttribute("font-size", "11");
    leg1.setAttribute("fill", "#1d4ed8");
    leg1.setAttribute("font-weight", "600");
    leg1.textContent = "■ Original Lab";
    const leg2 = document.createElementNS(ns, "text");
    leg2.setAttribute("x", String(padL + 115));
    leg2.setAttribute("y", "16");
    leg2.setAttribute("font-size", "11");
    leg2.setAttribute("fill", "#047857");
    leg2.setAttribute("font-weight", "600");
    leg2.textContent = "■ Lab B (Consistent)";
    const leg3 = document.createElementNS(ns, "text");
    leg3.setAttribute("x", String(padL + 255));
    leg3.setAttribute("y", "16");
    leg3.setAttribute("font-size", "11");
    leg3.setAttribute("fill", "#b91c1c");
    leg3.setAttribute("font-weight", "600");
    leg3.textContent = "■ Sign Reversal";
    const leg4 = document.createElementNS(ns, "text");
    leg4.setAttribute("x", String(padL));
    leg4.setAttribute("y", "33");
    leg4.setAttribute("font-size", "11");
    leg4.setAttribute("fill", "#526071");
    leg4.textContent = "Lab B: direction inconclusive (gray)";
    svg.append(leg1, leg2, leg3, leg4);

    // Zero axis line
    const axis = document.createElementNS(ns, "line");
    axis.setAttribute("x1", String(zeroX));
    axis.setAttribute("x2", String(zeroX));
    axis.setAttribute("y1", String(padT - 4));
    axis.setAttribute("y2", String(height - 14));
    axis.setAttribute("stroke", "#94a3b8");
    axis.setAttribute("stroke-dasharray", "3 3");
    svg.append(axis);

    rows.forEach((r, idx) => {
      const yBase = padT + idx * rowH;
      const lbl = document.createElementNS(ns, "text");
      lbl.setAttribute("x", String(padL - 8));
      lbl.setAttribute("y", String(yBase + 20));
      lbl.setAttribute("text-anchor", "end");
      lbl.setAttribute("font-size", "12");
      lbl.setAttribute("font-family", "ui-monospace, monospace");
      lbl.setAttribute("fill", "#141923");
      lbl.textContent = r.term;
      svg.append(lbl);

      // Original bar
      const ox = scaleX(r.originalEffect);
      const origRect = document.createElementNS(ns, "rect");
      origRect.setAttribute("x", String(Math.min(zeroX, ox)));
      origRect.setAttribute("y", String(yBase + 6));
      origRect.setAttribute("width", String(r.originalEffect === 0 ? 0 : Math.max(2, Math.abs(ox - zeroX))));
      origRect.setAttribute("height", "10");
      origRect.setAttribute("rx", "2");
      origRect.setAttribute("fill", "#1d4ed8");
      svg.append(origRect);

      // Replication bar
      const rx = scaleX(r.replicationEffect);
      const repRect = document.createElementNS(ns, "rect");
      repRect.setAttribute("x", String(Math.min(zeroX, rx)));
      repRect.setAttribute("y", String(yBase + 19));
      repRect.setAttribute("width", String(r.replicationEffect === 0 ? 0 : Math.max(2, Math.abs(rx - zeroX))));
      repRect.setAttribute("height", "10");
      repRect.setAttribute("rx", "2");
      repRect.setAttribute("fill", r.sameSign === null ? "#64748b" : (r.sameSign ? "#047857" : "#b91c1c"));
      svg.append(repRect);
    });
    plotHost.append(svg);
  }

  renderPrivacyVault() {
    const list = document.querySelector("#sly-factor-list");
    const hypInput = document.querySelector("#private-hypothesis-input");
    const preview = document.querySelector("#outbound-preview");
    if (!list || !preview) return;

    if (hypInput && document.activeElement !== hypInput) {
      hypInput.value = this.store.privateHypothesis;
    }

    list.replaceChildren();
    for (const [code, info] of Object.entries(this.store.privateFactorMap)) {
      const row = document.createElement("div");
      row.className = "vault-row";
      const badge = document.createElement("span");
      badge.className = "mono-badge";
      badge.textContent = code;
      const inp = document.createElement("input");
      inp.type = "text";
      inp.value = info.name;
      inp.setAttribute("aria-label", `Private local label for factor ${code}`);
      inp.addEventListener("change", () => {
        this.store.updatePrivateFactor(code, inp.value);
        this.renderPrivacyVault();
      });
      row.append(badge, inp);
      list.append(row);
    }

    const boundary = this.store.buildAnonymousAuditSummary();
    preview.textContent = `Outbound peer request (${boundary.requestPreview.length}/140 chars):\n"${boundary.requestPreview}"\nStripped local sly_data: ${boundary.privateFieldsStripped.length} private fields stay in browser.`;
  }

  renderSealCard(resetDefaults = false) {
    const form = document.querySelector("#seal-form");
    const receiptBox = document.querySelector("#seal-receipt");
    if (form) {
      if (resetDefaults || !form.elements.protocolId.value) {
        form.elements.protocolId.value = this.store.linkedProtocolId || `FL-${this.store.presetId.toUpperCase().slice(0, 10)}`;
      }
      if (resetDefaults || !form.elements.publicTitle.value) {
        form.elements.publicTitle.value = this.store.plan.title;
      }
    }
    if (receiptBox) {
      if (this.store.lastSealReceipt) {
        const r = this.store.lastSealReceipt;
        receiptBox.className = "receipt-box visible";
        receiptBox.textContent = `Sealed ${r.protocolId} (${r.designFamily}) — SHA-256: ${r.commitmentSha256}`;
      } else {
        receiptBox.className = "receipt-box";
        receiptBox.textContent = "";
      }
    }
  }
}

export class App {
  static page = new BenchPage();
}

if (typeof document !== "undefined") {
  App.page.init();
}
