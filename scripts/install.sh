#!/bin/sh
# Tavi user install. The release build pins the archive digest here.
set -eu
install_tavi() (
  umask 077
  : "${HOME:?Set HOME to your home directory}"
  for tool in curl tar node mktemp; do
    command -v "$tool" >/dev/null 2>&1 || { echo "Tavi needs $tool. Install it and retry." >&2; exit 1; }
  done
  node -e 'const [major,minor]=process.versions.node.split(".").map(Number);if(major<22||(major===22&&minor<18)){console.error("Tavi needs Node.js 22.18 or newer.");process.exit(1)}'
  sha='__TAVI_SHA256__'
  command_name=tavi
  channel=
  base="$HOME/.local/share/$command_name"
  bin="$HOME/.local/bin"
  dest="$base/$sha"
  mkdir -p "$base" "$bin"
  stage=$(mktemp -d "$base/.install.XXXXXXXX")
  trap 'rm -rf "$stage"' EXIT
  trap 'exit 1' HUP INT TERM
  if [ ! -d "$dest" ]; then
    echo 'Downloading Tavi…'
    curl -fsSL --proto '=https' --proto-redir '=https' --retry 2 --max-time 120 \
      "https://tavi.pit.world/${channel}tavi-cli.tar.gz?v=$sha" -o "$stage/cli.tar.gz"
    node -e '
      const fs=require("node:fs"), crypto=require("node:crypto")
      const actual=crypto.createHash("sha256").update(fs.readFileSync(process.argv[1])).digest("hex")
      if(actual!==process.argv[2]){console.error("Tavi archive checksum failed. Installation stopped.");process.exit(1)}
    ' "$stage/cli.tar.gz" "$sha"
    tar -xzf "$stage/cli.tar.gz" -C "$stage"
    "$stage/tavi/tavi" demo >/dev/null
    node -e 'require("node:fs").renameSync(process.argv[1],process.argv[2])' "$stage/tavi" "$dest"
  fi
  node -e '
    const fs=require("node:fs"),path=require("node:path")
    const [dir,cmd]=process.argv.slice(1)
    const read=folder=>JSON.parse(fs.readFileSync(path.join(folder,"package.json"),"utf8")).version
    const version=read(dir)
    const parts=v=>{
      const match=/^(\d+)\.(\d+)\.(\d+)(?:-dev\.(\d+))?$/.exec(v)
      if(!match)throw Error("Invalid Tavi version")
      return [...match.slice(1,4).map(Number),Number(match[4]??Infinity)]
    }
    const next=parts(version)
    const installed=[process.env.TAVI_CURRENT_VERSION]
    if(fs.existsSync(cmd)&&fs.lstatSync(cmd).isSymbolicLink()){
      const old=path.dirname(fs.realpathSync(cmd))
      if(path.dirname(old)===path.dirname(dir))installed.push(read(old))
    }
    for(const previous of installed.filter(Boolean)){
      const old=parts(previous)
      const i=next.findIndex((v,j)=>v!==old[j])
      if(i>=0 && next[i]<old[i]){
        console.error("Refusing to downgrade Tavi "+previous+" to "+version+". Retry when the release is available.")
        process.exit(1)
      }
    }
  ' "$dest" "$bin/$command_name"
  "$dest/tavi" --version
  "$dest/tavi" demo
  node -e '
    const fs=require("node:fs"),path=require("node:path")
    const [base,bin,dest,commandName]=process.argv.slice(1)
    const target=path.join(bin,commandName),link=path.join(dest,"tavi")
    const old=fs.lstatSync(target,{throwIfNoEntry:false})
    if(old){
      const prev=old.isSymbolicLink()?fs.readlinkSync(target):""
      if(!/^[a-f0-9]{64}\/tavi$/.test(path.relative(base,prev))){
        console.error("Existing command left untouched: "+target);process.exit(1)
      }
      if(prev===link)process.exit(0)
      const tmp=target+".new-"+process.pid
      fs.symlinkSync(link,tmp)
      try{fs.renameSync(tmp,target)}finally{fs.rmSync(tmp,{force:true})}
    }else fs.symlinkSync(link,target)
  ' "$base" "$bin" "$dest" "$command_name"
  echo "Installed $bin/$command_name"
  if [ "$(command -v "$command_name" || true)" != "$bin/$command_name" ]; then
    echo "To use $command_name in this shell, run:"
    echo 'export PATH="$HOME/.local/bin:$PATH"'
  fi
)
install_tavi
