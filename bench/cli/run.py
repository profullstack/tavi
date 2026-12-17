"""Fresh process per sample, real stdin/stdout pipes, deterministic fixtures."""
from pathlib import Path as P
from time import perf_counter_ns
from statistics import median
import hashlib,json,os,platform,random,shutil,subprocess as sp
os.chdir(P(__file__).resolve().parents[2])
src=P('bench/cli');out=P('out/cli');out.mkdir(parents=True,exist_ok=True)
os.environ.update(DOTNET_CLI_TELEMETRY_OPTOUT='1',DOTNET_NOLOGO='1')
def run(*args):
    return sp.check_output(args,text=True).strip()
flags=['-O3','-march=native','-ffp-contract=off']
versions={k:run(k,'version' if k=='go' else '--version').splitlines()[0] for k in ('rustc','go','node','dotnet','gcc','g++','java','python3') if shutil.which(k)}
tools={'Python':['python3',src/'cli.py'],'Node.js':['node',src/'cli.mjs']}
if 'go' in versions:
    run('go','build','-o',out/'go',src/'cli.go');tools['Go']=[out/'go']
if 'rustc' in versions:
    run('rustc','-C','opt-level=3','-C','target-cpu=native',src/'cli.rs','-o',out/'rs');tools['Rust']=[out/'rs']
if 'dotnet' in versions:
    shutil.copy('bench/Comparison.csproj',out)
    shutil.copy(src/'Program.cs',out)
    run('dotnet','build',out/'Comparison.csproj','-c','Release','-o',out/'net')
    tools['.NET']=['dotnet',out/'net/Comparison.dll']
if 'java' in versions:
    (out/'Build.java').write_text('class Build { public static void main(String[] args) { System.exit(javax.tools.ToolProvider.getSystemJavaCompiler().run(null,null,null,args)); } }')
    run('java',out/'Build.java','-d',out,src/'Main.java')
    tools['Java']=['java','-cp',out,'Main']
cmds={}
for mode,what in enumerate(['summary','binary','logs']):
    d=out/what
    run('./tavi','build',src/(what+'.tavi'),'--out',d,'--native')
    cmds[what]={'Tavi':[d/'app'],**{k:v+[what] for k,v in tools.items()}}
    for name,flag in [('C',[]),('C++',['-DCPP']),('Tuned C',['-DTUNED'])]:
        run('g++' if name=='C++' else 'gcc',*flags,'-DTAVI_INPUT=1','-DCASE='+str(mode),*flag,'-Isrc','src/main.c',src/'cli.c','-o',d/name)
        cmds[what][name]=[d/name]
rng=random.Random(13025)
def repeat(line,limit):return line*(limit//len(line))
tiny='Ship it.\nTavi in Tokyo 東京 🚀\n'.encode()
multi=repeat('A café on Calle 8\n東京 駅\tبيت في المدينة\nOlá mundo 🚀\n'.encode(),1024**2)
logs=repeat(b''.join(('%d\t%s\t/api/v1/item/%d\n'%(i,'!failed' if i%37==0 else 'ok',rng.randrange(10**6))).encode() for i in range(4096)),8*1024**2)
payloads={'startup':('summary',tiny),'unicode':('summary',multi),'logs':('logs',logs),'binary':('binary',rng.randbytes(4*1024**2))}
cpu=next((l.split(':',1)[-1].strip() for l in open('/proc/cpuinfo') if l.startswith('model name')),platform.machine())
if hasattr(os,'sched_getaffinity'):os.sched_setaffinity(0,{min(os.sched_getaffinity(0))})
report=dict(cpu=cpu,platform=platform.system()+' '+platform.machine(),versions=versions,flags=flags,cases={},rounds=15,warmups=2)
tasks=[]
for key,(mode,data) in payloads.items():
    exp=([len(data.split()),len(data.decode()),data.count(b'\n')] if mode=='summary' else [data.count(bytes([b])) for b in ([0,127,255] if mode=='binary' else [10,9,33])])+[len(data)]
    report['cases'][key]=dict(mode=mode,bytes=len(data),sha256=hashlib.sha256(data).hexdigest(),expected=exp,samples={k:[] for k in cmds[mode]})
    for lang,cmd in cmds[mode].items():tasks.append((key,lang,cmd))
for i in range(-2,15):
    rng.shuffle(tasks)
    for key,lang,cmd in tasks:
        inp=payloads[key][1];case=report['cases'][key]
        start=perf_counter_ns()
        raw=sp.check_output(cmd,input=inp)
        ns=perf_counter_ns()-start
        if list(map(int,raw.split()))!=case['expected']:raise AssertionError((key,lang,raw,case['expected']))
        if i>=0:case['samples'][lang].append(ns)
    if i%4==0:print('completed round',i+1,flush=True)
for k,v in report['cases'].items():
    order=sorted(v['samples'],key=lambda name:median(v['samples'][name]))
    print(k,v['bytes'],'bytes, Tavi rank',order.index('Tavi')+1,'of',len(order),{lang:round(median(v['samples'][lang])/1e6,4) for lang in order})
P('out/cli-results.json').write_text(json.dumps(report,indent=2)+'\n')
