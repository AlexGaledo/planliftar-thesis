"""Summaries from results.csv: per-system table, paired tests, acceptance confusion, failure categories.

Usage: python aggregate.py <results.csv> <out.md> [dupes.csv]
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd
from scipy.stats import wilcoxon

HERE = Path(__file__).resolve().parent
rng = np.random.default_rng(0)


def ci(x, n=2000):
    x = np.asarray(x, float)
    b = [x[rng.integers(0, len(x), len(x))].mean() for _ in range(n)]
    return np.percentile(b, [2.5, 97.5])


def fmt(x):
    lo, hi = ci(x)
    return f"{np.mean(x):.3f} [{lo:.3f}, {hi:.3f}]"


def table(d, systems, cols):
    out = ["| system | " + " | ".join(cols) + " |", "|---|" + "---|" * len(cols)]
    for s in systems:
        g = d[d.system == s]
        cells = [fmt(g[c].fillna(0)) if c in g and g[c].notna().any() else "n/a" for c in cols]
        out.append(f"| {s} | " + " | ".join(cells) + " |")
    return "\n".join(out)


def categorize(r):
    if r.failed == 1:
        return "crash (no result)"
    if r.get("accepted", 1) == 0:
        return "rejected by the barrier"
    if r.rooms_gt and r.rooms_pred < 0.6 * r.rooms_gt:
        return "rooms merged / missed"
    if r.rooms_gt and r.rooms_pred > 1.4 * r.rooms_gt:
        return "phantom or over-split rooms"
    if r.wall_r < 0.6:
        return "walls missed"
    if r.wall_p < 0.6:
        return "wall noise"
    return "room outlines off"


def main():
    d = pd.read_csv(sys.argv[1])
    dupes = set()
    if len(sys.argv) > 3:
        t = pd.read_csv(sys.argv[3])
        dupes = set(t[t.hamming_of_256 <= 24].test_id)
    md = []
    vec = ["ours", "mitunet", "cubicasa"]
    md.append(f"Plans scored: {d.id.nunique()} (failures counted as zero).\n")
    md.append("### Vector output (what the pipeline hands to the app)\n")
    md.append(table(d, vec, ["wall_iou", "wall_f1", "room_p", "room_r", "room_f1"]))
    md.append("\nCount error (predicted minus true rooms), mean [95% CI]; plans with no result: " + ", ".join(f"{s} {int(d[d.system == s].failed.sum())}" for s in vec) + "\n")
    md.append("| system | mean count error | mean abs count error | rooms_gt mean |\n|---|---|---|---|")
    for s in vec:
        g = d[d.system == s]
        md.append(f"| {s} | {fmt(g.count_err)} | {g.count_err.abs().mean():.2f} | {g.rooms_gt.mean():.1f} |")
    md.append("\n### Raw model walls (segmentation before any post-processing)\n")
    md.append(table(d, ["mitunet_raw", "cubicasa_raw"], ["wall_iou", "wall_f1", "wall_p", "wall_r"]))
    o = d[d.system == "ours"].set_index("id")
    md.append("\n### Ours as delivered (a rejected plan gives the user nothing)\n")
    md.append(f"- accepted: {int(o.accepted.sum())} / {len(o)} ({o.accepted.mean():.1%}); crashed: {int(o.failed.sum())}\n- delivered wall IoU {fmt(o.delivered_wall_iou.fillna(0))}\n- delivered room F1 {fmt(o.delivered_room_f1.fillna(0))}\n")
    md.append("\n### Paired comparisons (Wilcoxon signed-rank, two-sided, per plan)\n")
    md.append("| metric | A | B | mean A | mean B | p |\n|---|---|---|---|---|---|")
    for m, a, b in [("room_f1", "ours", "cubicasa"), ("room_f1", "ours", "mitunet"), ("wall_f1", "ours", "cubicasa"), ("wall_iou", "mitunet_raw", "cubicasa_raw"), ("wall_f1", "mitunet_raw", "cubicasa_raw")]:
        x = d[d.system == a].set_index("id")[m].fillna(0)
        y = d[d.system == b].set_index("id")[m].fillna(0)
        x, y = x.align(y, join="inner")
        try:
            p = wilcoxon(x, y).pvalue
        except ValueError:
            p = float("nan")
        md.append(f"| {m} | {a} | {b} | {x.mean():.3f} | {y.mean():.3f} | {p:.2g} |")
    # acceptance
    good = (o.wall_iou >= 0.5) & (o.room_f1 >= 0.5) & (o.failed == 0)
    acc = o.accepted == 1
    md.append("\n### Does the consensus barrier accept bad plans or reject good ones?\n")
    md.append("Good = wall IoU >= 0.5 and room F1 >= 0.5 (thresholds fixed beforehand, `THRESHOLDS.json`); scored with export_rejected=True.\n")
    md.append("| | accepted | rejected |\n|---|---|---|")
    md.append(f"| good plans ({int(good.sum())}) | {int((good & acc).sum())} | {int((good & ~acc).sum())} (false reject) |")
    md.append(f"| bad plans ({int((~good).sum())}) | {int((~good & acc).sum())} (false accept) | {int((~good & ~acc).sum())} |")
    if "consensus_iou" in o:
        c = pd.to_numeric(o.consensus_iou, errors="coerce")
        md.append(f"\nConsensus score vs room F1 on plans that have one: Spearman rho = {c.corr(o.room_f1, method='spearman'):.2f} (n={int(c.notna().sum())}).")
    # categories
    md.append("\n### Failure categories for ours (plans that are not good)\n")
    bad = o[~good].copy()
    bad["category"] = bad.apply(categorize, axis=1)
    cat = bad.category.value_counts()
    md.append("| category | plans |\n|---|---|\n" + "\n".join(f"| {k} | {v} |" for k, v in cat.items()))
    if "reject_reasons" in o:
        rr = o[o.accepted == 0].reject_reasons.fillna("").str.split(";").explode().value_counts()
        md.append("\nBarrier reject reasons (plans rejected): " + ", ".join(f"{k} {v}" for k, v in rr.items() if k))
    # where does ours lose to CubiCasa alone
    cu = d[d.system == "cubicasa"].set_index("id")
    lose = (cu.room_f1 - o.room_f1)
    md.append(f"\nOurs vs CubiCasa-alone room F1: ours better on {(lose < -0.05).sum()}, worse on {(lose > 0.05).sum()}, within 0.05 on {(lose.abs() <= 0.05).sum()} plans.")
    # subsets
    md.append("\n### By drawing style (CubiCasa5k subset)\n")
    md.append("| subset | n | ours room F1 | cubicasa room F1 | mitunet_raw wall F1 | cubicasa_raw wall F1 | ours accepted |\n|---|---|---|---|---|---|---|")
    for sub, g in d.groupby("subset"):
        gi = g[g.system == "ours"]
        md.append(f"| {sub} | {len(gi)} | {gi.room_f1.mean():.3f} | {g[g.system == 'cubicasa'].room_f1.mean():.3f} | {g[g.system == 'mitunet_raw'].wall_f1.mean():.3f} | {g[g.system == 'cubicasa_raw'].wall_f1.mean():.3f} | {gi.accepted.mean():.0%} |")
    if dupes:
        keep = ~d.id.isin(dupes)
        md.append(f"\n### Sensitivity: excluding {len(dupes)} test plans with a near-duplicate in train/val\n")
        md.append(table(d[keep], vec, ["wall_iou", "room_f1"]))
    Path(sys.argv[2]).write_text("\n".join(md), encoding="utf8")
    print("\n".join(md))


if __name__ == "__main__":
    main()
