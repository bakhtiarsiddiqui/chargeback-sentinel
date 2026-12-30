from itertools import combinations
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import TestCase
from unittest.mock import patch

from fastapi.testclient import TestClient
from src.ml import service
from src.ml.features import load_csv, record_to_features


class ReleaseTests(TestCase):
    def test_no_shared_ids_or_feature_vectors(self):
        partitions = []
        for split in ("train", "val", "test"):
            rows = load_csv(f"data/ml/{split}.csv")
            ids = {r["dispute_id"] for r in rows}
            self.assertEqual(len(rows), len(ids))
            partitions.append((ids, {tuple(record_to_features(r)) for r in rows}))
        for left, right in combinations(partitions, 2):
            for a, b in zip(left, right):
                self.assertFalse(a & b)

    def test_missing_countries_are_not_a_match(self):
        self.assertEqual(record_to_features({})[-2:], [0, 0])

    def test_unready_artifacts_and_redaction(self):
        with TemporaryDirectory() as tmp, patch.object(service, "MODEL_PATH", Path(tmp)/"model.pkl"):
            for contents in (None, b"broken"):
                if contents:
                    service.MODEL_PATH.write_bytes(contents)
                with TestClient(service.app) as client:
                    self.assertEqual(client.get("/ready").status_code, 503)
                    self.assertEqual(client.get("/health").status_code, 200)
                    self.assertNotIn(tmp, client.get("/health").text)
                    response = client.post("/score", json={"txn_amount": -1, "extra": "sensitive"})
                    self.assertEqual(response.status_code, 422)
                    self.assertNotIn("sensitive", response.text)

    def test_fitted_model_and_calibration(self):
        with TestClient(service.app) as client:
            self.assertEqual(client.get("/ready").status_code, 200)
            data = client.get("/api/model/evaluation").json()["evaluation"]
            self.assertEqual(data["model"]["type"], "Calibrated XGBoost")
            self.assertTrue(data["calibration"]["available"])
            self.assertLess(data["calibration"]["brier"], 1)
