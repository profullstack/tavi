# Server features

A server feature turns a house npm package on in the API target that `tavi sync` writes. A Tavi program has
no network and no storage, so the feature runs in the generated Node server (`templates/api/server.mjs`),
which may use both. The target must keep running with Node 22 or newer and no `npm install`.

A port of `@profullstack/NAME` is the bundled package `NAME-tavi`. The npm package is never changed.

## Files of one feature

| File | What it is |
| --- | --- |
| `src/vendor/NAME/` | The npm package's `src/`, `LICENSE` and `package.json`, unmodified. Entry must be `src/index.js`. |
| `modules/NAME-tavi/package.json` | `name`, `version` 0.1.0, `description`, `builtins: ["statement"]`, `upstream`, `feature`, `input`, `expected` |
| `modules/NAME-tavi/index.tavi` | Comment lines that explain the statement, and at least one pure function |
| `modules/NAME-tavi/example.tavi` | A program that uses the statement and prints the numbers in `expected` |
| `modules/NAME-tavi/docs.html` | An `<h3 id="feature-NAME">` section for the docs page |
| `templates/api-features/NAME-tavi.mjs` | The adapter |
| `scripts/features/NAME-tavi-test.mjs` | Its test, using `scripts/features/_harness.mjs` |

`feature` in package.json:

```json
"feature": {
  "settings": {"path": "string", "limit": "number", "protect": "boolean"},
  "items": {"value": "number"},
  "vendor": ["NAME", "other-vendored-package"]
}
```

`settings` are the keys of the statement's first argument and their types. `items`, when present, allows a
second argument, a record whose values all have that type (`string`, `number`, `boolean` or `any`). `vendor`
lists the folders of `src/vendor` to copy. A bare import of a listed package (`from 'uuid'`,
`from '@profullstack/keys'`) is pointed at `vendor/<package>/src/index.js` when the target is written.

## The adapter

```js
import {json, refuse, bearer, body, database} from './_shared.mjs'
import {something} from '../vendor/NAME/src/index.js'

export default async function feature({options, items}, config, env = process.env, shared = {}) {
  return {
    first: false,                      // true to see requests before other features (a rate limit)
    async handle(request) {},          // a Response to answer, or nothing to let the request pass
    async guard(request, {user}) {},   // only for POST /run: a Response refuses the run
    async ran({input, body, result, user, accounts, request}) {}  // after a run; may add to result
  }
}
```

- `request` is a web `Request`. For `POST /run` it carries headers only. For every other route it carries the body.
- `options` and `items` are what the program wrote. `config.title` is the program's title, `config.outputs` its printed results.
- `shared.session(request)` resolves to `{id, email, name}` when the auth feature is on and the caller sent a
  valid access token, otherwise to null. `shared.accounts` is true when auth is on.
- `shared.admin(request)` is true when the request carries `Authorization: Bearer $TAVI_ADMIN_TOKEN`. Use it for
  routes only the owner may call.
- `database(env, 'name')` opens `TAVI_DATA_DIR/name.sqlite` with the SQLite built into Node (`DatabaseSync`),
  or an in-memory database when the directory is not set.
- Read secrets from `env`. Fail at start with a sentence that names the variable when a required one is missing
  or malformed. Never put a secret or an internal error message in a response.
- Answer errors as `refuse(status, 'A sentence.')`. To refuse from `ran`, throw an Error whose message is that sentence and set its `status`; without one the answer is 400.

`leaderboard-tavi.mjs` and `auth-system-tavi.mjs` are complete examples.
