# Drive a Tavi app on the iOS simulator

A UI test that launches the app by its bundle id (world.pit.tavi) and types, taps and reads its page the way a person would.
ProbeTests.swift expects the task list from the Cookbook (17 / Make a page that responds): a field, an Add button and "N left".
Change the strings in it to drive another app.

```sh
tavi new app probe-app            # then put the task list in packages/shared/main.tavi
tavi sync probe-app
cd probe-app/apps/ios && xcodebuild -project Tavi.xcodeproj -scheme Tavi -sdk iphonesimulator \
  -derivedDataPath ../../../dd CODE_SIGNING_ALLOWED=NO build
xcrun simctl boot "iPhone 17 Pro"; xcrun simctl install booted ../../../dd/Build/Products/Debug-iphonesimulator/Tavi.app
cd scripts/apple-probe && xcodebuild test -project Probe.xcodeproj -scheme ProbeTests \
  -destination "platform=iOS Simulator,name=iPhone 17 Pro" -resultBundlePath ../../probe.xcresult
```

The same test drives the macOS app with -destination platform=macOS. Build apps/desktop/macos, register it once with
`/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister -f Tavi.app`, and allow UI
automation on that Mac once: `sudo automationmodetool enable-automationmode-without-authentication` and `sudo DevToolsSecurity -enable`.

If the test still stops at "Timed out while enabling automation mode", testmanagerd is holding an older request that waited for a
password: `pkill -9 -x testmanagerd` (it runs as you and starts again on its own), then run the test again.

The test runs in the session of the user who is logged in at that Mac and puts its window on that screen. Its screenshot is of the
app's window only.
