"""Agent 3 core - exact minimum-weight hitting-set (set cover) with a hard record cap."""
from __future__ import annotations
from itertools import combinations


def select_minimal(groups, rel, limit=5):
    """groups: list of (group_id, set_of_doc_ids, weight). Pick the fewest docs hitting every group;
    ties -> highest total reliability -> lexicographically smallest ids (deterministic).
    If full cover is impossible within `limit`, maximise hit weight, then reliability.
    Returns (selected_ids, complete)."""
    groups = [g for g in groups if g[1]]
    if not groups:
        return [], True
    # collapse candidates with identical coverage signature (duplicates / redundant records)
    best: dict[frozenset, str] = {}
    for c in sorted(set().union(*[g[1] for g in groups])):
        sig = frozenset(i for i, g in enumerate(groups) if c in g[1])
        cur = best.get(sig)
        if cur is None or rel[c] > rel[cur]:
            best[sig] = c
    cands = sorted(best.values())
    sig_of = {c: frozenset(i for i, g in enumerate(groups) if c in g[1]) for c in cands}
    w = [g[2] for g in groups]
    n = len(groups)

    def score(combo):
        hit = set().union(*[sig_of[c] for c in combo])
        return hit, sum(w[i] for i in hit), round(sum(rel[c] for c in combo), 6)

    for k in range(1, min(limit, len(cands)) + 1):
        winner = None
        for combo in combinations(cands, k):
            hit, _, r = score(combo)
            if len(hit) == n and (winner is None or r > winner[0]):
                winner = (r, combo)
        if winner:
            return sorted(winner[1]), True
    k = min(limit, len(cands))
    winner = None
    for combo in combinations(cands, k):
        _, wt, r = score(combo)
        if winner is None or (wt, r) > winner[0]:
            winner = ((wt, r), combo)
    return sorted(winner[1]), False
