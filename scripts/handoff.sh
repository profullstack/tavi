#!/bin/sh
# Create a private, local patch handoff. No upload, commit or checkout changes.
tavi_handoff() (
  set -eu
  umask 077
  python3 - "$@" <<'PY'
import pathlib, re, subprocess, sys, tempfile, zipfile
from pathlib import Path
if len(sys.argv)>2:
    sys.exit("Usage: sh handoff.sh [project-directory]")
root=Path(sys.argv[1] if len(sys.argv)>1 else ".").resolve()
if len(sys.argv)==1 and root.name!="tavi-bench-robust":
    for path in (Path.home()/"src/profullstack/tavi-bench-robust",Path("/home/anthony/src/profullstack/tavi-bench-robust")):
        if path.is_dir():
            root=path.resolve()
            break
if not root.is_dir():sys.exit("Project directory not found")
print("Checking",root)
files=[] if root in [Path.home(),Path("/"),Path("/tmp")] else sorted(
    p for p in root.rglob("0*.patch")
    if p.is_file() and not p.is_symlink() and not set(p.relative_to(root).parts)&{".git","node_modules","out"})
def git(*args):
    return subprocess.check_output(["git","-C",str(root),*args])
if len(files)==8 and len({p.name for p in files})==8:
    target=Path(tempfile.mkdtemp(prefix="tavi-"))/"tavi-0.2.9-patches.zip"
    with zipfile.ZipFile(target,"w",zipfile.ZIP_DEFLATED) as archive:
        for p in files:
            print(p.name)
            archive.write(p,p.name)
else:
    print("Found",len(files),"patch files. Checking Git history.")
    base="58ce566179c2fc9c21d3f592fa915e25cfa1709c"
    try:
        git("merge-base","--is-ancestor",base,"HEAD")
        changes=base+"..HEAD"
        log=git("log","--oneline",changes).decode(errors="replace")
        print(log)
        if len(log.splitlines())!=8 or git("rev-list","--merges",changes):
            sys.exit("Expected exactly eight linear commits after 0.2.8. No archive created.")
        if git("status","--porcelain"):
            print("Only committed changes will be included.")
        data=git("format-patch","--stdout","--binary",changes)
        if len(re.findall(rb"(?m)^From [0-9a-f]{40} Mon Sep 17 00:00:00 2001$",data))!=8:
            sys.exit("Could not export all eight patches.")
    except (FileNotFoundError,subprocess.CalledProcessError):
        sys.exit("Cannot find the Tavi 0.2.8 base in this checkout. Run in the project folder on dev2.")
    target=Path(tempfile.mkdtemp(prefix="tavi-"))/"tavi-changes.mbox"
    target.write_bytes(data)
print("Local only. Review before sharing.")
print(target)
PY
)
tavi_handoff "$@"
