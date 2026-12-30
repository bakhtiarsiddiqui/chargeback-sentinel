# Tom for Mac

A native menu bar assistant for Chargeback Sentinel. Keep **Tom.app** running on an awake, unlocked Apple Silicon Mac with macOS 14 or newer. You can quit the browser. Tom starts with its microphone off and does not install a login item.

<img src="../docs/screenshots/tom-control.png" width="166" alt="Tom floating with the microphone off">

<img src="../docs/screenshots/tom-mac.png" width="388" alt="Tom on Mac showing a synthetic NutriBox dispute and voice controls">

## Use Tom

1. Open Tom. Drag the waveform or name to move the floating control. Click the name to open or close chat. The menu bar waveform can bring the button back to the current display.
2. The demo starts on NutriBox with synthetic records dated 24 August 2026. Select another demo store or dispute from the chat header. Changing store stops the mic and clears chat.
3. In a private space, click **Enable Hey Tom** or the crossed-out mic. Allow macOS microphone access. The green mic indicates that listening is enabled. Use only one listener at a time if you also run the browser assistant.
4. Say **“Hey Tom, give me this week’s transaction summary.”** Pause at the end. Or say **“Hey Tom”**, wait for the spoken prompt and ask one question within eight seconds. Use English. Speak one question at a time and wait for each reply.
5. Try **“Hey Tom, list chargebacks”**, **“Hey Tom, why was this payment disputed?”**, **“Hey Tom, what evidence is missing?”** and **“Hey Tom, how do I contest this?”** Check the selected case ID before acting. Use the dispute picker for exact references.
6. Spoken replies leave chat closed. Open it to read the transcript. Typed questions receive text replies. Click the speaker to read an answer aloud. Click the square to interrupt speech.
7. To stop listening, click the green mic, choose **Turn off microphone** in the menu bar or say **“Hey Tom, stop listening”** between replies. Choose **Quit Tom** to exit. If access is blocked, check System Settings → Privacy & Security → Microphone. Re-enable listening after sleep, screen lock or an input change.

Anyone nearby can trigger Tom or hear a response. The wake phrase is a convenience and offers no speaker authentication. Verify the period, amount, case and response date with the original records. A case status cannot confirm a bank deposit. Tom has no operation for accepting a dispute, uploading documents, issuing a refund or moving funds.

## How the desktop agent works

- SwiftUI and AppKit host a draggable panel on all Spaces with support for auxiliary full-screen windows. The OS controls protected screens, other top-level windows and exclusive full-screen apps. Tom reads no screen, keyboard or browser data.
- With consent, AVAudioEngine captures microphone input. A bounded queue converts it to mono at 16 kHz. An energy detector supplies up to 15 seconds per utterance to [whisper.cpp](https://github.com/ggml-org/whisper.cpp/tree/v1.8.7) using [Whisper tiny.en Q5_1](https://huggingface.co/ggerganov/whisper.cpp/blob/main/ggml-tiny.en-q5_1.bin). The local model transcribes ambient speech before a phrase gate checks for “Hey Tom”. Unaddressed text is discarded. Recognition can miss or falsely detect speech, especially in noise. Extended conversations nearby can increase CPU use.
- The desktop agent implements its own question routing, case selection, calendar arithmetic and follow-up state in Swift. Its scope is ledger questions. It uses the existing evidence plans. No generative API, paid service, browser recognition, Wispr account or newly trained speech model is required. macOS synthesizes replies with an installed English voice. Input is ignored while Tom speaks.
- No app audio files or transcripts are saved. The last 30 accepted exchanges are kept in memory. The trash button clears them. Session changes, sleep, lock and quit clear conversation state. Data does not sync to web chat.
- Weeks start Monday in India time. Reports count payments by creation date and chargebacks by filing date. They separate captured totals, recorded refunds and open exposure by currency. A retrieval is excluded from the chargeback count. The date shown is the snapshot date.

## Build and test

Use an Apple Silicon Mac with Xcode and its command-line tools, CMake (tested with 3.31.6), Git and Node 22. The first build fetches pinned third-party sources, a checksum-verified model and license notices. The completed demo runs offline.

```sh
desktop/build.sh
open dist/Tom.app
desktop/test.sh
```

The scripts accept an optional build cache directory. The build script also accepts an output app path as its second argument. Use a dedicated empty destination. Build artifacts stay out of Git. The local build uses an ad hoc signature. Distribution to other Macs requires appropriate signing and notarization.

Run tests in a logged-in graphical session with the Samantha system voice installed. A separate test bundle shows its own windows briefly. It feeds seven locally synthesized 48 kHz clips through the production converter, endpoint detector, decoder, wake gate and ledger agent, then renders a voice reply to memory. It also checks case handling, period boundaries, panel behavior, history isolation and suspension. It writes UI previews and synthetic test clips into the build cache. It never opens the microphone. Hardware, speech accents and behavior in individual third-party full-screen apps require a device trial.

## Private merchant build

Set up a separate [private merchant server](../docs/MERCHANT_WORKSPACE.md#private-read-only-integration) first. Start with a test account. Only use an HTTPS origin you operate. The demo app does not ask for credentials.

```sh
TOM_MERCHANT_ORIGIN=https://your-private-host.example desktop/build.sh build/tom dist/PrivateTom.app
```

The origin is fixed in the bundle at build time. The private build opens a secure workspace-token field in chat. Gateway keys stay on the server. The client makes an authenticated, read-only `GET /api/merchant/ledger` with an ephemeral URL session, rejects redirects and refuses demo or stale responses. It does not fall back to demo data. Audio, transcripts and questions stay local. The app does not persist the token. Reconnect for a new snapshot after signing out or after 15 minutes. Keep the public synthetic site separate.
