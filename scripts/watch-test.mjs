// The watch starter: an Apple Watch app and a Wear OS app that share one program.
// Compiling them needs Xcode and the Android SDK, so this checks what tavi generates.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {tmpdir} from 'node:os'
const bin=resolve('tavi'),dir=mkdtempSync(join(tmpdir(),'tavi-watch-'))
const tavi=(...args)=>execFileSync(bin,args,{cwd:dir,encoding:'utf8',stdio:'pipe',timeout:30000})
try{
  tavi('new','watch','pace')
  const read=name=>readFileSync(join(dir,'pace/apps/watch',name),'utf8')
  assert.deepEqual(JSON.parse(readFileSync(join(dir,'pace/tavi.json'),'utf8')).targets,['watch'])
  // Apple Watch: a watch-only app target that compiles the shared kernel.
  const project=read('apple/Tavi.xcodeproj/project.pbxproj')
  for(const setting of ['SDKROOT = watchos','SUPPORTED_PLATFORMS = "watchos watchsimulator"','TARGETED_DEVICE_FAMILY = 4','WATCHOS_DEPLOYMENT_TARGET = 10.0',
    'INFOPLIST_KEY_WKApplication = YES','INFOPLIST_KEY_WKWatchOnly = YES','PRODUCT_BUNDLE_IDENTIFIER = world.pit.tavi.watch','SWIFT_OBJC_BRIDGING_HEADER = kernel.h'])
    assert.equal(project.split(setting).length,3,setting)
  assert.ok(!/IPHONEOS|MACOSX|iphoneos/.test(project))
  const swift=read('apple/App.swift')
  assert.ok(swift.includes('TextField(')&&!swift.includes('TextEditor'),'watchOS has no TextEditor')
  for(const call of swift.match(/tavi_\w+/g))assert.ok(read('apple/kernel.h').includes(call),call)
  // Wear OS: the Android project marked as a standalone watch app with its own id.
  const manifest=read('wear/app/src/main/AndroidManifest.xml')
  assert.match(manifest,/<uses-feature android:name="android\.hardware\.type\.watch"\/>\s*<application/)
  assert.match(manifest,/com\.google\.android\.wearable\.standalone" android:value="true"/)
  const gradle=read('wear/app/build.gradle')
  assert.ok(gradle.includes("applicationId 'world.pit.tavi.watch'")&&gradle.includes('minSdk 30')&&gradle.includes("namespace 'world.pit.tavi'"))
  for(const name of ['gradlew','settings.gradle','app/src/main/CMakeLists.txt','app/src/main/java/world/pit/tavi/MainActivity.java'])assert.ok(existsSync(join(dir,'pace/apps/watch/wear',name)),name)
  // Both apps get the same generated program, and sync refreshes both.
  assert.equal(read('apple/kernel.c'),read('wear/app/src/main/kernel.c'))
  const source=join(dir,'pace/packages/shared/main.tavi'),before=read('apple/kernel.c')
  writeFileSync(source,readFileSync(source,'utf8').replace(/screen\("[^"]*"/,'screen("Pace"'))
  assert.match(tavi('sync','pace'),/Synced watch/)
  assert.notEqual(read('apple/kernel.c'),before)
  assert.equal(read('apple/kernel.c'),read('wear/app/src/main/kernel.c'))
  assert.ok(read('wear/app/src/main/java/world/pit/tavi/Fields.java').includes('"Pace"'))
  assert.match(readFileSync(join(dir,'pace/README.md'),'utf8'),/## Watch/)
  console.log('PASS • watch starter, Apple Watch project, Wear OS project, shared kernel and sync')
}finally{rmSync(dir,{recursive:true,force:true})}
