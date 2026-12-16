# VixoMxHost

Shell (integrator) of the Vixo MX platform: an Angular + Native Federation **dynamic host** that integrates feature MFEs and component libraries, authenticates through the BFF and shares the platform contracts (`@vixo/platform-contracts`). It exposes nothing.

## UI libraries

- The shell UI (layout, menu, home, error pages) uses **Angular Material**.
- The shell does not install or share PrimeNG (PrimeUI requires a commercial license). A feature MFE that uses it brings its own copy and configures it itself.

## Configuration per environment

The same build works in every environment. At startup the shell reads:

| File | Content |
|---|---|
| `config/federation.manifest.json` | Remote name → `remoteEntry.json` URL (feature MFEs and the component libraries they use) |
| `config/mfe.registry.json` | Route-based feature MFEs: path, title, icon and roles |
| `config/shell.config.json` | `authentication` (`false`: no login, no BFF, every feature open) and `startPath` (where `/` goes: `home` or a feature path). Missing file: login required, start at `home` |

- Development: `config/development/` (copied by `ng serve` only).
- Production: `config/production/`, copied into the build output as `config/` (Raspberry Pi reverse proxy paths).

## Running locally

| Process | Port | Command |
|---|---|---|
| Mock BFF (development only) | 4300 | `npm run mock-bff` |
| `mfe-login` | 4202 | `npm start` in the mfe-login project |
| `libreria-personal` (optional; mfe-login falls back to Material inputs) | 4201 | `npm start` in the library project |
| Shell | 4200 | `npm start` |

The dev server proxies `/bff` to the mock BFF (`proxy.conf.json`), so the session cookie is same-origin. The test users are defined in `mock-bff/server.mjs` and are valid only there.

Never run `ng build` while the dev server is running, and restart it after changing `federation.config.mjs`.

## Tests

```bash
npm test -- --watch=false
```

Includes the router integration test: an unauthorized navigation never downloads the feature MFE.

The Cloudflare Pages Function has its own tests: `npm run test:functions`.

## Raspberry Pi deployment

1. `npm run build`. The production build includes `config/production` as `config/`.
2. Copy `dist/vixo-mx-host/browser` to `proyectos/sitio_a/shell/vixo-mx-host/browser` on the Pi. The `mfe-a-shell` nginx container serves it as is.

The Pi's compose must provide, behind the reverse proxy (same origin as the shell):

| Path | Service |
|---|---|
| `/` | `mfe-a-shell` (`shell-mfe.conf` falls back to `index.html` for deep links such as `/wallet`) |
| `/bff/` | The BFF (cookie session + `X-CSRF-Token`, see `mock-bff/server.mjs` for the contract) |
| `/mfe/auth/` | `mfe-login` remote (`./Login`, `./PasswordRecovery`) |
| `/mfe/wallet/` | `walletApp` remote |
| `/mfe/shared/` | `components-shared` remote |

Changing those paths only requires editing `config/*.json` in the copied folder, no rebuild.

## Cloudflare Pages deployment

The shell can also be served by Cloudflare Pages, which adds the persistence API of the `administracion-calle7` feature on the same origin. Pages serves `index.html` for unknown paths (there is no `404.html`), so deep links work.

### `administracion-calle7` persistence API

[`functions/v1/administracion-calle7/[[key]].js`](functions/v1/administracion-calle7/%5B%5Bkey%5D%5D.js) stores the feature's data in a KV namespace bound as **`CALLE7_DATA`**, under the same key it receives.

| Request | Response |
|---|---|
| `GET /v1/administracion-calle7/{building\|history}` | `200` with the stored JSON as is (`Content-Type: application/json`, `Cache-Control: no-store`); `404` with no body if nothing is stored yet |
| `PUT /v1/administracion-calle7/{building\|history}` with a JSON body | `204`; `400` if the body is not valid UTF-8 JSON; `413` over 1 MB; `429` (`Retry-After: 60`) over 10 writes per minute from the same IP |
| Any other key | `404` |
| Any other method | `405` |
| Opened in a browser tab, iframe or embed (`Sec-Fetch-Dest` other than `empty`) | `404` with no body |

- The values include owners' names: the function never logs bodies or stored values.
- Only `fetch()` calls are served, so pasting the URL in the address bar does not show the data in plain text. This hides it from casual viewing only: clients that send no `Sec-Fetch-Dest` header (curl, Postman) still get it, and the app's own responses are visible in DevTools.
- **No authentication yet.** The production shell runs without login (`config/shell.config.json`), so anyone who reaches the site can read and overwrite the data. Before real use, add session validation (`401` without a session) and admin-only writes (`403`); the feature's admin key is checked only in the browser and protects nothing.
- The Free plan is enough: up to 1,000 KV writes and 100,000 reads per day, 100,000 Function requests per day.
- Writes are rate limited per client IP by the **`CALLE7_WRITES`** binding, so one client cannot spend the daily write quota in seconds. The count is per Cloudflare location and approximate: it slows abuse down, it does not replace authentication.

### Security headers

[`public/_headers`](public/_headers) is copied to the build output and makes Pages send, for every static file:

- **`Content-Security-Policy`**: scripts, styles, fonts, images and `fetch()` only from the shell itself, Google Fonts and `https://administracionedificio.pages.dev`; `frame-ancestors 'none'`, `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`.
  - `script-src` allows `blob:` because es-module-shims (shim mode) runs every module from blob URLs, and `style-src` allows `'unsafe-inline'` because Angular adds component styles at runtime.
  - The production build turns off critical-CSS inlining (`inlineCritical: false` in `angular.json`): it adds an inline script that this policy would block.
  - **Adding a remote MFE from another origin requires adding that origin to the policy**, or the remote does not load.
  - The policy also blocks calls to `localhost`: a remote that reads or writes a local development server does not reach it from the deployed site.
- **`X-Frame-Options: DENY`** (clickjacking, for browsers without `frame-ancestors`) and a `Permissions-Policy` that turns off camera, microphone, geolocation, payment and USB.

The file applies only to Cloudflare Pages; other hosts, such as nginx on the Raspberry Pi, need the same headers in their own configuration.

### Configuration and deploy

[`wrangler.toml`](wrangler.toml) declares the Pages project (`vixo-mx-host`), the build output (`dist/vixo-mx-host/browser`), the KV binding **`CALLE7_DATA`** → namespace `calle7-data` (id `73c60d5259774426b23f3a21f506999e`) and the rate limit binding **`CALLE7_WRITES`** (10 requests per 60 seconds). With this file Pages takes the bindings from the repository; the dashboard shows them read-only. The binding applies to production and preview deployments, so previews read and write the same data.

To recreate it in another account: create the namespace (dashboard **Storage & Databases → KV → Create**, or `npx wrangler kv namespace create calle7-data`) and replace the `id` in `wrangler.toml`.

Deploy in one of two ways, always from the repository root so `functions/` is included:

- **Git integration (dashboard):** **Workers & Pages → Create → Pages → Connect to Git**, repository `v1x0/vixo-mx-host`, framework preset `None`, build command `npm run build`, output directory `dist/vixo-mx-host/browser`, root directory empty, environment variable `NODE_VERSION=24`. Every push to the production branch deploys.
- **From the terminal:** `npx wrangler login` once, then `npm run build` and `npm run pages:deploy -- --branch main` (without `--branch main`, a feature branch deploys as a preview).

### Run and test locally

- `npm run test:functions`: contract tests of the function with an in-memory KV.
- `npm run build`, then `npm run pages:dev`: the built shell plus the function on `http://localhost:8788`, with a local KV for `CALLE7_DATA` (stored under `.wrangler/`; it never touches the real namespace).

## Adding a route-based feature MFE

1. Add its `remoteEntry.json` URL to `config/<environment>/federation.manifest.json`.
2. Add its entry to `config/<environment>/mfe.registry.json`. No shell code changes.
