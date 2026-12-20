"""Build once, time only the scan, validate every sample. Run from repository root."""
from pathlib import Path
from runtimes import javascript
import os, subprocess as sp, statistics, random, hashlib, json, platform, shutil
os.chdir(Path(__file__).resolve().parents[1])
D=Path('out/bench')
D.mkdir(exist_ok=True,parents=True)
os.environ.update(DOTNET_CLI_TELEMETRY_OPTOUT='1',DOTNET_NOLOGO='1',DOTNET_TieredCompilation='0')
retries=[]
def run(*args,tries=1):
    # A sample killed by a signal (an out-of-memory guard, say) is retried and recorded. Wrong output never is.
    for left in range(tries,0,-1):
        try:return sp.check_output(args,text=True,stderr=sp.STDOUT).strip()
        except sp.CalledProcessError as e:
            if e.returncode>=0 or left==1:raise
            retries.append(dict(command=' '.join(map(str,args)),signal=-e.returncode))
def version(*args):
    try:return run(*args).splitlines()[0]
    except Exception:return None
versions={k:v for k,v in ((k,version(k,flag)) for k,flag in [('gcc','--version'),('g++','--version'),('python3','--version'),('java','-version'),('rustc','--version'),('go','version'),('dotnet','--version')]) if v}
if 'go' in versions and not versions['go'].startswith('go version'): del versions['go']

flags=['-O3','-march=native','-ffp-contract=off']
programs={}
if 'rustc' in versions:
    run('rustc','-C','opt-level=3','-C','target-cpu=native','bench/run.rs','-o',D/'rust')
    programs['Rust']=[D/'rust']
if 'go' in versions:
    run('go','build','-o',D/'go','bench/run.go')
    programs['Go']=[D/'go']
if 'dotnet' in versions and int(versions['dotnet'].split('.')[0])>=10:
    shutil.copy('bench/Comparison.csproj',D)
    shutil.copy('bench/Program.cs',D)
    run('dotnet','build',D/'Comparison.csproj','-c','Release','-o',D/'net')
    programs['.NET']=['dotnet',D/'net/Comparison.dll']
if 'java' in versions: programs['Java']=['java','bench/Run.java']
programs.update(javascript(versions,'bench/run.mjs',access=D/'input'))
print(versions,flush=True)
programs['Python']=['python3','bench/py.py']
tasks=[]
for kind in ('count','words'):
    src=D/kind
    run('./tavi','build','examples/'+kind+'.tavi','--out',src,'--native')
    for k,compiler,defines in [('Tavi','gcc',['-DTAVI','-I',src,src/'kernel.c']),('C','gcc',[]),('C++','g++',['-DCPP']),('Tuned C','gcc',['-DTUNED'])]:
        if kind=='words' and k=='Tuned C' and 'avx512bw' not in Path('/proc/cpuinfo').read_text():continue
        if compiler not in versions:continue
        if k=='Tuned C' and 'avx2' not in Path('/proc/cpuinfo').read_text():continue
        exe=src/k
        run(compiler,*flags,*defines,*(['-DWORDS'] if kind=='words' else []),'bench/native.c','-o',exe)
        tasks.append((kind,k,[exe]))
    for k,cmd in programs.items():tasks.append((kind,k,cmd))
# Fixed English-like text with irregular whitespace. Same exact file for every runtime.
rng=random.Random(7907)
lines=[b' '.join(rng.choices(b'hello file tavi red the dog server run fast green input test delta data'.split(),k=rng.randrange(4,26)))+b'\n' for _ in range(4096)]
data=(b''.join(lines)*64)[:8*1024*1024]
(D/'input').write_bytes(data)
refs={'count':data.count(b'\n'),'words':len(data.split())}
cpu=next((l.split(':',1)[-1].strip() for l in open('/proc/cpuinfo') if l.startswith('model name')),platform.machine())
if hasattr(os,'sched_getaffinity'):
    os.sched_setaffinity(0,{min(os.sched_getaffinity(0))})
rounds=int(os.environ.get('TAVI_BENCH_ROUNDS','10'))
result=dict(rounds=rounds,warmups=5,per_round=9,cpus=os.cpu_count(),load=[os.getloadavg()[0]],retries=retries,cpu=cpu,platform=platform.system()+' '+platform.machine(),versions=versions,flags=flags,bytes=len(data),sha256=hashlib.sha256(data).hexdigest(),expected=refs,samples={k:{} for k in refs})
for round_id in range(rounds):
    rng.shuffle(tasks)
    for kind,k,cmd in tasks:
        rows=[tuple(map(int,line.split())) for line in run(*cmd,D/'input',kind,tries=3).splitlines()]
        if len(rows)!=14 or not all(v==refs[kind] and ns>0 for v,ns in rows):raise ValueError((kind,k,rows))
        result['samples'][kind].setdefault(k,[]).extend(ns for v,ns in rows[5:])
        if not round_id: print(kind,k,statistics.median(ns for _,ns in rows[5:]),flush=True)
for kind,entries in result['samples'].items():
    print(kind)
    for k,a in sorted(entries.items(),key=lambda p:statistics.median(p[1])):
        print(k,round(statistics.median(a)/1e6,4),'ms',round(statistics.median(a)/statistics.median(entries['Tavi']),3),'x')
result['load'].append(os.getloadavg()[0])
Path('out/results.json').write_text(json.dumps(result,indent=2)+'\n')
