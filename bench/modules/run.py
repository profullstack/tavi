"""Measure every bundled module through its own example program.

    python3 bench/modules/run.py       writes out/module-results.json

The module list, each example, its input and its expected numbers come from
src/modules.mjs, so a new module is measured without changes here. For each
module this checks the native output, then times a check, a build and a fresh
run, and records the size of the example, the executable and the WebAssembly
module. The examples read a few bytes, so run time is mostly process startup.
An empty C program gives the floor for that. The floor column compares fastest
samples, which hold up better than medians on a busy machine.
"""
from pathlib import Path as P
from time import perf_counter_ns
import json, os, platform, random, re, shutil, statistics, subprocess as sp, sys
os.chdir(P(__file__).resolve().parents[2])
sys.path.insert(0, 'bench')
from stats import summary
out = P('out/modules'); shutil.rmtree(out, ignore_errors=True); out.mkdir(parents=True)
rounds = int(os.environ.get('TAVI_BENCH_ROUNDS', '10'))
rng = random.Random(1414)
retries = []
token = re.compile(r'''"(?:[^"\\\n]|\\.)*"|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S''')

def timed(cmd, data=b'', check=True):
    """Run once. A process killed by a signal is retried and recorded."""
    for left in (2, 1, 0):
        start = perf_counter_ns()
        r = sp.run(list(map(str, cmd)), input=data, capture_output=True)
        ns = perf_counter_ns() - start
        if r.returncode >= 0 or not left: break
        retries.append(dict(command=' '.join(map(str, cmd)), signal=-r.returncode))
    if check and r.returncode: raise RuntimeError(' '.join(map(str, cmd)) + '\n' + r.stderr.decode(errors='replace'))
    return ns, r

modules = json.loads(sp.check_output(['node', '--input-type=module', '-e', 'import {modules} from "./src/modules.mjs";console.log(JSON.stringify(modules))']))
(out / 'floor.c').write_text('int main(void) { return 0; }\n')
sp.run([os.environ.get('CC', 'cc'), '-O3', str(out / 'floor.c'), '-o', str(out / 'floor')], check=True)
cpu = next((l.split(':', 1)[-1].strip() for l in open('/proc/cpuinfo') if l.startswith('model name')), platform.machine())
report = dict(cpu=cpu, platform=platform.system() + ' ' + platform.machine(), cpus=os.cpu_count(), load=[os.getloadavg()[0]],
              tavi=sp.check_output(['./tavi', '--version'], text=True).strip(), rounds=rounds, warmups=2, retries=retries, modules={}, skipped={})
tasks = [('floor', 'run', [out / 'floor'], b'')] * 4  # The floor is subtracted from every module, so sample it more.
for m in modules:
    name, file, data = m['name'], P('modules') / m['name'] / 'example.tavi', m['input'].encode()
    try:
        timed(['./tavi', 'build', file, '--out', out / name, '--plain'])
        _, r = timed([out / name / 'app'], data)
        got = [float(line.split(': ')[-1]) for line in r.stdout.decode().strip().splitlines()]
        if len(got) != len(m['expected']) or any(abs(a - b) > 1e-10 for a, b in zip(got, m['expected'])):
            raise RuntimeError('printed ' + str(got) + ', expected ' + str(m['expected']))
    except (RuntimeError, ValueError) as e:
        report['skipped'][name] = str(e).strip().splitlines()[-1]
        continue
    row = dict(version=m['version'], exports=len(m['exports']), tokens=len(token.findall(m['example'])), executable_bytes=(out / name / 'app').stat().st_size,
               samples=dict(check=[], build=[], run=[]))
    _, web = timed(['./tavi', 'web', file, '--out', out / name], check=False)
    wasm = out / name / 'web/app.wasm'
    row['wasm_bytes'] = wasm.stat().st_size if not web.returncode and wasm.exists() else None
    report['modules'][name] = row
    tasks += [(name, 'check', ['./tavi', 'check', file], b''), (name, 'build', ['./tavi', 'build', file, '--out', out / name, '--plain'], b''),
              (name, 'run', [out / name / 'app'], data)]
floor = []
for i in range(-2, rounds):
    rng.shuffle(tasks)
    for name, kind, cmd, data in tasks:
        ns, _ = timed(cmd, data)
        if i >= 0: (floor if name == 'floor' else report['modules'][name]['samples'][kind]).append(ns)
report['floor'] = floor
report['load'].append(os.getloadavg()[0])
P('out/module-results.json').write_text(json.dumps(report, indent=2) + '\n')

ms = lambda ns: format(summary(ns)['median'] / 1e6, '.1f')
base = min(floor)
print('### Modules\n\nEmpty C program: ' + format(base / 1e6, '.2f') + ' ms for its fastest run.\n\n| Module | Exports | Example tokens | Check ms | Build ms | Run ms | Fastest run over floor ms | Executable KiB | WebAssembly bytes |\n| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
for name, row in report['modules'].items():
    s = row['samples']
    print('| ' + ' | '.join(map(str, [name, row['exports'], row['tokens'], ms(s['check']), ms(s['build']), format(statistics.median(s['run']) / 1e6, '.2f'),
          format((min(s['run']) - base) / 1e6, '.2f'), round(row['executable_bytes'] / 1024), row['wasm_bytes'] if row['wasm_bytes'] is not None else 'native only'])) + ' |')
print()
for name, why in report['skipped'].items(): print('- ' + name + ' skipped: ' + why)
noisy = [name for name, row in report['modules'].items() if any(summary(v)['spread'] > .1 for v in row['samples'].values())]
if noisy: print('- Spread above 10% for ' + ', '.join(noisy) + '.')
if max(report['load']) > report['cpus'] / 2: print('- Load average ' + str(round(max(report['load']), 1)) + ' on ' + str(report['cpus']) + ' CPUs. Rerun on an idle machine.')
for r in retries: print('- A process was retried after signal ' + str(r['signal']) + ': ' + r['command'])
