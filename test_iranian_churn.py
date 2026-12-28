"""Synthetic tests only; no dataset download, archive or raw customer rows in CI."""
import unittest

import numpy as np

from iranian_churn_evaluation import parse_verified_archive, split_profiles, summarize, top_k, sha256


class OfflineEvaluation(unittest.TestCase):
    def test_archive_rejects_unverified_input(self):
        with self.assertRaisesRegex(ValueError, "SHA-256 mismatch"):
            parse_verified_archive(b"not the verified official archive")

    def test_identical_profiles_never_cross_partitions_even_conflicting_labels(self):
        X = np.repeat(np.arange(50, dtype=float).reshape(-1, 1), 2, axis=0)
        y = np.tile([0, 1], 50)
        parts, groups, counts = split_profiles(X, y)
        again, _, _ = split_profiles(X, y)
        self.assertEqual(len(counts), 50)
        self.assertTrue((counts == 2).all())
        self.assertEqual(set(np.concatenate(list(parts.values()))), set(range(100)))
        seen = set()
        for key, indices in parts.items():
            self.assertTrue(np.array_equal(indices, again[key]))
            unique = set(groups[indices])
            self.assertFalse(seen & unique)
            seen |= unique
            self.assertEqual(int(y[indices].sum()) * 2, len(indices))

    def test_fixed_capacity_ties_and_rank(self):
        indices = np.arange(20)
        y = np.array([i % 2 for i in indices])
        # All tied: deterministic seed and original ordinal, not input permutation.
        p = np.full(20, 0.5)
        expected = sorted(indices, key=lambda i: sha256(f"27:{i}".encode()))[:2]
        result = top_k(indices, y, p)
        self.assertEqual(result["capacity_K"], 2)
        self.assertEqual(result["topK_true_churn"], int(y[expected].sum()))
        self.assertEqual(result, top_k(indices[::-1], y[::-1], p[::-1]))
        # Two genuinely highest-scored positives must be selected, irrespective of ties.
        p = np.zeros(20)
        p[3] = .9
        p[5] = .8
        ranked = top_k(indices, y, p)
        self.assertEqual(ranked["topK_true_churn"], 2)
        self.assertEqual(ranked["precision_at_K"], 1.0)
        self.assertEqual(ranked["recall_at_K"], .2)

    def test_constant_baseline_calibration_and_metrics(self):
        indices = np.arange(20)
        y = np.array([0] * 15 + [1] * 5)
        out = summarize(indices, y, np.full(20, .2))
        self.assertAlmostEqual(out["AP"], .25)
        self.assertAlmostEqual(out["Brier"], .75 * .2**2 + .25 * .8**2)
        self.assertEqual(out["ROC_AUC"], .5)
        self.assertAlmostEqual(out["ECE_fixed_10_bins"], .05)
        self.assertEqual(out["capacity_K"], 2)
        self.assertEqual(out["calibration_bins"][0]["n"], 20)


if __name__ == "__main__":
    unittest.main()
