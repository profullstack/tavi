"""Check a local run. Exit 1 for a miss, 2 for missing required data."""
import json,statistics,sys
from pathlib import Path
r=json.loads(Path('out/results.json').read_text())
status=0
for task in ('count','words'):
    rows=r['samples'][task]
    for key in ('C','C++','Tuned C','Rust','Go','.NET'):
        if key not in rows:
            status=2
            print(task,key,'UNMEASURED')
            continue
        ratio=statistics.median(rows[key])/statistics.median(rows['Tavi'])
        target=1.59 if key in ('C','Tuned C') else 1
        ok=ratio>=target if target>1 else ratio>target
        print(task,key,round(ratio,3),'PASS' if ok else 'MISS')
        if not ok: status=max(status,1)
sys.exit(status)
