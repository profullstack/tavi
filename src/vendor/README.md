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

The css package inlines @profullstack/css 0.6.3 (css/) and @profullstack/modern-css 0.2.0
(modern-css/), both MIT, from https://github.com/profullstack/css and
https://github.com/profullstack/modern-css. The files are unmodified copies of the published
css/ directory, modern.css, functions.css and each LICENSE. scripts/house-css.mjs flattens
the imports, strips comments and cuts looks.css into one chunk per look, and
node scripts/modules.mjs writes the result into src/modules.mjs. After replacing the files
with a newer release, run node scripts/modules.mjs and then node scripts/css-browser-check.mjs,
which uses headless Chrome to compare the rules parsed from the inlined sheet with the
rules parsed from these files, for the base sheet and for every look.

Original registry tarball checksums (SHA-512)
6b70c2c61859631b6bc89a0b93bd69c21c63b5332759e795383d7b7f22166aeb5a002f80fbffc4225c92856b436b5d63c95a82d2dd73a6bad6f233cee180097b  profullstack-css-0.6.3.tgz
729ebb69de241f220a8e623af210b9cd3c9c21ebd2b15238ef304528f3b90c8b44d64c65f2a4d296b399f9561cad479fef524a6f376970aedb2bdc5cba219e82  profullstack-modern-css-0.2.0.tgz

The footer package renders @profullstack/footer 0.8.0 (MIT) from https://github.com/profullstack/footer
at 8964dc750ce81a799baaafaf3d32caed830befe8. footer/ holds unmodified copies of src/render.js,
src/subscribe.js, src/directories.js, src/template.js and LICENSE. node scripts/modules.mjs joins them into src/footer.mjs,
dropping the local imports and naming the template export. The CDN template fetch in index.js is
left out: Tavi renders the bundled template at build time.

Server features copy these packages into a project's API target (apps/api/vendor) on tavi sync.
leaderboard/ is @profullstack/leaderboard 0.3.1 (MIT) from https://github.com/profullstack/leaderboard
at afd4d2750c42c9117f9650ace9c2ecec2413a310. throttle/ is @profullstack/throttle 0.5.2 (MIT) from
https://github.com/profullstack/throttle at ce1a45d3974f0fe82542b2eecf887e8e265576e5. Both hold the
unmodified src/, LICENSE and package.json. throttle imports @profullstack/x402-gateway by name; the
copy step in src/platforms.mjs points that at the vendored x402-gateway folder. The adapters that
connect a package to the generated server are in templates/api-features.

auth-system/ is @profullstack/auth-system 0.8.4 (MIT per its package.json; the package ships no
LICENSE file) from the npm tarball: src/ without src/cli, and package.json, unmodified. Its three
npm dependencies are handled so the API target needs no install. bcryptjs/ is bcryptjs 2.4.3 (MIT):
dist/bcrypt.js as src/index.js with its LICENSE. jsonwebtoken/ and uuid/ are NOT the npm packages:
they are small stand-ins written for Tavi with node:crypto, covering the calls auth-system makes
(HS256 sign, verify and decode; v4). The copy step points the bare imports at these folders.

cross-promo/ is @profullstack/cross-promo 0.2.1 (MIT) from https://github.com/profullstack/cross-promo at
f8f4c7e: src/, LICENSE and package.json, unmodified. node scripts/modules.mjs joins catalog.js and index.js
into src/promo.mjs for the compiler. Only promoBlockSync is used, so no catalog is fetched.

More server features, each from the published npm tarball with file contents unmodified. Where a package
ships its runtime only in dist/, or with a root index.js beside src/, the files are laid out under src/ so
the entry is src/index.js and relative imports still resolve; CLI, React and type files are left out.
- webhooks/: @profullstack/webhooks 0.2.1 (LICENSE file).
- api-key-manager/: @profullstack/api-key-manager 0.3.0 (MIT per package.json, no LICENSE file shipped).
- redeem-credits/: @profullstack/redeem-credits 0.2.0 (LICENSE file).
- checkout/: @profullstack/checkout 0.1.6 (LICENSE file).
- contact-form/: @profullstack/contact-form 0.4.0 (LICENSE file).
- form-guard/: @profullstack/form-guard 0.3.0 (LICENSE file).
- emailer/: @profullstack/emailer 1.0.3 (MIT per package.json, no LICENSE file shipped).
- affiliates/: @profullstack/affiliates 0.4.0 (LICENSE file).
- referrals/: @profullstack/referrals 0.1.0 (MIT per package.json, no LICENSE file shipped).
- profile/: @profullstack/profile 0.1.8 (MIT per package.json, no LICENSE file shipped).
- openprofile/: @profullstack/openprofile 0.2.0 (MIT per package.json, no LICENSE file shipped).
- sealed-secrets/: @profullstack/sealed-secrets 0.2.0 (LICENSE file).
- notifications/: @profullstack/notifications 0.1.4 (LICENSE file). It has no src/index.js; the adapter imports src/server.js directly.
