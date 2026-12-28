// The fixtures supply match flags only. Python recomputes authentication completeness.
export function toMlFeatures(d) {
  return {
    txn_amount: d.amount,
    previous_txns_from_device: d.previousTxnsFromDevice,
    customer_txn_history_count: d.customerTxnHistoryCount,
    customer_disputed_before_count: d.previousDisputesByCustomer,
    device_id_match: d.deviceFingerprintMatch,
    cvv_match: d.cvvMatch,
    avs_match: d.avsMatch,
    is_first_time_customer: d.customerTxnHistoryCount === 0,
    delivery_address_match_billing: d.deliveryAddressMatchBilling,
    three_ds_authenticated: d.threeDsAuthenticated,
    refund_issued: d.refundInitiated,
    ip_country_matches_billing_country: d.ipCountryMatch,
  };
}

const origin = process.env.ML_SERVICE_URL || "http://127.0.0.1:8000";
export async function requestModel(path, features) {
  const response = await fetch(origin + path, {
    method: features ? "POST" : "GET",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(features),
    redirect: "error",
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error("Model unavailable");
  return response.json();
}
