"""Reproducible historical study for the PancakeSwap Prediction V2 pool."""

from __future__ import annotations

import csv
import gzip
import hashlib
import json
from bisect import bisect_right
from dataclasses import dataclass
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import Any


ROOT = Path(__file__).resolve().parent
DATA_PATH = ROOT / "rounds.csv.gz"
REPORT_PATH = ROOT / "report.json"
UTC = timezone.utc

INITIAL_BANKROLL_USD = 40.0
STAKE_USD = 5.0
DECISION_INTERVAL_SECONDS = 6 * 60 * 60
MIN_LOCK_BUFFER_SECONDS = 15
GAS_PRICE_GWEI = 5.0
BET_GAS_UNITS = 127_363
CLAIM_GAS_UNITS = 94_070
BENCHMARK_SEED = "20261204"
WEI_PER_BNB = 10**18


def utc_timestamp(value: int) -> str:
    return datetime.fromtimestamp(value, UTC).isoformat().replace("+00:00", "Z")


def utc_day(value: int) -> date:
    return datetime.fromtimestamp(value, UTC).date()


def parse_amount(value: str) -> float:
    return float(value.replace("E", "e")) / WEI_PER_BNB


def rounded(value: float, digits: int = 8) -> float:
    if abs(value) < 0.5 * 10 ** (-digits):
        return 0.0
    return round(value, digits)


@dataclass(frozen=True)
class Round:
    epoch: int
    start: int
    lock: int
    close: int
    lock_price: int
    close_price: int
    total_bnb: float
    bull_bnb: float
    bear_bnb: float
    reward_base_bnb: float
    reward_bnb: float
    oracle_called: bool

    @property
    def outcome(self) -> str:
        if not self.oracle_called:
            return "REFUND"
        if self.close_price == self.lock_price:
            return "TIE"
        return "UP" if self.close_price > self.lock_price else "DOWN"

    @property
    def fee_rate(self) -> float:
        if self.total_bnb <= 0:
            return 0.0
        return max(0.0, min(1.0, 1.0 - self.reward_bnb / self.total_bnb))


def load_rounds() -> list[Round]:
    rounds: list[Round] = []
    with gzip.open(DATA_PATH, "rt", newline="", encoding="utf-8") as handle:
        for row in csv.DictReader(handle):
            rounds.append(
                Round(
                    epoch=int(row["epoch"]),
                    start=int(row["startTimestamp"]),
                    lock=int(row["lockTimestamp"]),
                    close=int(row["closeTimestamp"]),
                    lock_price=int(row["lockPrice"]),
                    close_price=int(row["closePrice"]),
                    total_bnb=parse_amount(row["totalAmount"]),
                    bull_bnb=parse_amount(row["bullAmount"]),
                    bear_bnb=parse_amount(row["bearAmount"]),
                    reward_base_bnb=parse_amount(row["rewardBaseCalAmount"]),
                    reward_bnb=parse_amount(row["rewardAmount"]),
                    oracle_called=row["oracleCalled"].strip().lower() == "true",
                )
            )
    return rounds


def validate_rounds(rounds: list[Round]) -> dict[str, Any]:
    epochs = [item.epoch for item in rounds]
    starts = [item.start for item in rounds]
    closes = [item.close for item in rounds]
    timestamp_errors = [
        item.epoch
        for item in rounds
        if not (item.start < item.lock < item.close)
    ]
    amount_errors = [
        item.epoch
        for item in rounds
        if item.total_bnb < 0
        or item.bull_bnb < 0
        or item.bear_bnb < 0
        or item.reward_bnb < 0
        or item.reward_bnb > item.total_bnb * 1.00001
    ]
    approximate_pool_checks = [
        abs(item.bull_bnb + item.bear_bnb - item.total_bnb)
        / max(item.total_bnb, 1e-18)
        for item in rounds
        if item.total_bnb > 0
    ]
    return {
        "rowCount": len(rounds),
        "epochRange": [epochs[0], epochs[-1]],
        "epochsConsecutive": epochs == list(range(epochs[0], epochs[-1] + 1)),
        "startTimestampsStrictlyIncreasing": starts == sorted(starts)
        and len(set(starts)) == len(starts),
        "closeTimestampsNondecreasing": closes == sorted(closes),
        "timestampOrderErrors": len(timestamp_errors),
        "amountErrors": len(amount_errors),
        "oracleCalledFalseRows": sum(not item.oracle_called for item in rounds),
        "exactTieRows": sum(item.outcome == "TIE" for item in rounds),
        "emptySideRows": sum(item.bull_bnb == 0 or item.bear_bnb == 0 for item in rounds),
        "maxRelativeBullPlusBearCheckError": rounded(max(approximate_pool_checks, default=0.0), 10),
        "datasetStartUtc": utc_timestamp(rounds[0].start),
        "datasetEndUtc": utc_timestamp(max(item.close for item in rounds)),
    }


def prior_settled_outcomes(rounds: list[Round]) -> tuple[list[int], list[Round]]:
    settled = [item for item in rounds if item.oracle_called]
    return [item.close for item in settled], settled


def current_round_at(rounds: list[Round], starts: list[int], timestamp: int) -> Round | None:
    position = bisect_right(starts, timestamp) - 1
    if position < 0:
        return None
    item = rounds[position]
    if item.start <= timestamp < item.lock:
        return item
    return None


def latest_settled(
    settled_closes: list[int], settled: list[Round], timestamp: int
) -> Round | None:
    position = bisect_right(settled_closes, timestamp) - 1
    return settled[position] if position >= 0 else None


def fair_coin(seed: str, period_id: str, timestamp: int, epoch: int) -> str:
    payload = f"{seed}|{period_id}|{timestamp}|{epoch}".encode("utf-8")
    return "BULL" if int.from_bytes(hashlib.sha256(payload).digest()[:8], "big") % 2 == 0 else "BEAR"


def gas_usd(price_usd: float, units: int) -> float:
    return price_usd * units * GAS_PRICE_GWEI * 1e-9


def empty_activity() -> dict[str, float | int]:
    return {
        "decisions": 0,
        "bets": 0,
        "skippedTieSignal": 0,
        "skippedNoBettableRound": 0,
        "skippedUnderfunded": 0,
        "wins": 0,
        "losses": 0,
        "ties": 0,
        "refunds": 0,
        "claims": 0,
        "stakeUsd": 0.0,
        "payoutUsd": 0.0,
        "gasUsd": 0.0,
        "betGasUsd": 0.0,
        "claimGasUsd": 0.0,
        "netPnlUsd": 0.0,
        "feesEmbeddedInWinningPayoutUsd": 0.0,
    }


def add_activity(target: dict[str, Any], source: dict[str, Any]) -> None:
    for key, value in source.items():
        if isinstance(value, (int, float)):
            target[key] = target.get(key, 0) + value


class Account:
    def __init__(self, name: str, daily: dict[date, dict[str, Any]]):
        self.name = name
        self.daily = daily
        self.cash_usd = INITIAL_BANKROLL_USD
        self.pending: dict[int, dict[str, Any]] = {}
        self.activity = empty_activity()
        self.bankroll_at_day_end: dict[date, float] = {}
        self.stopped = False
        self.stopped_at: int | None = None

    def _day_activity(self, timestamp: int) -> dict[str, Any]:
        day = utc_day(timestamp)
        row = self.daily[day][self.name]
        return row["activity"]

    def _record(self, timestamp: int, values: dict[str, Any]) -> None:
        add_activity(self.activity, values)
        add_activity(self._day_activity(timestamp), values)

    def settle_due(self, timestamp: int) -> None:
        due = [
            position
            for position in self.pending.values()
            if position["round"].close <= timestamp
        ]
        for position in sorted(due, key=lambda item: item["round"].close):
            item = position["round"]
            stake_bnb = position["stake_bnb"]
            decision_price = position["decision_price"]
            claim_gas = position["claim_gas_usd"]
            fee_rate = item.fee_rate
            payout_usd = 0.0
            gross_payout_usd = 0.0
            result = "loss"
            if not item.oracle_called:
                payout_usd = STAKE_USD
                result = "refund"
            elif item.outcome == "TIE":
                result = "tie"
            else:
                winning_side_bnb = item.reward_base_bnb
                if position["side"] == ("BULL" if item.outcome == "UP" else "BEAR"):
                    total_after_bet = item.total_bnb + stake_bnb
                    side_after_bet = winning_side_bnb + stake_bnb
                    gross_bnb = total_after_bet * stake_bnb / max(side_after_bet, 1e-30)
                    gross_payout_usd = gross_bnb * decision_price
                    payout_usd = gross_payout_usd * (1.0 - fee_rate)
                    result = "win"

            self.cash_usd += payout_usd
            self.pending.pop(item.epoch)
            result_count_key = {
                "win": "wins",
                "loss": "losses",
                "tie": "ties",
                "refund": "refunds",
            }[result]
            if result in ("win", "refund"):
                self._record(
                    item.close,
                    {
                        "claims": 1,
                        "claimGasUsd": claim_gas,
                        "gasUsd": claim_gas,
                        "payoutUsd": payout_usd,
                        "netPnlUsd": payout_usd - claim_gas,
                        "feesEmbeddedInWinningPayoutUsd": max(0.0, gross_payout_usd - payout_usd),
                        result_count_key: 1,
                    },
                )
            else:
                self.cash_usd += claim_gas
                self._record(item.close, {result_count_key: 1})

    def bankroll_usd(self) -> float:
        return self.cash_usd + sum(
            item["stake_usd"] + item["claim_gas_usd"] for item in self.pending.values()
        )

    def pending_stake_usd(self) -> float:
        return sum(item["stake_usd"] for item in self.pending.values())

    def place_bet(self, timestamp: int, item: Round, side: str, decision_price: float) -> None:
        bet_gas = gas_usd(decision_price, BET_GAS_UNITS)
        claim_gas = gas_usd(decision_price, CLAIM_GAS_UNITS)
        required_cash = STAKE_USD + bet_gas + claim_gas
        if self.cash_usd + 1e-10 < required_cash:
            self._record(timestamp, {"skippedUnderfunded": 1})
            self.stopped = True
            self.stopped_at = timestamp
            return

        self.cash_usd -= required_cash
        self.pending[item.epoch] = {
            "round": item,
            "side": side,
            "stake_usd": STAKE_USD,
            "stake_bnb": STAKE_USD / decision_price,
            "decision_price": decision_price,
            "claim_gas_usd": claim_gas,
        }
        self._record(
            timestamp,
            {
                "bets": 1,
                "stakeUsd": STAKE_USD,
                "betGasUsd": bet_gas,
                "gasUsd": bet_gas,
                "netPnlUsd": -STAKE_USD - bet_gas,
            },
        )


def day_template(days: list[date]) -> dict[date, dict[str, Any]]:
    result: dict[date, dict[str, Any]] = {}
    for day in days:
        result[day] = {
            "strategy": {"activity": empty_activity()},
            "benchmark": {"activity": empty_activity()},
        }
    return result


def account_day_snapshot(account: Account, day: date) -> dict[str, Any]:
    row = account.daily[day][account.name]
    activity = row["activity"]
    return {
        "bankrollUsd": rounded(account.bankroll_at_day_end[day]),
        "availableCashUsd": rounded(row["cashAtDayEnd"]),
        "pendingStakeUsd": rounded(row["pendingStakeAtDayEnd"]),
        "activity": {
            key: rounded(value) if isinstance(value, float) else value
            for key, value in activity.items()
        },
    }


def simulate_period(
    period_id: str,
    start: int,
    end: int,
    rounds: list[Round],
    starts: list[int],
    settled_closes: list[int],
    settled: list[Round],
) -> dict[str, Any]:
    start_day = utc_day(start)
    end_day = utc_day(end - 1)
    days = [start_day + timedelta(days=index) for index in range((end_day - start_day).days + 1)]
    daily = day_template(days)
    accounts = {
        "strategy": Account("strategy", daily),
        "benchmark": Account("benchmark", daily),
    }
    decisions = list(range(start - (start % DECISION_INTERVAL_SECONDS), end, DECISION_INTERVAL_SECONDS))
    decisions = [timestamp for timestamp in decisions if start <= timestamp < end]
    all_decision_count = 0

    for day in days:
        day_start = timestamp_for_day(day)
        day_end = timestamp_for_day(day + timedelta(days=1))
        for timestamp in (item for item in decisions if day_start <= item < day_end):
            all_decision_count += 1
            for account in accounts.values():
                account.settle_due(timestamp)
            item = current_round_at(rounds, starts, timestamp)
            signal = latest_settled(settled_closes, settled, timestamp)
            for account in accounts.values():
                account._record(timestamp, {"decisions": 1})
            if item is None or item.lock - timestamp < MIN_LOCK_BUFFER_SECONDS:
                for account in accounts.values():
                    account._record(timestamp, {"skippedNoBettableRound": 1})
                continue
            if signal is None or signal.outcome not in ("UP", "DOWN"):
                for account in accounts.values():
                    account._record(timestamp, {"skippedTieSignal": 1})
                continue
            decision_price = signal.close_price / 1e8
            strategy_side = "BEAR" if signal.outcome == "UP" else "BULL"
            benchmark_side = fair_coin(BENCHMARK_SEED, period_id, timestamp, item.epoch)
            if not accounts["strategy"].stopped:
                accounts["strategy"].place_bet(timestamp, item, strategy_side, decision_price)
            if not accounts["benchmark"].stopped:
                accounts["benchmark"].place_bet(timestamp, item, benchmark_side, decision_price)

        for account in accounts.values():
            account.settle_due(day_end)
            daily[day][account.name]["cashAtDayEnd"] = account.cash_usd
            daily[day][account.name]["pendingStakeAtDayEnd"] = account.pending_stake_usd()
            daily[day][account.name]["bankrollAtDayEnd"] = account.bankroll_usd()
            account.bankroll_at_day_end[day] = account.bankroll_usd()

    # A current round lasts only a few minutes, so all period decisions should be settled by midnight.
    for account in accounts.values():
        account.settle_due(end + 3600)

    daily_points = []
    for day in days:
        daily_points.append(
            {
                "dateUtc": day.isoformat(),
                "strategy": account_day_snapshot(accounts["strategy"], day),
                "benchmark": account_day_snapshot(accounts["benchmark"], day),
            }
        )

    summaries: dict[str, Any] = {}
    for name, account in accounts.items():
        max_bankroll = INITIAL_BANKROLL_USD
        max_drawdown = 0.0
        for day in days:
            max_bankroll = max(max_bankroll, account.bankroll_at_day_end[day])
            max_drawdown = max(max_drawdown, max_bankroll - account.bankroll_at_day_end[day])
        summaries[name] = {
            "startingBankrollUsd": INITIAL_BANKROLL_USD,
            "endingBankrollUsd": rounded(account.bankroll_usd()),
            "netProfitUsd": rounded(account.bankroll_usd() - INITIAL_BANKROLL_USD),
            "returnPct": rounded((account.bankroll_usd() / INITIAL_BANKROLL_USD - 1.0) * 100.0, 6),
            "maxDrawdownUsd": rounded(max_drawdown),
            "activity": {
                key: rounded(value) if isinstance(value, float) else value
                for key, value in account.activity.items()
            },
            "stoppedTrading": account.stopped,
            "stoppedAtUtc": utc_timestamp(account.stopped_at) if account.stopped_at else None,
            "openPositionsAtEnd": len(account.pending),
            "availableCashAtEndUsd": rounded(account.cash_usd),
        }

    return {
        "id": period_id,
        "periodType": (
            "last complete UTC month"
            if period_id == "last_complete_month_30d"
            else "7-day"
            if period_id == "last_complete_month_7d"
            else "independent 30-day"
        ),
        "actualUtcDays": len(days),
        "startUtc": utc_timestamp(start),
        "endExclusiveUtc": utc_timestamp(end),
        "decisionIntervalMinutes": DECISION_INTERVAL_SECONDS // 60,
        "summary": summaries,
        "daily": daily_points,
        "decisionCount": all_decision_count,
    }


def last_complete_month(rounds: list[Round]) -> tuple[date, date]:
    latest_day = utc_day(max(item.close for item in rounds))
    first_of_latest_month = date(latest_day.year, latest_day.month, 1)
    month_end = first_of_latest_month
    previous_month_end = month_end - timedelta(days=1)
    return date(previous_month_end.year, previous_month_end.month, 1), month_end


def timestamp_for_day(day: date) -> int:
    return int(datetime.combine(day, datetime.min.time(), UTC).timestamp())


def build_periods(rounds: list[Round]) -> list[tuple[str, int, int]]:
    month_start, month_end = last_complete_month(rounds)
    periods = [
        ("last_complete_month_30d", timestamp_for_day(month_start), timestamp_for_day(month_end)),
        ("last_complete_month_7d", timestamp_for_day(month_end - timedelta(days=7)), timestamp_for_day(month_end)),
    ]
    # Fifteen fixed, non-overlapping 30-day windows immediately before the final complete month.
    anchor = month_start - timedelta(days=15 * 30)
    for index in range(15):
        window_start = anchor + timedelta(days=index * 30)
        window_end = window_start + timedelta(days=30)
        periods.append((f"independent_30d_{index + 1:02d}", timestamp_for_day(window_start), timestamp_for_day(window_end)))
    return periods


def source_metadata() -> dict[str, Any]:
    sha256 = hashlib.sha256(DATA_PATH.read_bytes()).hexdigest()
    return {
        "files": [
            {"path": "rounds.csv.gz", "sha256": sha256},
            {"path": "source-rounds-README.md", "role": "schema and outcome definitions"},
            {"path": "download.py", "role": "archive capture script"},
            {"path": "study.py", "role": "reproduction script"},
        ],
        "contract": {
            "name": "PancakePredictionV2",
            "chain": "BNB Smart Chain",
            "address": "0x18B2A687610328590Bc8F2e5fEdDe3b582A49cdA",
        },
        "externalReferences": [
            "https://docs.pancakeswap.finance/play/prediction/prediction-faq",
            "https://bscscan.com/tx/0xb75014370e175a0ec4f7905e461cc93ea00f200aa96d7d3de3539e16d9324baa",
            "https://bscscan.com/tx/0x49f3c85ebfe4be47bc1fddd87ec7c4491937561e42b7ec9b730e7e3fad6a1136",
        ],
    }


def main() -> None:
    rounds = load_rounds()
    validation = validate_rounds(rounds)
    if (
        not validation["epochsConsecutive"]
        or not validation["closeTimestampsNondecreasing"]
        or validation["timestampOrderErrors"]
        or validation["amountErrors"]
    ):
        raise ValueError(f"round validation failed: {validation}")
    starts = [item.start for item in rounds]
    settled_closes, settled = prior_settled_outcomes(rounds)
    period_results = [
        simulate_period(period_id, start, end, rounds, starts, settled_closes, settled)
        for period_id, start, end in build_periods(rounds)
    ]
    if any(period["summary"][name]["openPositionsAtEnd"] for period in period_results for name in ("strategy", "benchmark")):
        raise ValueError("period ended with open positions")
    if any(
        point[name]["availableCashUsd"] < -1e-8
        for period in period_results
        for point in period["daily"]
        for name in ("strategy", "benchmark")
    ):
        raise ValueError("negative available cash")

    last_month_start, last_month_end = last_complete_month(rounds)
    sample_price = max(item.close_price for item in rounds if item.close_price > 0) / 1e8
    report = {
        "schemaVersion": "pool-study-v1",
        "generatedAtUtc": datetime.now(UTC).isoformat().replace("+00:00", "Z"),
        "lastCompleteUtcMonth": {
            "label": f"{last_month_start.year:04d}-{last_month_start.month:02d}",
            "startUtc": utc_timestamp(timestamp_for_day(last_month_start)),
            "endExclusiveUtc": utc_timestamp(timestamp_for_day(last_month_end)),
            "selectionRule": "latest calendar month whose end precedes the dataset's latest round close",
        },
        "protocol": {
            "unit": "U, modeled as a USD-pegged stable unit with 1 U = 1 USD",
            "initialBankrollUsd": INITIAL_BANKROLL_USD,
            "stakeUsd": STAKE_USD,
            "decisionIntervalMinutes": DECISION_INTERVAL_SECONDS // 60,
            "decisionTimesUtc": "00:00, 06:00, 12:00, 18:00",
            "independentWindowSelection": "15 fixed non-overlapping 30-day UTC windows immediately preceding 2023-01-01, built backward from the last complete month boundary and included without outcome-based selection.",
            "entryRule": "At each fixed UTC cutoff, use the most recent oracleCalled=true round with closeTimestamp <= cutoff. Bet the opposite side in the current round when at least 15 seconds remain before lock.",
            "tieSignalRule": "An exact prior Chainlink tie produces no signal and skips the decision. An exact tie in the bet round loses the stake because the source README says the house keeps the pool.",
            "refundRule": "oracleCalled=false returns the stake and requires a claim transaction.",
            "underfundedRule": "Before each bet, require stake plus bet gas plus reserved one-round claim gas in available cash. On failure, stop trading for that account for the rest of the period.",
            "poolAccounting": "Use the observed final round pool as the pre-trade pool, add the hypothetical stake to total and the selected side, use rewardBaseCalAmount plus the hypothetical stake as the winning-side denominator, and scale the observed distributed-pool ratio rewardAmount/totalAmount to the enlarged pool.",
            "conversion": "The latest settled closePrice is the BNB/USD price known at the decision. The 5 USD stake, payout and both gas charges are valued at that decision price, with no later BNB mark-to-market.",
            "thresholdVsCosts": {
                "formula": "winning gross payout ratio after the 3% pool fee must exceed 1 + (betGasUsd + claimGasUsd) / stakeUsd",
                "gasCostsDependOnDecisionPrice": True,
                "betGasUnits": BET_GAS_UNITS,
                "claimGasUnits": CLAIM_GAS_UNITS,
                "gasPriceGwei": GAS_PRICE_GWEI,
                "illustrativePriceUsdPerBnb": rounded(sample_price, 6),
                "illustrativeBetGasUsd": rounded(gas_usd(sample_price, BET_GAS_UNITS), 8),
                "illustrativeClaimGasUsd": rounded(gas_usd(sample_price, CLAIM_GAS_UNITS), 8),
                "illustrativeBreakEvenTotalPayoutRatio": rounded(1 + (gas_usd(sample_price, BET_GAS_UNITS) + gas_usd(sample_price, CLAIM_GAS_UNITS)) / STAKE_USD, 8),
            },
            "benchmark": {
                "type": "fair coin",
                "seed": BENCHMARK_SEED,
                "hash": "SHA-256(seed|periodId|decisionTimestamp|epoch), first 8 bytes modulo 2",
                "opportunitySet": "same eligible UTC cutoffs and current rounds as the strategy, before account-specific underfunding stops",
            },
        },
        "source": source_metadata(),
        "validation": {
            **validation,
            "chronologyChecks": [
                "signals use only settled rounds with closeTimestamp <= decision cutoff",
                "current bet round requires startTimestamp <= cutoff < lockTimestamp",
                "all decisions are processed in ascending UTC timestamp order",
                "all period positions settle before the period result is emitted",
            ],
            "accountingChecks": [
                "available cash never falls below zero",
                "each period starts at the 40 USD cap",
                "claim gas is reserved before each bet and released on loss or tie",
                "refunds are returned only for oracleCalled=false rows",
            ],
            "gasCheck": "The bet gas unit assumption is taken from the linked Jan 2023 BscScan bet transaction. The claim gas unit assumption is taken from linked one-round claim transactions. Both use the fixed 5 Gwei assumption for reproducibility.",
        },
        "periods": period_results,
        "limitations": [
            "The export stores pool amounts in scientific notation with about six significant digits, so amounts have roughly 1e-6 relative error.",
            "The export gives final round pools, not the pool state at each possible entry second. The simulation therefore treats the observed final pool as the pre-trade pool and adds the hypothetical stake.",
            "Gas is modeled with fixed observed gas units and 5 Gwei. One claim per winning or refunded round is assumed, so claim batching could reduce real costs.",
            "All BNB amounts are converted to USD at the last settled Chainlink price known at the decision. BNB price movement between bet and claim is not marked to market.",
            "The history covers 26 Aug 2021 through 6 Feb 2023 for one BNB/USD contract and cannot establish present-day performance.",
            "No failed transaction, nonce delay, wallet-level balance transfer, or execution slippage is modeled.",
        ],
    }
    REPORT_PATH.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")
    print(json.dumps({"report": str(REPORT_PATH), "periods": len(period_results), "rows": len(rounds)}))


if __name__ == "__main__":
    main()
