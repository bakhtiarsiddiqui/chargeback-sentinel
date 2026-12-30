# Deployment design

Use a single free Render web service in Singapore for the Node API and loopback-only FastAPI. Both processes run in one Docker image so there is one cold start and no unauthenticated public Python scoring port. Render [free compute](https://render.com/docs/free) is shared across the workspace and sleeps after 15 idle minutes. Allow a minute to wake. This is a demonstration with a 512 MB budget and no uptime guarantee. The trade-off is coupled scaling and restart. The model is trained from the checked-in synthetic train split during build. The image checks readiness and evaluation before release.

Deploy Dockerfile from feat/razorpay-ai-builders-production with automatic deployment disabled. Render sets PORT. The container binds Express to all interfaces and Python to loopback. Check /ready. No credentials, disks, payment network or database required. Express serves the same UI for same-origin fallback. Prefer a Vercel static deployment of src/public with the approved API origin. Keep the previous verified release for rollback.

## Verified deployment

- [Vercel frontend](https://chargeback-sentinel-bakhtiar.vercel.app) on the Hobby workspace. No registration.
- [Render same-origin application](https://chargeback-sentinel-bakhtiar.onrender.com), [Express liveness](https://chargeback-sentinel-bakhtiar.onrender.com/health), [FastAPI readiness through Express](https://chargeback-sentinel-bakhtiar.onrender.com/ready) and [model report](https://chargeback-sentinel-bakhtiar.onrender.com/api/model/evaluation).
- The first merchant release used 01962108137291ba2902608b40abe1b6208c84dc. The [pull request](https://github.com/bakhtiarsiddiqui/chargeback-sentinel/pull/1) lists the current candidate. Both backends use the root Dockerfile. The [merchant workspace](MERCHANT_WORKSPACE.md) uses synthetic records. Leave RAZORPAY_MERCHANTS, TOM_REALTIME_ENABLED and OPENAI_API_KEY unset here.
- ALLOWED_ORIGINS=https://chargeback-sentinel-bakhtiar.vercel.app on Express. Set ML_SERVICE_URL only if moving Python off the default http://127.0.0.1:8000 address. Do not set OLLAMA_URL for the hosted template workflow.

Recreate the Vercel static output from the repository root with the command below. Publish only the 15 files in dist including the fonts directory as a static project with no framework or further build step. The build copies the browser assets and embeds the public API origin and content policy. If changing the domain, update ALLOWED_ORIGINS to that exact HTTPS origin and retest with a clean browser. Preview domains are intentionally excluded.

```sh
PUBLIC_API_ORIGIN=https://chargeback-sentinel-bakhtiar.onrender.com node scripts/build-site.mjs
```

Before updating a deployment, verify the intended branch and SHA. Build the image and check /ready, /api/model/evaluation and a case POST, then deploy and repeat. Check the deployed run ID, ML version and Python POST /score in logs. Revert to the previous verified release on any regression. Rebuild the frontend only after verifying the API. Keep this free demo separate from customer systems.
