"""Check a local run against the performance targets.

Exit 1 for a miss, 2 for missing required data, 3 when a 95% interval spans
its target and the run cannot decide. Pass a folder to check another run.
"""
import json, statistics, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from stats import ratio, verdict
folder = Path(sys.argv[1] if len(sys.argv) > 1 else 'out')
r = json.loads((folder / 'results.json').read_text())
# Scan samples from one process are resampled together. Each CLI sample is its own process.
block = {task: r.get('per_round', 9) for task in r['samples']}
seen = set()
extra = folder / 'cli-results.json'
if extra.exists():
    r['samples'].update({name: row['samples'] for name, row in json.loads(extra.read_text())['cases'].items()})
else:
    print('Run python3 bench/cli/run.py to include all required CLI workloads')
    seen.add(2)
for task in ('count', 'words', 'startup', 'unicode', 'logs', 'binary'):
    rows = r['samples'].get(task, {})
    if not rows.get('Tavi'):
        print(task, 'UNMEASURED')
        seen.add(2)
        continue
    ranking = sorted(rows, key=lambda k: statistics.median(rows[k]))
    print(task, 'Tavi rank', ranking.index('Tavi') + 1, 'of', len(rows), 'winner', ranking[0])
    for key in ('C', 'C++', 'Tuned C', 'Rust', 'Go', '.NET', 'Node.js', 'Bun', 'Deno'):
        if key not in rows:
            seen.add(2)
            print(task, key, 'UNMEASURED')
            continue
        point, low, high = ratio(rows[key], rows['Tavi'], block.get(task, 1))
        tuned = key in ('C', 'Tuned C')
        result = verdict(low, high, 1.59 if tuned else 1, strict=not tuned)
        print(task, key, round(point, 3), '[' + str(round(low, 3)) + ', ' + str(round(high, 3)) + ']', result)
        seen.add({'PASS': 0, 'MISS': 1, 'INCONCLUSIVE': 3}[result])
# A miss outranks missing data, which outranks an undecided interval.
sys.exit(next((code for code in (1, 2, 3) if code in seen), 0))
