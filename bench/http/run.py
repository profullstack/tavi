"""Compare tavi -m http-server with Node.js, Bun, Deno, Fastify, nginx and Caddy on static files.

    python3 bench/http/run.py       writes out/http-results.json

Every server serves the same folder on loopback with request logs off and one
worker: nginx runs one worker process and Caddy runs with GOMAXPROCS=1, to match
the single thread of the JS servers. A server that is not installed is
skipped. Fastify is installed into out/http with npm. The load client is
bench/http/load.mjs, one Node process on the same machine, so very fast servers
can be limited by the client. Compare ratios, not absolute numbers.
"""
from pathlib import Path as P
import json, os, platform, random, shutil, socket, statistics, subprocess as sp, sys, time
os.chdir(P(__file__).resolve().parents[2])
sys.path.insert(0, 'bench')
from runtimes import javascript
from stats import summary, ratio, describe
out = P('out/http').resolve(); shutil.rmtree(out, ignore_errors=True); root = out / 'site'; root.mkdir(parents=True)
rounds = int(os.environ.get('TAVI_BENCH_ROUNDS', '5'))
connections, seconds = 32, 2
rng = random.Random(8080)
(root / 'index.html').write_text('<!doctype html><title>Tavi</title><p>' + 'Readable code, native binaries. ' * 30 + '</p>\n')
(root / 'large.bin').write_bytes(rng.randbytes(1024 ** 2))
cases = {'small file': ('/index.html', '200', (root / 'index.html').stat().st_size), 'large file': ('/large.bin', '200', 1024 ** 2), 'missing file': ('/missing.html', '404', -1)}

def probe(*cmd):
    try: return (sp.run(cmd, capture_output=True, text=True, timeout=30).stdout + '').strip().splitlines()[0]
    except (OSError, IndexError, sp.TimeoutExpired): return None
def free_port():
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0)); return s.getsockname()[1]

versions = {'node': probe('node', '--version'), 'tavi': probe('./tavi', '--version')}
servers = {'Tavi': lambda port: ['./tavi', '-m', 'http-server', str(port), '-d', str(root), '--quiet']}
skipped = {}
for name, command in javascript(versions,'bench/http/runtime.mjs',access=root,network=True).items():
    servers[name] = lambda port, cmd=command: [*cmd,str(port),str(root)]
for name in ('Bun','Deno'):
    if name not in servers: skipped[name]='runtime unavailable'
install = sp.run(['npm', 'install', '--prefix', str(out), '--no-audit', '--no-fund', '--silent', 'fastify', '@fastify/static'], capture_output=True, text=True) if os.environ.get('TAVI_OFFLINE')!='1' and shutil.which('npm') else None
if install and not install.returncode:
    shutil.copy('bench/http/fastify.mjs', out)
    for name in ('fastify', '@fastify/static'):
        versions[name] = json.loads((out / 'node_modules' / name / 'package.json').read_text())['version']
    servers['Fastify'] = lambda port: ['node', str(out / 'fastify.mjs'), str(port), str(root)]
else: skipped['Fastify'] = 'offline' if os.environ.get('TAVI_OFFLINE')=='1' else 'npm install failed' if install else 'npm not found'
nginx = shutil.which('nginx') or next((p for p in ('/usr/sbin/nginx', '/usr/local/sbin/nginx') if os.path.exists(p)), None)
if nginx:
    versions['nginx'] = sp.run([nginx, '-v'], capture_output=True, text=True).stderr.strip()
    def nginx_command(port):
        temp = ''.join('%s_temp_path %s/%s;' % (k, out, k) for k in ('client_body', 'proxy', 'fastcgi', 'uwsgi', 'scgi'))
        (out / 'nginx.conf').write_text('daemon off; worker_processes 1; pid %s/nginx.pid; error_log %s/nginx-error.log; events { worker_connections 1024; }\n'
            'http { access_log off; sendfile on; %s types { text/html html; application/octet-stream bin; }\n'
            '  server { listen 127.0.0.1:%d; root %s; } }\n' % (out, out, temp, port, root))
        return [nginx, '-p', str(out), '-e', str(out / 'nginx-error.log'), '-c', str(out / 'nginx.conf')]
    servers['nginx'] = nginx_command
else: skipped['nginx'] = 'nginx not found'
if shutil.which('caddy'):
    versions['caddy'] = probe('caddy', 'version')
    servers['Caddy'] = lambda port: ['caddy', 'file-server', '--root', str(root), '--listen', '127.0.0.1:' + str(port)]
else: skipped['Caddy'] = 'caddy not found'

def load(port, case, duration):
    path, status, size = cases[case]
    r = sp.run(['node', 'bench/http/load.mjs', str(port), path, str(connections), str(duration), status, str(size)], capture_output=True, text=True)
    if r.returncode: raise RuntimeError(case + ': ' + r.stderr.strip())
    return json.loads(r.stdout)

cpu = next((l.split(':', 1)[-1].strip() for l in open('/proc/cpuinfo') if l.startswith('model name')), platform.machine())
report = dict(cpu=cpu, platform=platform.system() + ' ' + platform.machine(), cpus=os.cpu_count(), load=[os.getloadavg()[0]], versions=versions,
              skipped=skipped, rounds=rounds, connections=connections, seconds=seconds, cases={k: dict(path=v[0], status=v[1], bytes=v[2], samples={}, latency={}) for k, v in cases.items()})
running = {}
try:
    for name, command in servers.items():
        port = free_port()
        process = sp.Popen(command(port), stdout=sp.DEVNULL, stderr=sp.DEVNULL, env={**os.environ, 'GOMAXPROCS': '1'})
        for _ in range(100):
            try: socket.create_connection(('127.0.0.1', port), timeout=.2).close(); break
            except OSError: time.sleep(.1)
        else:
            process.kill(); skipped[name] = 'did not start'; continue
        running[name] = (process, port)
        for case in cases: load(port, case, 1)
    # Interleave servers in a new random order each round so drift in machine load is shared.
    tasks = [(name, case) for name in running for case in cases]
    for _ in range(rounds):
        rng.shuffle(tasks)
        for name, case in tasks:
            r = load(running[name][1], case, seconds)
            report['cases'][case]['samples'].setdefault(name, []).append(r['rps'])
            report['cases'][case]['latency'].setdefault(name, []).append([r['p50_ms'], r['p99_ms']])
finally:
    for process, _ in running.values(): process.terminate()
    for process, _ in running.values(): process.wait(timeout=10)
report['load'].append(os.getloadavg()[0])
P('out/http-results.json').write_text(json.dumps(report, indent=2) + '\n')
for case, row in report['cases'].items():
    print('\n### ' + case + ' (' + row['path'] + ', ' + str(connections) + ' connections)\n\n| Server | Requests/s | Spread | p50 ms | p99 ms | Tavi ratio (95% interval) | Result |\n| --- | ---: | ---: | ---: | ---: | ---: | --- |')
    for name, rps in sorted(row['samples'].items(), key=lambda p: -statistics.median(p[1])):
        s = summary(rps); point, low, high = ratio(row['samples']['Tavi'], rps)
        p50, p99 = (statistics.median(x[i] for x in row['latency'][name]) for i in (0, 1))
        print('| ' + ' | '.join([name, format(s['median'], ',.0f'), format(s['spread'], '.1%'), format(p50, '.2f'), format(p99, '.2f'),
              format(point, '.2f') + '× (' + format(low, '.2f') + ' to ' + format(high, '.2f') + ')', '' if name == 'Tavi' else describe(low, high)]) + ' |')
print()
for name, why in skipped.items(): print('- ' + name + ' skipped: ' + why + '.')
if max(report['load']) > report['cpus'] / 2: print('- Load average ' + str(round(max(report['load']), 1)) + ' on ' + str(report['cpus']) + ' CPUs. Rerun on an idle machine.')
