"""Measure every bundled module through its own example program.

    python3 bench/modules/run.py            writes out/module-results.json
    python3 bench/modules/run.py --save     also writes modules/NAME/benchmark.json

Every module needs a saved benchmark for its current version. The check in
scripts/modules.mjs rejects a module without one, so run --save after adding
a module or changing its version, then commit the benchmark with the module.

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
import datetime, json, os, platform, random, re, shutil, statistics, subprocess as sp, sys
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

sp.run(['node', 'scripts/modules.mjs'], check=True)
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
        if m['expected']:
            got = [float(line.split(': ')[-1]) for line in r.stdout.decode().strip().splitlines()]
            if len(got) != len(m['expected']) or any(abs(a - b) > 1e-10 for a, b in zip(got, m['expected'])):
                raise RuntimeError('printed ' + str(got) + ', expected ' + str(m['expected']))
        else:
            # A module with no expected numbers draws its output. It must still run and print.
            got = []
            if not r.stdout.strip(): raise RuntimeError('printed nothing')
    except (RuntimeError, ValueError) as e:
        report['skipped'][name] = str(e).strip().splitlines()[-1]
        continue
    row = dict(version=m['version'], outputs=len(got), exports=len(m['exports']), tokens=len(token.findall(m['example'])), executable_bytes=(out / name / 'app').stat().st_size,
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
if '--save' in sys.argv:
    def spread(ns):
        x = summary(ns)
        return dict(median=round(x['median'] / 1e6, 3), fastest=round(x['min'] / 1e6, 3), spread=round(x['spread'], 3))
    for name, row in report['modules'].items():
        saved = dict(version=row['version'], tavi=report['tavi'], measured=datetime.date.today().isoformat(), cpu=cpu, cpus=report['cpus'],
                     load=round(max(report['load']), 1), rounds=rounds, check_ms=spread(row['samples']['check']), build_ms=spread(row['samples']['build']),
                     run_ms=spread(row['samples']['run']), floor_ms=round(min(floor) / 1e6, 3), tokens=row['tokens'],
                     executable_bytes=row['executable_bytes'], wasm_bytes=row['wasm_bytes'], outputs_verified=row['outputs'])
        (P('modules') / name / 'benchmark.json').write_text(json.dumps(saved, indent=2) + '\n')
    sp.run(['node', 'scripts/modules.mjs'], check=True)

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
if '--save' in sys.argv: print('- Saved modules/NAME/benchmark.json for ' + str(len(report['modules'])) + ' modules.')
if max(report['load']) > report['cpus'] / 2: print('- Load average ' + str(round(max(report['load']), 1)) + ' on ' + str(report['cpus']) + ' CPUs. Rerun on an idle machine.')
for r in retries: print('- A process was retried after signal ' + str(r['signal']) + ': ' + r['command'])
