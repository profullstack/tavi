import sys
d=sys.stdin.buffer.read()
task=sys.argv[1]
if task=='summary':v=[len(d.split()),len(d.decode('utf-8')),d.count(b'\n')]
else:v=[d.count(bytes([b])) for b in ((0,127,255) if task=='binary' else (10,9,33))]
print(*v,len(d),sep='\n')
