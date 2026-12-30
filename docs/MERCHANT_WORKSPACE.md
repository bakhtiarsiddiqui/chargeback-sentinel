# Merchant workspace and Tom

[Open the workspace](https://chargeback-sentinel-bakhtiar.vercel.app/merchant.html) · [Ask about missing delivery evidence](https://chargeback-sentinel-bakhtiar.vercel.app/merchant.html?store=CB-1003#tom)

## Follow one payment

1. In **Transactions**, search by payment, order or reason. A captured payment can also have a dispute. **Chargebacks** lists only disputes in that phase. A retrieval appears in Transactions.
2. Select the payment. The **Resolution center** shows the reported claim, disputed amount, status, response time in IST, evidence and next steps. Check the original notice before acting. Marking a document reviewed is a local reminder. No files are uploaded or validated.
3. Try “Why did this happen?”, “What next?”, “When is my response due?” and “Draft a reply”. Tom keeps each conversation with its selected payment and dispute. Review all placeholders and supporting records yourself. A won case still requires settlement reconciliation.
4. Choose **Talk live → Start browser voice** in a supported HTTPS browser, approve microphone use and wait for the listening indicator. Ask one question at a time. Use **Interrupt** to speak again or **End call** to disconnect. Text remains available if speech is unsupported or denied.

Use [Razorpay’s dispute dashboard guide](https://razorpay.com/docs/payments/disputes/dashboard/) and the actual dispute notice to decide how to respond. Sentinel cannot accept a claim, submit a contest, move funds, confirm a bank deposit or guarantee recovery.

## Use Tom with the browser closed

The [standalone Mac app](../desktop/README.md) has its own floating control, local wake phrase and speech pipeline. Its microphone, account session and chat history are independent of the browser. Quit the browser or stop web listening before enabling the native microphone to avoid duplicate replies.

## Hands-free summaries

Drag the blue Tom button or use its arrow keys. Click Tom to toggle the chat. The nearby microphone opens a consent dialog. After **Enable Hey Tom**, wait for **Hey Tom on** and say “Hey Tom give me a weekly summary” in one phrase. Alternatively, say “Hey Tom”, wait for **Ask now**, and ask a question within eight seconds. Try “Monthly summary” and “Last month’s transactions”. If recognition misses the opening phrase, repeat it clearly. If the period is unclear, check the spoken date and ask again. Speech can be misheard.

Hands-free mode listens between replies, including when the chat is closed. By default, hiding the workspace or moving focus to another tab stops listening. The browser may process ambient speech. The client filters for the wake phrase before sending a question to Sentinel. Answers play aloud. The transcript lives in memory with the payment conversation. Closing chat removes its messages from the page until reopened. The launcher shows microphone state only. Stop with the square control, or say “Hey Tom stop listening”. Leaving the page, refreshing the account or signing out also stops listening.

### Use Tom with the browser minimized

1. In desktop Chrome, choose the microphone beside Tom. Check **Keep listening in the background** and select **Enable Hey Tom**. Grant microphone access. The option is off by default and only applies to this hands-free session.
2. Wait for **Background mic on**. The tab title also shows that the background microphone is active. Switch to another tab or minimize Chrome, keeping the workspace open.
3. Say “Hey Tom, give me a monthly summary”. For a two-part request, say “Hey Tom”, wait for “I’m listening”, then ask within eight seconds. Let Tom finish speaking before another command. The chat stays closed unless you open it.
4. Say “Hey Tom, stop listening” between replies or use the square stop control. Refreshing, leaving the page, revoking microphone access or ending the session also disconnects capture. Enable the option again for a new session.

This opt-in keeps a [microphone track](https://developer.mozilla.org/en-US/docs/Web/API/MediaDevices/getUserMedia) open and reuses it for [speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition/start). Anyone nearby can trigger Tom and hear financial details. Use it in a private setting. Browser speech services may process ambient audio. No recording is stored by Sentinel. This option does not enable background recording for regular browser calls or OpenAI voice.

Keep the computer awake. Mobile and desktop browsers can [suspend background tabs](https://developer.chrome.com/docs/web-platform/page-lifecycle-api). The app stops on a freeze event and cannot run when the browser is closed. Private account expiry still applies after 15 minutes. No system-wide service or automatic microphone activation is installed.

The server uses the ledger snapshot’s timestamp and IST. A week starts Monday at midnight and a month starts on day one. Current periods run through the snapshot. Previous periods stop at the next boundary. The report counts payments by creation time and shows current captured value, failed payments, recorded refunds and payments linked to chargebacks. Separately it counts chargebacks opened in the period, including those for older payments, and groups open exposure by currency. Captured value does not establish settlement.

## What the public demo shows

Nine stores each replay one original case and 21 companion payments as of 24 August 2026. Each store has three payments with chargebacks and one retrieval. The store selector switches among independent synthetic ledgers. The headline open amount includes all open dispute phases, grouped by currency. The chargeback count measures distinct payments with a chargeback in this snapshot. It is not a network risk metric.

FastAPI classifies short English questions into 13 topics with a linear support vector machine over word and character TF-IDF features. It fits authored examples on the first request. Express uses the selected payment, account summary, dispute and previous topic to construct answers. The model can misunderstand wording. It is limited to the supported topics and does not learn from merchant conversations. Only the nine original synthetic records support the separate XGBoost probability. No win score is extrapolated to connected merchants.

The free voice path alternates [browser speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) and speech synthesis. Speech may be processed by the browser vendor. Sentinel receives the text and does not store recordings or chat history. The app keeps the payment selection, transcript and review ticks in memory. Refreshing the ledger clears them. Ordinary calls end when changing payment, hiding the page, signing out or reaching the five-minute UI limit. Hands-free mode has no five-minute cutoff. Keep sensitive details out of speech and text.

## Private read-only integration

Keep the public demo unconfigured. To evaluate a separate private instance, serve the UI and API together on a protected HTTPS origin behind organizational access controls. Start with [Razorpay test mode](https://razorpay.com/docs/payments/disputes/test-integration/). Use an isolated single Express process and the loopback model service. Keep any gateway credentials in the backend secret store.

- Leave `RAZORPAY_MERCHANTS` unset for the demo. To switch the merchant routes to private sign-in, set it to a JSON array of records with `name`, `tokenHash`, `keyId` and `keySecret`. Use one account per merchant. Invalid configuration stops startup. Analyst routes remain synthetic.
- Generate an independent high-entropy workspace token per merchant, for example 32 cryptographically random bytes encoded in hex. Store only its lowercase SHA-256 hex digest in `tokenHash`. Deliver the original workspace token privately. The UI accepts 32–128 URL-safe characters, holds the token in memory and never needs the gateway key. Rotate the digest and restart to revoke access. Sign-out clears browser state and does not revoke an issued token.
- Express reads [payments](https://razorpay.com/docs/api/payments/fetch-all-payments/) and [disputes](https://razorpay.com/docs/api/disputes/fetch-all/) with GET only. It pages both lists in batches of 100 with a common upper timestamp, joins on payment ID and fetches missing linked payments individually. It projects selected fields and excludes card records, contact information and notes. A denied or incomplete sync returns an error. It never switches a private account to synthetic data.
- A refresh replaces the account snapshot. Server snapshots expire after 15 minutes and are bound to the authenticated account. The browser signs out after 15 minutes from loading. The workspace shows a point-in-time view. Refresh before acting. Linked records and deadlines can change. Large histories can exceed the 65-second sync budget. No continuous sync, webhook processing or durable storage is included.
- Browser traffic uses `GET /api/merchant/config`, `GET /api/merchant/ledger` and `POST /api/merchant/tom`. Private requests after config require `Authorization: Bearer <workspace token>`. For demo requests use a `store` such as `CB-1003`. For private chat use the returned `snapshot` instead. Include `payment`, `dispute` if linked, `message` and optionally the prior topic in `previous`. Requests outside the selected account and snapshot are rejected.

### Optional OpenAI voice

The [Realtime WebRTC call](https://developers.openai.com/api/reference/resources/realtime/subresources/calls/methods/create) path is disabled in the demo. For approved paid testing on a private instance, set `TOM_REALTIME_ENABLED=true` and a server-side `OPENAI_API_KEY`. `TOM_REALTIME_MODEL` overrides the default `gpt-realtime-2.1`. The user must choose this option in the consent dialog. Express exchanges the audio offer via `POST /api/merchant/voice` and sends a limited selected-case summary. Browser audio then flows to OpenAI. The model has no payment tools. Responses can contain errors.

A per-process limit of three negotiations per account per 15 minutes and the browser timeout are safeguards, not billing controls. Before real use, arrange provider spending limits, review data handling and retention, add identity and access lifecycle management, enforce distributed quotas, verify against an authorized test account and evaluate real voice sessions. No real credentials or provider-paid calls were used for this release.
