import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from engine import Bar, Book, Rules, Case


def candle(i, low=0.9999, high=1.0001, op=1., close=1., volume=10000., taker=5000.):
    return Bar(i, op, high, low, close, volume, taker)


class Execution(unittest.TestCase):
    def book(self, **case):
        return Book("FDUSDUSDT", Rules(.0001, 1., 1., 5.), Case(**case))

    def test_delayed_resting_bid_requires_one_tick_and_sell_flow(self):
        b = self.book()
        for bar in [candle(0), candle(1, low=.9968), candle(2, low=.9970),
                    candle(3, low=.9969, taker=9999.), candle(4, low=.9969)]:
            b.advance(bar)
        self.assertEqual([(x["minute"], x["side"], x["qty"]) for x in b.ledger], [(4, "buy", 20)])
        self.assertAlmostEqual(b.cash, .06)
        self.assertAlmostEqual(b.base, 19.98)


if __name__ == "__main__":
    unittest.main()

