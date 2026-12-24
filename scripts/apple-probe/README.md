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

The same test can drive the macOS app with -destination platform=macOS, once the Mac allows UI automation:
run `sudo automationmodetool enable-automationmode-without-authentication` there, or start the test once at the Mac and approve it.
