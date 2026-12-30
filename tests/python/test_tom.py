import unittest

from src.ml.tom import classify


class IntentTest(unittest.TestCase):
    def test_merchant_questions(self):
        for text, intent in [
            ("Why was this flagged?", "reason"),
            ("Can I get my money back?", "settlement"),
            ("Show the missing files", "evidence"),
            ("How long do I have to upload my response?", "deadline"),
            ("Can I fight the chargeback?", "contest"),
            ("How many payments are flagged?", "overview"),
            ("Can you prepare a reply?", "draft"),
            ("What amount is disputed?", "status"),
            ("What if I already refunded the order?", "refund"),
            ("How do I stop this from happening again?", "prevent"),
            ("Can I win?", "risk"),
        ]:
            with self.subTest(text=text):
                self.assertIn(intent, classify(text)["intents"])

    def test_compound(self):
        self.assertEqual(classify("Why was it flagged and how do I resolve this?")["intents"],
                         ["reason", "contest"])

    def test_unknown(self):
        self.assertFalse(classify("What's the weather in Mumbai?")["intents"])
