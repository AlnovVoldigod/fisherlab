// Display helpers for the bench: the plain sentence next to the rank, and the cube of runs.
// They only read the diagnosis and the run sheet. No statistics are computed here.

const NS = "http://www.w3.org/2000/svg";
const isLost = (run) => run.status === "spoiled" || run.status === "dropped";

function listOf(items) {
  return items.length < 2 ? items.join("") : items.slice(0, -1).join(", ") + " and " + items.at(-1);
}

/** Factor pairs whose settings are locked together in every usable run. */
export function lockedPairs(runs, codes) {
  const usable = runs.filter((r) => !isLost(r));
  if (usable.length < 2) return [];
  const pairs = [];
  codes.forEach((a, i) => {
    for (const b of codes.slice(i + 1)) {
      if (usable.every((r) => r.actualLevels[a] === r.actualLevels[b])) pairs.push({ a, b, opposite: false });
      else if (usable.every((r) => r.actualLevels[a] === -r.actualLevels[b])) pairs.push({ a, b, opposite: true });
    }
  });
  return pairs;
}

/** One sentence on why the rank is what it is. */
export function explainRank(diag, runs, codes) {
  if (!diag.current.fullRank) {
    const pairs = lockedPairs(runs, codes);
    if (pairs.length) {
      const shown = pairs.slice(0, 2).map((p) => `${p.a} and ${p.b} always move ${p.opposite ? "in opposite directions" : "together"}`);
      return `In the runs that are left, ${shown.join(", and ")}. Nothing can tell those effects apart.`;
    }
    const terms = (diag.current.unestimableTerms ?? []).map((t) => (t.startsWith("Block(") ? "the difference between blocks" : t));
    return terms.length
      ? `The runs that are left can no longer estimate ${listOf([...new Set(terms)])}.`
      : "The runs that are left can no longer separate every effect.";
  }
  if (diag.measuredCount < diag.usableCount) return "This is a projection. It counts planned runs that are not measured yet.";
  if (diag.severity === "intact") return `All ${diag.plannedCount} planned runs are in. Lose some and see what the rest can still tell you.`;
  if (diag.severity === "confounded") return "Every effect can still be estimated, but some are now partly mixed together.";
  return diag.precision.informationKept !== null && diag.precision.informationKept < 99.5
    ? "Every effect can still be separated, with less certainty than you planned."
    : "Every effect can still be separated.";
}

function node(name, attrs, text) {
  const el = document.createElementNS(NS, name);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  if (text !== undefined) el.textContent = text;
  return el;
}

/** Groups the runs by their planned A, B, C setting. Designs with more factors are seen from A, B and C. */
export function cubeCorners(runs, codes) {
  const axes = codes.slice(0, 3);
  const corners = new Map();
  for (const r of runs) {
    const signs = axes.map((c) => (r.plannedLevels[c] > 0 ? 1 : 0));
    const key = signs.join("");
    if (!corners.has(key)) corners.set(key, { signs, planned: [], lost: 0, added: 0 });
    const corner = corners.get(key);
    if (r.origin === "repair") {
      if (!isLost(r)) corner.added += 1;
    } else {
      corner.planned.push(r.runId);
      if (isLost(r)) corner.lost += 1;
    }
  }
  return [...corners.values()];
}

export function renderCube(host, caption, runs, codes) {
  if (!host) return;
  const corners = cubeCorners(runs, codes);
  const deep = codes.length > 2;
  const at = ([a, b, c = 0]) => ({ x: 62 + a * 190 + c * 66, y: 250 - b * 140 - c * 44 });
  const lostIds = runs.filter((r) => isLost(r)).map((r) => r.runId);
  const svg = node("svg", { viewBox: "0 0 420 290", role: "img", "aria-label": `${deep ? "Cube" : "Square"} of the planned runs. ${lostIds.length ? `Lost: ${lostIds.join(", ")}.` : "None lost."}` });

  const edge = (from, to, hidden = false) => {
    const p = at(from);
    const q = at(to);
    svg.append(node("line", { x1: p.x, y1: p.y, x2: q.x, y2: q.y, class: hidden ? "cube-edge is-hidden" : "cube-edge" }));
  };
  if (deep) {
    edge([0, 0, 1], [1, 0, 1], true);
    edge([0, 0, 1], [0, 1, 1], true);
    edge([0, 0, 0], [0, 0, 1], true);
    edge([0, 1, 1], [1, 1, 1]);
    edge([1, 0, 1], [1, 1, 1]);
    edge([0, 1, 0], [0, 1, 1]);
    edge([1, 1, 0], [1, 1, 1]);
    edge([1, 0, 0], [1, 0, 1]);
  }
  edge([0, 0, 0], [1, 0, 0]);
  edge([1, 0, 0], [1, 1, 0]);
  edge([1, 1, 0], [0, 1, 0]);
  edge([0, 1, 0], [0, 0, 0]);

  let single = true;
  for (const corner of corners.sort((a, b) => (b.signs[2] ?? 0) - (a.signs[2] ?? 0))) {
    const { x, y } = at(corner.signs);
    const total = corner.planned.length;
    const left = total - corner.lost;
    if (total > 1) single = false;
    const state = corner.lost === 0 ? "is-full" : (left > 0 ? "is-part" : (corner.added > 0 ? "is-added" : "is-lost"));
    svg.append(node("circle", { cx: x, cy: y, r: 17, class: `cube-corner ${state}` }));
    svg.append(node("text", { x, y: y + 4.5, "text-anchor": "middle", class: `cube-label ${state}` },
      total === 1 ? corner.planned[0] : `${left}/${total}`));
  }

  svg.append(node("text", { x: 157, y: 284, "text-anchor": "middle", class: "cube-axis" }, `${codes[0]}: low to high`));
  svg.append(node("text", { x: 32, y: 180, "text-anchor": "middle", transform: "rotate(-90 32 180)", class: "cube-axis" }, `${codes[1]}: low to high`));
  if (deep) svg.append(node("text", { x: 300, y: 248, class: "cube-axis" }, `${codes[2]}: front to back`));
  host.replaceChildren(svg);

  if (caption) {
    const others = codes.slice(3);
    caption.textContent = (single ? "Each corner is one planned run." : "Each corner shows how many of its planned runs are left.")
      + (others.length ? ` ${listOf(others)} ${others.length === 1 ? "is" : "are"} not drawn as ${others.length === 1 ? "an axis" : "axes"}.` : "")
      + (corners.some((c) => c.lost === c.planned.length && c.added > 0) ? " Pale corners are repeats you planned but have not measured." : "");
  }
}

/** Draws a 95% interval under the planned one, on the same scale. */
export function intervalFigure(ratio) {
  const half = Math.min(ratio, 4) * 32;
  const svg = node("svg", { viewBox: "0 0 260 34", class: `interval-figure${ratio > 1.5 ? " is-wide" : ""}`, "aria-hidden": "true" });
  svg.append(node("path", { d: "M98 6H162M98 1V11M162 1V11", class: "interval-plan" }));
  svg.append(node("path", { d: `M${130 - half} 25H${130 + half}M${130 - half} 18V32M${130 + half} 18V32`, class: "interval-now" }));
  svg.append(node("circle", { cx: 130, cy: 25, r: 4.5, class: "interval-dot" }));
  return svg;
}
