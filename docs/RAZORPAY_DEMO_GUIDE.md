# Two-minute demo

1. Open [Chargeback Sentinel](https://chargeback-sentinel-bakhtiar.vercel.app). Allow a minute on a cold start. Check **Model online**. Choose **Strong evidence** on Overview or open CB-1001 from Dispute Queue.
2. Click **Run AI Analysis**. Compare the ML win probability with the rule score and inspect the transaction flags and four evidence requirements. Notice that the high amount still triggers a review.
3. Inspect the draft and checklist. Choose **Approve draft**, **Reject** or **Escalate**. Open **Audit Trail** to see the five server stages and one session-only decision. Reloading clears decisions. Nothing is transmitted to an issuer.
4. Compare one of the other scenarios, then open **Model Evaluation** to inspect the confusion matrix, calibration and the effect of synthetic refunds.

| Scenario | Live observation on the verified build | Why review is required |
|---|---|---|
| Strong evidence, CB-1001 | 91.39% win probability | ₹6,499 exceeds the demo threshold despite complete evidence |
| Missing proof, CB-1003 | 8.24% | Delivery proof, carrier history and customer communication are missing |
| Risk signals, CB-1004 | 9.09% | Device and geographic mismatches, incomplete evidence and low score |

Results come from live inference. The percentages are recorded observations, never UI constants. If ML is down, expect a partial run, a visible unavailable prediction and mandatory review. Check System Status and retry manually.

[Desktop analysis](screenshots/analysis.png) · [Mobile rejection](screenshots/mobile.png)

## Merchant walkthrough

1. Open [NutriBox](https://chargeback-sentinel-bakhtiar.vercel.app/merchant.html?store=CB-1003). Check the 22 simulated payments. Open **Chargebacks** and select CB-1003. Review its deadline and missing delivery evidence.
2. Click **Tom** in the floating button and ask “Why was it flagged?” and “What next?” Close chat. Drag the button anywhere in the viewport.
3. Use its microphone, check **Keep listening in the background**, choose **Enable Hey Tom** and approve access. Wait for **Background mic on** and minimize the browser. In a supported browser say “Hey Tom give me a weekly summary”. Wait for the reply to finish and say “Hey Tom give me a monthly summary”. Open Tom to compare the written results. Say “Hey Tom, stop listening” or use the stop control to finish.
4. If audio is unavailable, use the same questions in chat. [Voice, privacy and snapshot scope](MERCHANT_WORKSPACE.md)
