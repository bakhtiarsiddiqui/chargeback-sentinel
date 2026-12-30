// Use the exact synthetic replay and evidence plans from the merchant workspace.
import { demoLedger, merchants } from "../src/server/ledger.js";
import { prepare } from "../src/server/tom.js";
const ledgers = merchants.map(({ store }) => prepare(demoLedger(store)));
if (!ledgers.length || ledgers.some((l) => l.source !== "demo"))
  throw Error("Missing synthetic ledgers");
process.stdout.write(JSON.stringify(ledgers));
