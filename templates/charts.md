# Charts for Tavi 0.2.8

Edit packages/shared/main.tavi and run tavi sync. The charts package is bundled. Use the same Tavi source on all targets.

- Browser — run tavi -m http-server 0 -d apps/pwa and open the printed address. The PWA caches @profullstack/charts locally.
- Terminal — run sh apps/cli/build.sh and then apps/cli/draft. It prints the values and a compact plot.
- Linux — install GTK 3 and Cairo, run sh apps/desktop/build.sh, then apps/desktop/tavi-desktop.
- Apple — open apps/ios/Tavi.xcodeproj or apps/desktop/macos/Tavi.xcodeproj in Xcode. Choose a target and a signing team.
- Android — open apps/android in Android Studio with SDK 35, JDK 17, NDK and CMake.

The native screens use a shared C layout routine with SwiftUI Canvas, Android Canvas or Cairo. Edit native shell files to change their appearance. Sync regenerates the kernels, web chart modules and app metadata.

See https://tavi.pit.world/docs#charts for examples and data limits.
