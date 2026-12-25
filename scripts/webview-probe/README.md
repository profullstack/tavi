# Check files, links and network in the native shells

main.tavi is a page that opens files, saves them (one of 50 MB, one with a path in its name), follows links and writes down
what the web view can do: its origin, localStorage, IndexedDB, WebAssembly and fetch. Save report writes that list to a file.

```sh
tavi new app probe-app
cp main.tavi probe-app/packages/shared/main.tavi && tavi sync probe-app
```

- GNOME, KDE and Xfce: build the app, start it under Xvfb with a window manager and press the buttons with xdotool. They are
  50 pixels apart. Compare the SHA-256 of the saved files: big.bin is
  4a3b24acc71b306e7625322b8a03071ebd3fe4da0fc6851b8cca1ae4d6fe9db2. A launcher for x-scheme-handler/https (or $BROWSER for KDE) that
  writes down its argument shows which addresses leave the app.
- iOS and macOS: put FileTests.swift in place of ../apple-probe/ProbeTests/ProbeTests.swift and follow the steps there. On macOS
  first run `defaults write world.pit.tavi NSNavLastRootDirectory /some/empty/folder`, where the test saves its files.
- Android: install the debug APK on an emulator, push two PDF files to /sdcard/Download and press the buttons with
  `adb shell input tap`. `adb shell sha256sum` checks the saved files.

The request to tavi.pit.world/modules.json fails unless that server sends Access-Control-Allow-Origin. The one to jsDelivr, which
does, answers 200.
