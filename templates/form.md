# Workshop signup

Use Tavi 0.2.7 or newer. Edit packages/shared/main.tavi, run tavi sync from this directory, and open the printed URL after starting the server.

~~~sh
tavi sync
tavi -m http-server 0 -d apps/pwa
~~~

Required fields, email format and the seat range use browser validation. Review signup displays named fields as JSON locally. Reset clears the report. To connect to a backend, give form an explicit action and method. Validate again on the server. Use HTTPS and add platform network permissions as needed. Use the PWA for file uploads. Embedded views depend on platform support.

## Targets

- The PWA runs in your browser. Serve it over HTTPS or localhost for offline use.
- On Linux, install GTK 3 and WebKitGTK 4.1, then run sh apps/desktop/build.sh and apps/desktop/tavi-desktop.
- Open apps/ios/Tavi.xcodeproj or apps/desktop/macos/Tavi.xcodeproj in Xcode and choose your signing team. These projects use WKWebView.
- Open apps/android in Android Studio with SDK 35, JDK 17, CMake and the NDK. This project uses Android WebView.
- Compile with sh apps/cli/build.sh and write a standalone HTML file with apps/cli/draft > workshop.html. This binary emits HTML on stdout. Open the file in a browser to fill it in.

See https://tavi.pit.world/docs#forms for controls, attributes and submission.
