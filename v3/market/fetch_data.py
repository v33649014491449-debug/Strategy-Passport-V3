"""Download only public spot archives and symbol filters. Existing bundles are hash-pinned."""
import calendar
import hashlib
import json
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parent
DATA = ROOT / "data"
PLAN = json.loads((ROOT / "protocol.json").read_text())
BASE = "https://data.binance.vision/data/spot"
FILTER_URL = "https://data-api.binance.vision/api/v3/exchangeInfo?symbol="


def request(url):
    for attempt in range(3):
        try:
            with urlopen(url, timeout=30) as response:
                return response.read()
        except OSError:
            if attempt == 2:
                raise
            time.sleep(attempt + 1)


def entries():
    for symbol in PLAN["universe"]:
        for month in range(5, 12):
            dates = [f"2026-{month:02}"]
            kind = "monthly"
            if month == 11:
                kind = "daily"
                dates = [f"2026-11-{day:02}" for day in range(1, 31)]
            for date in dates:
                name = f"{symbol}-1m-{date}.zip"
                yield symbol, date, name, f"{BASE}/{kind}/klines/{symbol}/1m/{name}"


def fetch(entry):
    symbol, date, name, url = entry
    path = DATA / name
    digest_path = DATA / (name + ".CHECKSUM")
    if not digest_path.exists():
        digest_path.write_bytes(request(url + ".CHECKSUM"))
    expected = digest_path.read_text().split()[0]
    data = path.read_bytes() if path.exists() else request(url)
    if hashlib.sha256(data).hexdigest() != expected:
        raise ValueError(f"SHA-256 mismatch: {name}")
    if not path.exists():
        path.write_bytes(data)
    return dict(symbol=symbol, period=date, file=name, url=url, sha256=expected)


def main():
    DATA.mkdir(exist_ok=True)
    with ThreadPoolExecutor(max_workers=8) as pool:
        files = list(pool.map(fetch, entries()))
    for symbol in PLAN["universe"]:
        path = DATA / (symbol + "-filters.json")
        if not path.exists():
            payload = json.loads(request(FILTER_URL + symbol))
            info = payload["symbols"][0]
            if info["symbol"] != symbol:
                raise ValueError("wrong symbol")
            path.write_text(json.dumps(dict(source=FILTER_URL + symbol,
                serverTime=payload.get("serverTime"), symbol=symbol, filters=info["filters"]), indent=2))
    (DATA / "manifest.json").write_text(json.dumps(files, indent=2))
    print(f"Verified {len(files)} public archives")


if __name__ == "__main__":
    main()

