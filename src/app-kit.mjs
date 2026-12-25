import {readFileSync,writeFileSync,mkdirSync,cpSync,lstatSync,existsSync,rmSync} from 'node:fs'
import {basename,join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {native} from './native.mjs'
import {loadProgram} from './packages.mjs'
import {web,androidFields,extension,api,mcp,syncFull} from './platforms.mjs'
import {modules} from './modules.mjs'

const root=fileURLToPath(new URL('../',import.meta.url))
const read=name=>readFileSync(join(root,name),'utf8')
const version=JSON.parse(read('package.json')).version
// The app kit. desktop holds the plain GTK 3 build and the macOS project. kde, gnome and xfce each use
// their desktop's own toolkit: Qt 6 Widgets, GTK 4 with libadwaita, and GTK 3.
const targets=['cli','pwa','desktop','ios','android','kde','gnome','xfce','api','mcp']
// The Linux sessions: the name a launcher's OnlyShowIn and XDG_CURRENT_DESKTOP use, the template folder
// with the shell, its source file, the folder with build.sh and the launcher's menu categories.
const sessions={
  kde:{session:'KDE',template:'kde',shell:'app.cpp',build:'kde',categories:'Qt;KDE;Utility;'},
  gnome:{session:'GNOME',template:'gnome',shell:'app.c',build:'gnome',categories:'GNOME;GTK;Utility;'},
  xfce:{session:'XFCE',template:'desktop',shell:'app.c',build:'linux',categories:'XFCE;GTK;Utility;'}}
// A kit made before Tavi 0.3.8 has the GTK 3 shell in apps/kde/app.c. It still builds and syncs.
const shellFile=(dir,t)=>t+'/'+(existsSync(join(dir,'apps',t,sessions[t].shell))?sessions[t].shell:'app.c')
const slug=name=>name.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'')||'tavi'
// Starters outside the app kit. Each is created by name and synced the same way.
const extras=['extension','watch']
const known=[...targets,...extras]
const instructions={
  cli:'## CLI\n\n~~~sh\nsh apps/cli/build.sh\napps/cli/draft --sample\napps/cli/draft "Hello Tavi"\n~~~\n\nA C11 compiler builds a standalone executable. Without arguments it prompts for a line or reads stdin. The final number is the percentage.',
  pwa:'## PWA\n\n~~~sh\ntavi -m http-server 0 --directory apps/pwa\n~~~\n\nOpen the printed URL. The first visit downloads the Wasm program. Wait for Offline ready, then reload offline. Deploy the folder on HTTPS to enable installation. Run tavi sync after editing HTML, JS or icons to refresh the cache.',
  desktop:'## Desktop\n\nOn Linux with GTK 3 and a C11 compiler, run these commands.\n\n~~~sh\nsh apps/desktop/build.sh\napps/desktop/tavi-desktop\n~~~\n\nOn macOS 13+, open apps/desktop/macos/Tavi.xcodeproj in Xcode. Select My Mac and run.',
  ios:'## iOS\n\nOpen apps/ios/Tavi.xcodeproj in Xcode. Select an iOS 16+ simulator and run. For a device, select your team and a unique bundle identifier under Signing & Capabilities.',
  extension:'## Browser extension\n\nChrome and Edge: open chrome://extensions, turn on Developer mode, choose Load unpacked and select apps/extension. Firefox: open about:debugging, choose This Firefox, then Load Temporary Add-on and select apps/extension/manifest.json. Click the toolbar button to open the popup.\n\n~~~sh\n(cd apps/extension && zip -qr ../../extension.zip .)\n~~~\n\nUpload extension.zip to the Chrome Web Store, Edge Add-ons or addons.mozilla.org. The extension asks for no permissions and loads no remote code. Run tavi sync after edits and reload the extension.',
  watch:'## Watch\n\nApple Watch: open apps/watch/apple/Tavi.xcodeproj in Xcode 15 or newer, select a watchOS 10+ simulator and run. For a watch, select your team and a unique bundle identifier under Signing & Capabilities. The app runs without an iPhone app.\n\nWear OS, for Samsung Galaxy Watch, Google Pixel Watch and other Wear OS 3+ watches: open apps/watch/wear in Android Studio with JDK 17, SDK 35, NDK and CMake, then choose a Wear OS emulator or a watch.\n\n~~~sh\n(cd apps/watch/wear && ./gradlew :app:assembleDebug)\n~~~\n\nBoth apps take input by dictation, handwriting or the on-watch keyboard.',
  kde:'## KDE Plasma\n\n~~~sh\nsh apps/kde/build.sh\nsh apps/kde/install.sh\n~~~\n\nA Qt 6 Widgets app in C++. Plasma supplies its Breeze style, colors, icons and title bar. Building needs a C++ compiler, pkg-config and the Qt 6 base development files (qt6-base-dev on Debian and Ubuntu). HTML screens also need Qt WebEngine. install.sh puts the binary, a launcher shown only in KDE sessions and the icon under your home directory. Run it with --remove to undo.',
  gnome:'## GNOME\n\n~~~sh\nsh apps/gnome/build.sh\nsh apps/gnome/install.sh\n~~~\n\nA GTK 4 and libadwaita app in C, with a header bar and rows that follow the light or dark style. Building needs a C compiler, pkg-config and libadwaita 1.4 or newer (libadwaita-1-dev on Ubuntu 24.04 or later). HTML screens also need WebKitGTK 6.0. install.sh adds a launcher shown only in GNOME sessions. Run it with --remove to undo.',
  xfce:'## Xfce\n\n~~~sh\nsh apps/xfce/build.sh\nsh apps/xfce/install.sh\n~~~\n\nA GTK 3 app in C, the toolkit Xfce itself uses. Needs a C11 compiler and the GTK 3 runtime. install.sh adds a launcher shown only in Xfce sessions. Run it with --remove to undo.',
  api:'## API\n\n~~~sh\nnode apps/api/server.mjs\ncurl -s localhost:8080/run -H \'content-type: application/json\' -d \'{"input":"Hello Tavi"}\'\n~~~\n\nNode 22 or newer, no packages. POST /run takes JSON with an input string, or a text/plain body, and answers the printed results as JSON. GET /openapi.json describes it and GET /health answers a liveness check. It listens on 127.0.0.1:8080; set PORT and HOST to change that, and TAVI_API_CORS to an origin to allow a page elsewhere to call it. apps/api/Dockerfile builds a container (it sets HOST=0.0.0.0) for c0mpute apps or any Docker host.',
  mcp:'## MCP\n\n~~~sh\nclaude mcp add --transport stdio draft -- node "$PWD/apps/mcp/server.mjs"\n~~~\n\nNode 22 or newer, no packages. The server speaks MCP over stdio and offers a run tool that takes the input text and returns every printed result. Each tool declared with the mcp module is offered by its own name too. For other clients, copy the entry from apps/mcp/mcp.json. tavi sync rewrites that file with this folder\'s absolute path, so run it again after moving the project.',
  android:'## Android\n\nOpen apps/android in Android Studio with JDK 17, SDK 35, NDK and CMake. Sync Gradle and choose a device. With the SDK configured, build with the wrapper.\n\n~~~sh\n(cd apps/android && ./gradlew :app:assembleDebug)\n~~~\n\nThe first build downloads dependencies. Find the debug APK under apps/android/app/build/outputs/apk/debug. Change the application ID and configure signing for release.'
}
function guide(list){
  return ['# Draft · Tavi starter','Edit packages/shared/main.tavi to change the screen, sample and calculations. The ui module supports one input, two preset actions, metrics and progress bars. Each surface keeps its own local state.',
    '## Start here','Use Tavi 0.2.4 or newer. Run tavi upgrade if already installed. For a fresh installation, use the following command with Node.js 22.18+ and curl available.',
    '~~~sh\ncurl -fsSL https://tavi.pit.world/install.sh | sh\n~~~',
    'From the project root, refresh the platform files. Running the shared program directly requires a C11 compiler.',
    '~~~sh\ntavi sync\ntavi run packages/shared/main.tavi -- Hello Tavi\n~~~',
    'Check for 2 words, 10 characters, 10 bytes and 5 percent. Try the sample button for 12 words and Clear to reset.',
    ...list.map(t=>instructions[t]),'## Editing the project',
    'Commit the generated files so each target can build independently. Sync replaces kernel.c, kernel.h, config.h, Fields.java, app.json, app.wasm, openapi.json, mcp.json, app.webmanifest and sw.js where applicable. Edit the other platform files freely. Keep the targets list in tavi.json aligned with the project directories. Native builds need the corresponding SDKs. This kit contains source projects and an installable web app, with no signing credentials.'].join('\n\n')+'\n'
}
export async function createKit(type,dir){
  const lang=['js','ts'].includes(type)?type:null
  const list=lang||type==='charts'||type==='form'||type==='app'||type==='ui'?targets:[type]
  if(!list.every(t=>known.includes(t)))throw Error('Unknown starter')
  const ui=modules.find(m=>m.name==='ui')
  mkdirSync(dir)
  mkdirSync(join(dir,'packages/shared'),{recursive:true})
  const entry='packages/shared/main.'+(lang||'tavi')
  writeFileSync(join(dir,entry),lang?read('examples/device.'+lang):type==='charts'?modules.find(m=>m.name==='charts').example:type==='form'?ui.form:ui.example)
  const config={name:basename(dir),version:'0.1.0',dependencies:{ui:ui.version,...(type==='charts'?{charts:modules.find(m=>m.name==='charts').version}:{})},targets:list}
  if(lang){
    config.entry=entry
    config.dependencies.text=modules.find(m=>m.name==='text').version
    writeFileSync(join(dir,'packages/shared/tavi.d.ts'),read('src/tavi.d.ts'))
    writeFileSync(join(dir,'tsconfig.json'),JSON.stringify({compilerOptions:{target:'ESNext',module:'Preserve',allowJs:true,noEmit:true,strict:true},include:['packages/shared']},null,2)+'\n')
  }
  writeFileSync(join(dir,'tavi.json'),JSON.stringify(config,null,2)+'\n')
  writeFileSync(join(dir,'.gitignore'),'out/\n.tavi/\n.gradle/\n.idea/\n.cxx/\nbuild/\nlocal.properties\nxcuserdata/\napps/cli/draft\napps/desktop/tavi-desktop\napps/kde/*-kde\napps/gnome/*-gnome\napps/xfce/*-xfce\n')
  writeFileSync(join(dir,'README.md'),type==='charts'?read('templates/charts.md'):type==='form'?read('templates/form.md'):lang?['# Field notes · '+(lang==='ts'?'TypeScript':'JavaScript'),'Tavi 0.3.0 or later. Run these commands from the project root.','~~~sh','tavi run '+entry+' -- Hello Tavi','tavi sync','tavi -m http-server 0 -d apps/pwa','~~~','Edit '+entry+' and run tavi sync. Static tavi: imports select the portable compiler. Ordinary Node APIs and dynamic JS are unavailable in device code.','See https://tavi.pit.world/docs#javascript for the two execution modes.',...list.filter(t=>t!=='cli').map(t=>instructions[t]),'## CLI','sh apps/cli/build.sh && apps/cli/draft Hello Tavi'].join('\n\n')+'\n':guide(list))
  const copy=(template,name)=>cpSync(join(root,'templates',template),join(dir,'apps',name),{recursive:true})
  for(const t of list){
    if(t==='cli'){
      const dest=join(dir,'apps/cli')
      mkdirSync(dest,{recursive:true})
      writeFileSync(join(dest,'main.c'),'#include "config.h"\n'+read('src/main.c'))
      writeFileSync(join(dest,'build.sh'),'#!/bin/sh\nset -eu\ncd "$(dirname "$0")"\n# A full-language program compiles its engine here too, which takes about 20 seconds.\ncc -std=gnu11 -O3 -ffp-contract=off main.c kernel.c -lm -lpthread -o draft\n',{mode:0o755})
    }else copy(t==='ios'?'apple':t==='pwa'||t==='extension'?'web':sessions[t]?.template??t,t==='watch'?'watch/apple':t)
    if(sessions[t]){
      // One Linux session: its shell, plus a build script, launcher, installer and icon of its own.
      const dest=join(dir,'apps',t),{session,build,categories}=sessions[t],id=slug(basename(dir))+'-'+t
      const title=basename(dir).replace(/[-_]+/g,' ').replace(/^./,c=>c.toUpperCase())
      const fill=(file,from='linux')=>read('templates/'+from+'/'+file).replaceAll('__ID__',id).replaceAll('__SESSION__',session).replaceAll('__NAME__',title).replaceAll('__CATEGORIES__',categories)
      writeFileSync(join(dest,'build.sh'),fill('build.sh',build),{mode:0o755})
      writeFileSync(join(dest,'install.sh'),fill('install.sh'),{mode:0o755})
      writeFileSync(join(dest,id+'.desktop'),fill('app.desktop'))
      cpSync(join(root,'templates/web/icon.svg'),join(dest,'icon.svg'))
    }
    if(t==='extension'){
      // A popup sizes itself to its content, so give the page a width.
      const page=join(dir,'apps/extension/index.html')
      writeFileSync(page,readFileSync(page,'utf8').replace('</style>','html{width:380px}\n</style>').replace('<link rel="manifest" href="./app.webmanifest">',''))
    }
    if(t==='desktop')copy('apple','desktop/macos')
    if(t==='watch'){
      // Wear OS is the Android project marked as a standalone watch app with its own id.
      copy('android','watch/wear')
      const edit=(path,change)=>writeFileSync(join(dir,'apps/watch/wear',path),change(readFileSync(join(dir,'apps/watch/wear',path),'utf8')))
      edit('app/src/main/AndroidManifest.xml',xml=>xml
        // A watch app has no HTML screen, so it needs no network.
        .replace(/ <uses-permission android:name="android.permission.INTERNET"\/>\n/,'')
        .replace(' <application ',' <uses-feature android:name="android.hardware.type.watch"/>\n <application ')
        .replace('Theme.Material.Light.NoActionBar','Theme.DeviceDefault')
        .replace('  <activity ','  <meta-data android:name="com.google.android.wearable.standalone" android:value="true"/>\n  <activity '))
      edit('app/build.gradle',gradle=>gradle.replace("applicationId 'world.pit.tavi'","applicationId 'world.pit.tavi.watch'").replace('minSdk 26','minSdk 30'))
    }
  }
  await sync(dir)
  console.log('Created '+dir+'\nEdit '+entry+' and run tavi sync. See README.md for build commands.')
}
export async function sync(dir){
  dir=resolve(dir)
  const {targets:list,entry='packages/shared/main.tavi'}=JSON.parse(readFileSync(join(dir,'tavi.json'),'utf8'))
  if(!Array.isArray(list)||!list.length||!list.every(t=>known.includes(t)))throw Error('Expected a Tavi app kit with valid targets in tavi.json')
  if(!/^packages\/shared\/main\.(tavi|js|ts)$/.test(entry))throw Error('Invalid shared entry in tavi.json')
  const source=join(dir,entry)
  const {ir,full}=await loadProgram(source)
  // Check only paths we write. Projects may contain symlinks to external build tools.
  function check(path){
    let dest=dir
    for(const part of path.split('/')){
      dest=join(dest,part)
      const file=lstatSync(dest,{throwIfNoEntry:false})
      if(file&&(file.isSymbolicLink()||(!file.isDirectory()&&file.nlink>1)))throw Error('Refusing to overwrite linked path '+path)
    }
  }
  const engines=list.flatMap(t=>t==='desktop'?['desktop','desktop/macos']:t==='pwa'||t==='extension'||t==='api'||t==='mcp'?[]:t==='android'?['android/app/src/main']:t==='watch'?['watch/apple','watch/wear/app/src/main']:[t])
  for(const folder of engines)for(const name of ['kernel.c','kernel.h'])check('apps/'+folder+'/'+name)
  if(list.includes('cli'))check('apps/cli/config.h')
  if(list.includes('android'))check('apps/android/app/src/main/java/world/pit/tavi/Fields.java')
  if(list.includes('watch'))check('apps/watch/wear/app/src/main/java/world/pit/tavi/Fields.java')
  if(list.includes('pwa'))for(const name of ['app.wasm','app.json','app.webmanifest','sw.js'])check('apps/pwa/'+name)
  if(list.includes('api'))for(const name of ['app.wasm','app.json','openapi.json'])check('apps/api/'+name)
  if(list.includes('mcp'))for(const name of ['app.wasm','app.json','mcp.json'])check('apps/mcp/'+name)
  if(ir?.ui.charts){
    if(list.includes('pwa'))for(const name of ['charts.js','chart-view.mjs'])check('apps/pwa/'+name)
    for(const [target,path,token] of [['pwa','pwa/view.js','mountCharts'],['desktop','desktop/app.c','tavi_charts'],...Object.keys(sessions).filter(t=>list.includes(t)).map(t=>[t,shellFile(dir,t),'tavi_charts']),['desktop','desktop/macos/App.swift','NativePlot'],['ios','ios/App.swift','NativePlot'],['android','android/app/src/main/bridge.c','layoutChart'],['cli','cli/main.c','TAVI_CHARTS']]){
      if(list.includes(target)&&!readFileSync(join(dir,'apps',path),'utf8').includes(token))
        throw Error('Older shell in apps/'+path+'. Run tavi new charts in a fresh folder and copy your shared program there.')
    }
  }
  if(ir?.ui.page){
    for(const [target,path,token] of [['pwa','pwa/view.js','ui?.page'],['desktop','desktop/app.c','tavi_html'],...Object.keys(sessions).filter(t=>list.includes(t)).map(t=>[t,shellFile(dir,t),'tavi_html']),['desktop','desktop/macos/App.swift','HTMLScreen'],['ios','ios/App.swift','HTMLScreen'],['android','android/app/src/main/java/world/pit/tavi/MainActivity.java','Fields.page'],['cli','cli/main.c','TAVI_HTML']]){
      if(list.includes(target)&&!readFileSync(join(dir,'apps',path),'utf8').includes(token))
        throw Error('Older shell in apps/'+path+'. Run tavi new form in a fresh folder and copy your shared program there.')
    }
  }
  if(list.includes('extension'))for(const name of ['app.wasm','app.json','manifest.json'])check('apps/extension/'+name)
  if(full){
    if(list.includes('cli'))for(const name of ['quickjs-amalgam.c','quickjs.h','quickjs-libc.h','QUICKJS-LICENSE','engine.c'])check('apps/cli/'+name)
    for(const t of ['pwa','extension'])if(list.includes(t))check('apps/'+t+'/app.mjs')
    for(const t of ['api','mcp'])if(list.includes(t))check('apps/'+t+'/program.mjs')
    const kit=JSON.parse(readFileSync(join(dir,'tavi.json'),'utf8'))
    syncFull(dir,list,full,await import('./full/build.mjs'),{version:kit.version??'0.1.0',name:kit.name??basename(dir)})
    console.log('Synced '+list.join(', '))
    return
  }
  // Parts of a full-language program that this one no longer needs.
  for(const name of ['cli/quickjs-amalgam.c','cli/quickjs.h','cli/quickjs-libc.h','cli/QUICKJS-LICENSE','cli/engine.c','api/program.mjs','mcp/program.mjs'])if(list.includes(name.split('/')[0]))rmSync(join(dir,'apps',name),{force:true})
  const code=native(ir)
  for(const folder of engines){
    const dest=join(dir,'apps',folder)
    writeFileSync(join(dest,'kernel.c'),code)
    writeFileSync(join(dest,'kernel.h'),read('src/kernel.h'))
    if(folder==='cli'){
      const flags={CHARTS:+!!ir.ui.charts,HTML:+!!ir.ui.page,VERSION:JSON.stringify(version),CLI:+!!ir.cli,TEXT:+(ir.input==='string'),INPUT:+!!ir.input}
      writeFileSync(join(dest,'config.h'),Object.entries(flags).map(([k,v])=>'#define TAVI_'+k+' '+v+'\n').join(''))
    }
    if(folder.endsWith('app/src/main'))androidFields(dest,ir)
  }
  if(list.includes('pwa'))web(join(dir,'apps/pwa'),ir,source,false)
  if(list.includes('api')){
    const kit=JSON.parse(readFileSync(join(dir,'tavi.json'),'utf8'))
    api(join(dir,'apps/api'),ir,source,kit.version??'0.1.0',kit.name??basename(dir))
  }
  if(list.includes('mcp')){
    const kit=JSON.parse(readFileSync(join(dir,'tavi.json'),'utf8'))
    mcp(join(dir,'apps/mcp'),ir,source,kit.version??'0.1.0',kit.name??basename(dir))
  }
  if(list.includes('extension'))extension(join(dir,'apps/extension'),ir,source,JSON.parse(readFileSync(join(dir,'tavi.json'),'utf8')).version??'0.1.0')
  console.log('Synced '+list.join(', '))
}
