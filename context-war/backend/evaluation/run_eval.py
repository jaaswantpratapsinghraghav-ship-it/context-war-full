"""Reproducible evaluation:  python -m evaluation.run_eval"""
import sys
from .scenarios import SCENARIOS
from .runner import run, check

bad = 0
for s in SCENARIOS:
    dec = run(s); errs = check(s, dec); bad += bool(errs)
    print(f"{'PASS' if not errs else 'FAIL'}  {s['name']:<42} -> {dec.status.value:<22} records={len(dec.selected)}", *errs, sep="  " if errs else "")
print(f"\n{len(SCENARIOS) - bad}/{len(SCENARIOS)} scenarios passed")
sys.exit(1 if bad else 0)
