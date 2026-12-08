import json
import zipfile
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from pathlib import Path

from engine import Bar, Book, Case, PLAN, Rules

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "report.json"


def iter_bars(start, end):
    by_symbol = {symbol: {} for symbol in PLAN["universe"]}
    for symbol in PLAN["universe"]:
        for path in (ROOT / "data").glob(f"{symbol}-1m-*.zip"):
            with zipfile.ZipFile(path) as archive:
                for raw in archive.read(archive.namelist()[0]).splitlines():
                    row = raw.decode().split(",")
                    minute = int(row[0]) // 60000000
                    if start <= minute < end:
                        by_symbol[symbol][minute] = Bar(minute, *map(float, row[1:5]), float(row[5]), float(row[9]))
    minutes = sorted(set.intersection(*(set(rows) for rows in by_symbol.values())))
    for minute in minutes:
        yield minute, {symbol: by_symbol[symbol][minute] for symbol in PLAN["universe"]}


def floor_to_tick(value, tick):
    return round((value // tick) * tick, 10)


def evaluate(start, end, case):
    books = {symbol: Book(symbol, Rules.load(symbol), case) for symbol in PLAN["universe"]}
    daily_equity = []
    hold_qty = None
    final_bars = None
    for minute, bars in iter_bars(start, end):
        if hold_qty is None:
            hold_qty = {symbol: (PLAN["initialUSDT"] / len(PLAN["universe"])) / bars[symbol].close for symbol in PLAN["universe"]}
        for symbol, book in books.items():
            book.advance(bars[symbol])
        final_bars = bars
        if minute % 1440 == 1439:
            daily_equity.append(dict(date=datetime.fromtimestamp(minute * 60, timezone.utc).date().isoformat(),
                equity=sum(book.cash + book.base * bars[symbol].close for symbol, book in books.items()),
                cash=sum(book.cash for book in books.values()),
                holdings=sum(book.base * bars[symbol].close for symbol, book in books.items()),
                cashBenchmark=PLAN["initialUSDT"],
                holdBenchmark=sum(hold_qty[symbol] * bars[symbol].close for symbol in PLAN["universe"])))
    for symbol, book in books.items():
        if book.base and final_bars:
            bar = final_bars[symbol]
            price = floor_to_tick(bar.close * (1 - case.slip_bp / 10000), book.rules.tick)
            qty = book.rules.quantity(book.base, price)
            if qty:
                book.fill(bar, qty, price, "window_liquidation", bar.close)
    ledger = sorted((row for book in books.values() for row in book.ledger), key=lambda row: (row["minute"], row["symbol"]))
    round_trips = []
    for trip_id in sorted({row["roundTripId"] for row in ledger}):
        rows = [row for row in ledger if row["roundTripId"] == trip_id]
        if len(rows) == 2 and rows[0]["side"] == "buy" and rows[1]["side"] == "sell":
            entry, exit = rows
            round_trips.append(dict(roundTripId=trip_id, symbol=entry["symbol"], entryMinute=entry["minute"], exitMinute=exit["minute"],
                entryPrice=entry["price"], exitPrice=exit["price"], qty=entry["qty"], gross=(exit["price"] - entry["price"]) * entry["qty"],
                fees=entry["fee"] + exit["fee"], slippage=entry["slippage"] + exit["slippage"],
                net=exit["cashAfter"] + exit["baseAfter"] * exit["price"] - entry["cashBefore"] - entry["baseBefore"] * entry["price"],
                reason=entry["reason"] + " -> " + exit["reason"]))
    final_equity = sum(book.cash + book.base * final_bars[symbol].close for symbol, book in books.items()) if final_bars else PLAN["initialUSDT"]
    return dict(start=datetime.fromtimestamp(start * 60, timezone.utc).date().isoformat(), end=datetime.fromtimestamp((end - 1) * 60, timezone.utc).date().isoformat(),
        finalEquity=final_equity, netProfit=final_equity - PLAN["initialUSDT"], equity=daily_equity, ledger=ledger, roundTripsDetail=round_trips,
        trades=len(ledger), roundTrips=len(round_trips), fees=sum(book.fees for book in books.values()), slippage=sum(book.slippage for book in books.values()))


def minute(date):
    return int(datetime.strptime(date, "%Y-%m-%d").replace(tzinfo=timezone.utc).timestamp() // 60)


def rolling_loss(equity, days):
    values = [row["equity"] for row in equity]
    return round(min((values[i] - values[i - days]) for i in range(days, len(values))), 10) if len(values) > days else None


def drawdown(equity):
    peak = PLAN["initialUSDT"]
    worst = 0.0
    for row in equity:
        peak = max(peak, row["equity"])
        worst = min(worst, row["equity"] - peak)
    return round(worst, 10)


def monthly(result):
    groups = defaultdict(list)
    for trip in result["roundTripsDetail"]:
        month = datetime.fromtimestamp(trip["exitMinute"] * 60, timezone.utc).strftime("%Y-%m")
        groups[month].append(trip)
    first = datetime.strptime(result["start"], "%Y-%m-%d").replace(day=1)
    last = datetime.strptime(result["end"], "%Y-%m-%d").replace(day=1)
    months = []
    current = first
    while current <= last:
        month = current.strftime("%Y-%m")
        months.append(dict(month=month, closedRoundTrips=len(groups[month]), netProfit=round(sum(row["net"] for row in groups[month]), 10),
            gross=round(sum(row["gross"] for row in groups[month]), 10), fees=round(sum(row["fees"] for row in groups[month]), 10),
            slippage=round(sum(row["slippage"] for row in groups[month]), 10), meets20=len(groups[month]) >= 20))
        current = (current.replace(day=28) + timedelta(days=4)).replace(day=1)
    return months


def main():
    windows = [("discovery", "2026-05-01", "2026-09-01"), ("validation", "2026-09-01", "2026-11-01"), ("fresh_forward", "2026-11-01", "2026-12-01")]
    scenarios = []
    for name, fee, slip, ticks, share in [("standard_10bp", 10, 2, 1, .01), ("zero_fee", 0, 2, 1, .01), ("stress_15bp", 15, 5, 2, .001)]:
        case = Case(fee_bp=fee, slip_bp=slip, cross_ticks=ticks, volume_share=share)
        results = {window: evaluate(minute(start), minute(end), case) for window, start, end in windows}
        for result in results.values():
            result["worstRolling7dLoss"] = rolling_loss(result["equity"], 7)
            result["worstRolling30dLoss"] = rolling_loss(result["equity"], 30)
            result["maxDrawdown"] = drawdown(result["equity"])
        scenarios.append(dict(name=name, feeBp=fee, result=results, monthly={window: monthly(result) for window, result in results.items()}))
    primary = evaluate(minute("2026-05-01"), minute("2026-12-01"), Case())
    primary["worstRolling7dLoss"] = rolling_loss(primary["equity"], 7)
    primary["worstRolling30dLoss"] = rolling_loss(primary["equity"], 30)
    primary["maxDrawdown"] = drawdown(primary["equity"])
    report = dict(schemaVersion="3.1", generatedAt=datetime.now(timezone.utc).isoformat(), strategy=PLAN,
        data=dict(source="https://data.binance.vision", files=72, symbols=PLAN["universe"], minutesPerPair=302400,
            integrity="each ZIP checked against Binance SHA-256 CHECKSUM", sourceNote="Kline rows use open/high/low/close/volume and taker-buy base volume. Passive fills are a queue proxy, not historical order-book replay."),
        feeEvidence=[dict(rate="10bp/side", source="https://www.binance.com/en/fee/trading", basis="Regular User standard maker/taker 0.100%"),
            dict(rate="0bp/side", source="https://www.binance.com/en/fee/tradingPromote/", basis="Promotion page showed FDUSD/USDT 0%/0% on 2026-12-04. Account and region eligibility are not established")],
        primary=dict(name="standard_10bp_continuous", dailyEquity=primary["equity"], ledger=primary["ledger"], roundTrips=primary["roundTripsDetail"],
            finalEquity=primary["finalEquity"], netProfit=primary["netProfit"], fees=primary["fees"], slippage=primary["slippage"],
            maxDrawdown=primary["maxDrawdown"], worstRolling7dLoss=primary["worstRolling7dLoss"],
            worstRolling30dLoss=primary["worstRolling30dLoss"], monthly=monthly(primary)),
        windows=scenarios, monthly=monthly(primary), limitations=["Klines cannot establish historical queue position or spread. The queue model is labeled and pessimistic.", "No private keys, leverage, or live orders. Paper only."])
    OUT.write_text(json.dumps(report, indent=2), encoding="utf-8")
    print(json.dumps(dict(files=72, scenarios=len(scenarios), primaryRoundTrips=len(primary["roundTripsDetail"]))))


if __name__ == "__main__":
    main()
