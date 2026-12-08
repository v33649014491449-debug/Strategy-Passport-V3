"""Paper only. The engine consumes one completed minute at a time in UTC."""
import json
import math
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path
from typing import NamedTuple

ROOT = Path(__file__).resolve().parent
PLAN = json.loads((ROOT / "protocol.json").read_text())


def utc(minute):
    return datetime.fromtimestamp(minute * 60, timezone.utc).isoformat(timespec="minutes")


def floor_step(value, step):
    return round(math.floor(value / step + 1e-9) * step, 10)


class Bar(NamedTuple):
    minute: int
    open: float
    high: float
    low: float
    close: float
    volume: float
    taker_buy: float


@dataclass(frozen=True)
class Rules:
    tick: float
    step: float
    minimum_qty: float
    minimum_value: float

    @classmethod
    def load(cls, symbol):
        data = json.loads((ROOT / "data" / (symbol + "-filters.json")).read_text())
        filters = {f["filterType"]: f for f in data["filters"]}
        return cls(float(filters["PRICE_FILTER"]["tickSize"]), float(filters["LOT_SIZE"]["stepSize"]),
                   float(filters["LOT_SIZE"]["minQty"]), float(filters["NOTIONAL"]["minNotional"]))

    def quantity(self, available, price):
        qty = floor_step(available, self.step)
        return qty if qty >= self.minimum_qty and qty * price >= self.minimum_value else 0.


@dataclass(frozen=True)
class Case:
    fee_bp: float = PLAN["feeBp"]
    slip_bp: float = PLAN["timeoutSlipBp"]
    cross_ticks: int = PLAN["queueCrossTicks"]
    volume_share: float = PLAN["sideVolumeShare"]
    max_minutes: int = PLAN["maxHoldingMinutes"]


class Book:
    def __init__(self, symbol, rules, case):
        self.symbol, self.rules, self.case = symbol, rules, case
        self.cash = PLAN["initialUSDT"] / len(PLAN["universe"])
        self.base = self.fees = self.slippage = 0.
        self.entry = self.ready = self.market_reason = None
        self.resting = False
        self.ledger = []
        self.trip = 0
        self.buy = floor_step(PLAN["buy"], rules.tick)
        self.sell = -floor_step(-PLAN["sell"], rules.tick)

    def schedule(self, minute):
        self.ready = minute + PLAN["delayFullMinutes"] + 1
        self.resting = False

    def fill(self, b, qty, price, reason, reference):
        buying = self.entry is None
        cash_before = self.cash
        base_before = self.base
        fee = qty * self.case.fee_bp / 10000
        fee_quote = fee * price
        slip = qty * abs(price - reference)
        if buying:
            self.trip += 1
            self.cash -= qty * price
            self.base += qty - fee
            self.entry = b.minute
        else:
            self.cash += qty * price - fee_quote
            self.base -= qty
            self.entry = None
        self.fees += fee_quote
        self.slippage += slip
        self.ledger.append(dict(minute=b.minute, time=utc(b.minute), symbol=self.symbol,
            side="buy" if buying else "sell", qty=qty, price=price, notional=qty*price,
            fee=fee_quote, feeAsset=self.symbol[:-4] if buying else "USDT",
            commission=fee if buying else fee_quote, slippage=slip, reason=reason,
            orderType="limit" if reason in ("discount_cross", "peg_recovery_cross") else "market",
            cashBefore=cash_before, baseBefore=base_before,
            decisionMinute=self.ready-1-PLAN["delayFullMinutes"], eligibleMinute=self.ready,
            roundTripId=f"{self.symbol}-{self.trip}", cashAfter=self.cash, baseAfter=self.base))
        self.schedule(b.minute)
        self.market_reason = None

    def advance(self, b):
        if self.ready is None:
            self.schedule(b.minute)
            return
        if b.minute < self.ready:
            return
        buying = self.entry is None
        if not buying and not self.market_reason and b.minute >= self.entry + self.case.max_minutes:
            self.market_reason = "72h_timeout"
            self.schedule(b.minute)
            return
        limit = self.buy if buying else self.sell
        if self.market_reason:
            if b.volume > 0:
                price = floor_step(b.open * (1 - self.case.slip_bp / 10000), self.rules.tick)
                qty = self.rules.quantity(self.base, price)
                if qty:
                    self.fill(b, qty, price, self.market_reason, b.open)
            return
        if not self.resting:
            if buying and b.open <= limit:
                self.schedule(b.minute)
                return
            if not buying and b.open >= limit:
                self.market_reason = "recovered_before_ask"
                self.schedule(b.minute)
                return
            self.resting = True
        width = self.rules.tick * self.case.cross_ticks
        crossed = b.low <= limit - width + 1e-12 if buying else b.high >= limit + width - 1e-12
        if not crossed:
            return
        available = self.cash / limit if buying else self.base
        qty = self.rules.quantity(available, limit)
        opposing = b.volume - b.taker_buy if buying else b.taker_buy
        if qty and qty <= opposing * self.case.volume_share:
            self.fill(b, qty, limit, "discount_cross" if buying else "peg_recovery_cross", limit)

    def liquidation(self, close):
        price = floor_step(close * (1 - self.case.slip_bp / 10000), self.rules.tick)
        qty = self.rules.quantity(self.base, price)
        return self.cash + qty * price * (1-self.case.fee_bp/10000), (self.base-qty)*close

