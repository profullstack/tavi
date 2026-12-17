import sys,time
data=open(sys.argv[1],'rb').read()
for _ in range(14):
    start=time.perf_counter_ns()
    result=data.count(b'\n') if sys.argv[2]=='count' else len(data.split())
    elapsed=time.perf_counter_ns()-start
    print(result,elapsed)
