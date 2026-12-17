"""Check a local run. Exit 1 for a miss, 2 for missing required data."""
import json,statistics,sys
from pathlib import Path
r=json.loads(Path('out/results.json').read_text())
status=0
extra=Path('out/cli-results.json')
if extra.exists():
    r['samples'].update({name:row['samples'] for name,row in json.loads(extra.read_text())['cases'].items()})
else:
    print('Run python3 bench/cli/run.py to include all required CLI workloads')
    status=2
for task in ('count','words','startup','unicode','logs','binary'):
    rows=r['samples'].get(task,{})
    if not rows.get('Tavi'):
        print(task,'UNMEASURED')
        status=2
        continue
    ranking=sorted(rows,key=lambda k:statistics.median(rows[k]))
    print(task,'Tavi rank',ranking.index('Tavi')+1,'of',len(rows),'winner',ranking[0])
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
