"""Measure the write, check and build loop that a person or an agent repeats.

The scan and CLI suites time finished programs. This one measures the work
before that: how much source the same three commands take, how long a check
and an optimized build take, how large the result is, how much memory it
needs, and whether a rejected program is reported on the line of the mistake.

    python3 bench/loop/run.py       writes out/loop-results.json

Check and build time the summary command only. Fresh process per sample.
"""
from pathlib import Path as P
from time import perf_counter_ns
import json, os, platform, random, re, shutil, statistics, subprocess as sp, sys
os.chdir(P(__file__).resolve().parents[2])
sys.path.insert(0, 'bench')
from runtimes import javascript
from stats import summary, ratio, describe
src = P('bench/cli'); out = P('out/loop'); shutil.rmtree(out, ignore_errors=True); out.mkdir(parents=True)
os.environ.update(DOTNET_CLI_TELEMETRY_OPTOUT='1', DOTNET_NOLOGO='1')
rounds = int(os.environ.get('TAVI_BENCH_ROUNDS', '10'))
rng = random.Random(4421)
retries = []

def probe(k):
    # A version manager can leave a shim on PATH for a toolchain that is not installed.
    try: return sp.check_output([k, 'version' if k == 'go' else '-version' if k == 'javac' else '--version'], text=True, stderr=sp.STDOUT).splitlines()[0]
    except (OSError, sp.CalledProcessError): return None

def timed(cmd, check=True, **kw):
    """Run once. A process killed by a signal is retried and recorded."""
    for left in (2, 1, 0):
        start = perf_counter_ns()
        r = sp.run(list(map(str, cmd)), capture_output=True, **kw)
        ns = perf_counter_ns() - start
        if r.returncode >= 0 or not left: break
        retries.append(dict(command=' '.join(map(str, cmd)), signal=-r.returncode))
    if check and r.returncode: raise RuntimeError(' '.join(map(str, cmd)) + '\n' + r.stderr.decode(errors='replace'))
    return ns, r

versions = {k: v for k in ('gcc', 'g++', 'rustc', 'go', 'python3', 'javac') if (v := probe(k))}
if 'go' in versions and not versions['go'].startswith('go version'): del versions['go']
runtime_cmds = javascript(versions,src/'cli.mjs')
flags = ['-O3', '-march=native', '-ffp-contract=off']
c = ['-DTAVI_INPUT=1', '-DCASE=0', '-Isrc', 'src/main.c', src / 'cli.c']
have = lambda k: k in versions

# 1. Source size. The same three commands in every language.
files = {'Tavi': [src / 'summary.tavi', src / 'binary.tavi', src / 'logs.tavi'], 'Python': [src / 'cli.py'], 'Node.js, Bun and Deno': [src / 'cli.mjs'],
         'Go': [src / 'cli.go'], 'Rust': [src / 'cli.rs'], 'Java': [src / 'Main.java'], '.NET': [src / 'Program.cs'],
         'C, C++ and tuned C': [src / 'cli.c', P('src/main.c')]}
token = re.compile(r'''"(?:[^"\\\n]|\\.)*"|'(?:[^'\\\n]|\\.)*'|[A-Za-z_]\w*|\d+(?:\.\d+)?|\S''')
def size(paths):
    text = '\n'.join(l for p in paths for l in p.read_text().splitlines() if l.strip() and not l.lstrip().startswith('//'))
    return dict(files=[str(p) for p in paths], bytes=len(text.encode()), lines=text.count('\n') + 1, tokens=len(token.findall(text)))
source = {k: size(v) for k, v in files.items()}

# 2. Check and build latency.
checks = {'Tavi': ['./tavi', 'check', src / 'summary.tavi']}
builds = {'Tavi': ['./tavi', 'build', src / 'summary.tavi', '--out', out / 'tavi', '--native']}
binaries = {'Tavi': out / 'tavi/app'}
if have('gcc'):
    checks['C'] = ['gcc', '-fsyntax-only', *c]
    builds['C'] = ['gcc', *flags, *c, '-o', out / 'c']; binaries['C'] = out / 'c'
if have('g++'):
    checks['C++'] = ['g++', '-fsyntax-only', '-DCPP', *c]
    builds['C++'] = ['g++', *flags, '-DCPP', *c, '-o', out / 'cpp']; binaries['C++'] = out / 'cpp'
if have('rustc'):
    checks['Rust'] = ['rustc', '--emit=metadata', '-o', out / 'rs.rmeta', src / 'cli.rs']
    builds['Rust'] = ['rustc', '-C', 'opt-level=3', '-C', 'target-cpu=native', src / 'cli.rs', '-o', out / 'rs']; binaries['Rust'] = out / 'rs'
if have('go'):
    checks['Go'] = ['go', 'vet', src / 'cli.go']
    builds['Go'] = ['go', 'build', '-o', out / 'go', src / 'cli.go']; binaries['Go'] = out / 'go'
if have('javac'):
    checks['Java'] = ['javac', '-proc:none', '-d', out / 'java-check', src / 'Main.java']
    builds['Java'] = ['javac', '-d', out / 'java', src / 'Main.java']
if have('node'): checks['Node.js'] = ['node', '--check', src / 'cli.mjs']
checks['Python'] = ['python3', '-c', 'import ast,sys;ast.parse(open(sys.argv[1]).read())', src / 'cli.py']

cpu = next((l.split(':', 1)[-1].strip() for l in open('/proc/cpuinfo') if l.startswith('model name')), platform.machine())
if hasattr(os, 'sched_getaffinity'): os.sched_setaffinity(0, {min(os.sched_getaffinity(0))})
report = dict(cpu=cpu, platform=platform.system() + ' ' + platform.machine(), cpus=os.cpu_count(), load=[os.getloadavg()[0]],
              versions=versions, flags=flags, rounds=rounds, warmups=2, retries=retries, source=source)
tasks = [(kind, k, cmd) for kind, cmds in (('check', checks), ('build', builds)) for k, cmd in cmds.items()]
samples = {'check': {k: [] for k in checks}, 'build': {k: [] for k in builds}}
for i in range(-2, rounds):
    rng.shuffle(tasks)
    for kind, k, cmd in tasks:
        ns, _ = timed(cmd)
        if i >= 0: samples[kind][k].append(ns)
report['samples'] = samples

# 3. Size of the optimized executable.
report['binary_bytes'] = {k: p.stat().st_size for k, p in binaries.items()}

# 4. Peak memory on 8 MiB of text. Output is checked.
words = b'hello file tavi red the dog server run fast green input test delta data'.split()
text = b''.join(b' '.join(rng.choices(words, k=rng.randrange(4, 26))) + b'\n' for _ in range(4096))
data = (text * (8 * 1024 ** 2 // len(text) + 1))[:8 * 1024 ** 2]
(out / 'input').write_bytes(data)
expected = [len(data.split()), len(data.decode()), data.count(b'\n'), len(data)]
runs = {k: [p] for k, p in binaries.items()}
if have('javac'): runs['Java'] = ['java', '-cp', out / 'java', 'Main']
runs.update(runtime_cmds)
runs['Python'] = ['python3', src / 'cli.py']
def peak(cmd):
    # bench/loop/peak.c explains why the harness cannot read this itself.
    with open(out / 'input', 'rb') as f:
        r = sp.run([str(out / 'peak'), str(out / 'peak.txt'), *map(str, cmd)], stdin=f, capture_output=True)
    if r.returncode > 128: return None
    if r.returncode or list(map(int, r.stdout.split())) != expected: raise AssertionError((cmd, r.returncode, r.stdout, expected))
    return int((out / 'peak.txt').read_text()) * 1024
memory = {}
sp.run([os.environ.get('CC', 'cc'), '-O2', 'bench/loop/peak.c', '-o', str(out / 'peak')], check=True)
for k, cmd in runs.items():
    got = [v for v in (peak(cmd + ([] if k in binaries and k in ('Tavi', 'C', 'C++') else ['summary'])) for _ in range(5)) if v]
    if got: memory[k] = statistics.median(got)
report['input_bytes'] = len(data)
report['peak_memory_bytes'] = memory

# 5. Diagnostics. Each fixture holds one mistake on a known line.
cases = []
for n, m in enumerate(json.loads(P('bench/loop/mistakes.json').read_text())):
    path = out / ('mistake-%02d.tavi' % n)
    path.write_text(m['source'])
    took = []
    for _ in range(3):
        ns, r = timed(['./tavi', 'check', path], check=False)
        took.append(ns)
    found = re.match(r'.*?:(\d+):(\d+)\s+(.*)', r.stderr.decode(errors='replace').strip(), re.S)
    cases.append(dict(name=m['name'], rejected=r.returncode != 0, expected_line=m['line'],
                      line=int(found[1]) if found else None, column=int(found[2]) if found else None,
                      message=found[3] if found else r.stderr.decode(errors='replace').strip(), ns=statistics.median(took)))
located = [x for x in cases if x['expected_line']]
report['diagnostics'] = dict(cases=cases, rejected=sum(x['rejected'] for x in cases), total=len(cases),
                             right_line=sum(x['line'] == x['expected_line'] for x in located), located=len(located),
                             median_ns=statistics.median(x['ns'] for x in cases))
report['load'].append(os.getloadavg()[0])
P('out/loop-results.json').write_text(json.dumps(report, indent=2) + '\n')

def table(head, rows, text=0):
    print('\n| ' + ' | '.join(head) + ' |\n| --- |' + ' ---: |' * (len(head) - 1 - text) + ' --- |' * text)
    for r in rows: print('| ' + ' | '.join(map(str, r)) + ' |')
print('### Source for the same three commands')
table(['Language', 'Lines', 'Bytes', 'Tokens'], [(k, v['lines'], v['bytes'], v['tokens']) for k, v in sorted(source.items(), key=lambda p: p[1]['tokens'])])
for kind in ('check', 'build'):
    print('\n### Time to ' + kind + ' the summary command')
    rows = []
    for k, ns in sorted(samples[kind].items(), key=lambda p: statistics.median(p[1])):
        s = summary(ns); point, low, high = ratio(ns, samples[kind]['Tavi'])
        rows.append((k, format(s['median'] / 1e6, '.1f'), format(s['min'] / 1e6, '.1f'), format(s['spread'], '.1%'),
                     format(point, '.2f') + '× (' + format(low, '.2f') + ' to ' + format(high, '.2f') + ')', '' if k == 'Tavi' else describe(low, high)))
    table(['Toolchain', 'Median ms', 'Fastest ms', 'Spread', 'Tavi ratio (95% interval)', 'Result'], rows, 1)
print('\n### Executable size and peak memory on ' + str(len(data) // 1024 ** 2) + ' MiB of text')
table(['Implementation', 'Executable KiB', 'Peak memory MiB'], [(k, round(report['binary_bytes'][k] / 1024) if k in binaries else '', format(v / 1024 ** 2, '.1f')) for k, v in sorted(memory.items(), key=lambda p: p[1])])
d = report['diagnostics']
print('\n### Diagnostics\n\nRejected ' + str(d['rejected']) + ' of ' + str(d['total']) + ' broken programs. Reported the line of the mistake for '
      + str(d['right_line']) + ' of ' + str(d['located']) + '. Median ' + format(d['median_ns'] / 1e6, '.0f') + ' ms per check.')
table(['Mistake', 'Line', 'Reported', 'Message'], [(x['name'], x['expected_line'] or 'any', (str(x['line']) + ':' + str(x['column'])) if x['line'] else 'none', x['message'].replace('|', '\\|').replace('\n', ' ') or 'accepted') for x in cases], 1)
if max(report['load']) > report['cpus'] / 2: print('\n- Load average ' + str(round(max(report['load']), 1)) + ' on ' + str(report['cpus']) + ' CPUs. Rerun on an idle machine.')
for r in retries: print('- A process was retried after signal ' + str(r['signal']) + ': ' + r['command'])
