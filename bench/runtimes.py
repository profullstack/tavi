"""Run exactly the same JavaScript on each available runtime."""
import os
import subprocess as sp
from pathlib import Path

def javascript(versions, script, *, access=None, network=False):
    os.environ['DENO_NO_UPDATE_CHECK']='1'
    cmds={}
    for key, name in [('node','Node.js'),('bun','Bun'),('deno','Deno')]:
        try:
            version=sp.check_output([key,'--version'],text=True,stderr=sp.DEVNULL,timeout=10).strip().splitlines()[0]
        except (OSError, IndexError, sp.SubprocessError):
            if key=='node':raise
            print('Skipping '+name+' (runtime unavailable)',flush=True)
            continue
        versions[key]=version
        cmd=[key] if key=='node' else [key,'run']
        if key=='deno':
            if access is not None:cmd.append('--allow-read='+str(Path(access).resolve()))
            if network:cmd.append('--allow-net=127.0.0.1')
        cmds[name]=[*cmd,script]
    return cmds
