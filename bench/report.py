"""Summarize a benchmark run with spread and a 95% interval on every ratio.

    python3 bench/report.py            fresh run in out/
    python3 bench/report.py bench      the published snapshot

Prints Markdown and writes out/report.json. A ratio whose interval spans 1 is a tie.
"""
import json, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
from stats import summary, ratio, describe

def workloads(folder):
    """Yield (name, samples by implementation, samples per process, run details, suite)."""
    scans, cli = folder / 'results.json', folder / 'cli-results.json'
    if scans.exists():
        r = json.loads(scans.read_text())
        for name, rows in r['samples'].items():
            yield name + ' (scan only)', rows, r.get('per_round', 9), r, 'Scan suite'
    if cli.exists():
        r = json.loads(cli.read_text())
        for name, case in r['cases'].items():
            yield name + ' (whole command)', case['samples'], 1, r, 'CLI suite'

def report(folder):
    out, notes = {}, []
    for name, rows, block, run, suite in workloads(folder):
        table = []
        for impl, ns in sorted(rows.items(), key=lambda p: summary(p[1])['median']):
            s = summary(ns)
            point, low, high = ratio(ns, rows['Tavi'], block)
            table.append(dict(implementation=impl, **s, ratio=point, low=low, high=high,
                              verdict='' if impl == 'Tavi' else describe(low, high), processes=len(ns) // block))
        out[name] = table
        load, cpus = run.get('load'), run.get('cpus')
        if load and cpus and max(load) > cpus / 2:
            notes.append(suite + ': load average ' + str(round(max(load), 1)) + ' on ' + str(cpus) + ' CPUs. Rerun on an idle machine.')
        if any(row['processes'] < 5 for row in table):
            notes.append(suite + ': fewer than 5 processes per implementation. Intervals are coarse.')
        for retry in run.get('retries', []):
            notes.append(suite + ': a sample was retried after signal ' + str(retry['signal']) + '.')
    return out, sorted(set(notes))

if __name__ == '__main__':
    folder = Path(sys.argv[1] if len(sys.argv) > 1 else 'out')
    out, notes = report(folder)
    if not out:
        sys.exit('No results in ' + str(folder) + '. Run python3 bench/run.py and python3 bench/cli/run.py first.')
    for name, table in out.items():
        print('\n### ' + name + '\n\n| Implementation | Median ms | Fastest ms | Spread | Tavi ratio | 95% interval | Result |\n| --- | ---: | ---: | ---: | ---: | --- | --- |')
        for r in table:
            print('| ' + ' | '.join([r['implementation'], format(r['median'] / 1e6, '.3f'), format(r['min'] / 1e6, '.3f'),
                format(r['spread'], '.1%') + (' noisy' if r['spread'] > .1 else ''), format(r['ratio'], '.2f') + '×',
                format(r['low'], '.2f') + ' to ' + format(r['high'], '.2f'), r['verdict']]) + ' |')
    if notes: print('\n' + '\n'.join('- ' + n for n in notes))
    Path('out').mkdir(exist_ok=True)
    Path('out/report.json').write_text(json.dumps(dict(source=str(folder), notes=notes, workloads=out), indent=2) + '\n')
