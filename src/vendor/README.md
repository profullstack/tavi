The optional HTTP server integration uses the published MIT sources of
@profullstack/x402-gateway 0.22.0 and @profullstack/keys 0.1.0.
Both include their original LICENSE and package.json. Only the two keys
imports in x402-gateway/src/index.js are changed to resolve locally.
These packages are lazy-loaded by the server and never compiled into a Tavi app.

Original registry tarball checksums (SHA-512)
33b339217311fe6d76ad4da4d99a4355ec03ed1c26c441b2cfa7258c1062b65be4546dd4e419177fe61ebfaceb7e9d4e0133029511df0d83537fd1b1a256fe5c  x402.tgz
572b38ecbbd2e62be1759bb84983b187d2dedc31265a18cfd3e0adad4e394615c06d8d19146ff60e4f55d5b2085060e9f1458c26a72dbd40f6d49acd8df874e3  keys.tgz

HQTUI is the native C11 core of https://github.com/profullstack/hqtui
at cb491f09cda85a20f3f2c2304ef6008c49c590dc. The contents of ports/c/src,
ports/c/include and LICENSE are unmodified. Only Tavi terminal dashboards
link this renderer. The Tavi binding has its own version.

Acorn 8.15.0 (MIT) from acorn@8.15.0, unmodified dist/acorn.mjs and LICENSE. Parses device module imports without executing project code.
