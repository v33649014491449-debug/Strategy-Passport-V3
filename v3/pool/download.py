"""Read-only capture of BNB Smart Chain logs. Python 3.10+, standard library."""
import gzip
import json
from pathlib import Path
from urllib.request import Request, urlopen

ROOT = Path(__file__).resolve().parent
ENDPOINT = "https://portal.sqd.dev/datasets/binance-mainnet/stream"
ADDRESS = "0x18b2a687610328590bc8f2e5fedde3b582a49cda"
TOPICS = {
    "start": "0x939f42374aa9bf1d8d8cd56d8a9110cb040cd8dfeae44080c6fcf2645e51b452",
    "lock": "0x482e76a65b448a42deef26e99e58fb20c85e26f075defff8df6aa80459b39006",
    "end": "0xb6ff1fe915db84788cbbbc017f0d2bef9485fad9fd0bd8ce9340fde0d8410dd8",
    "bull": "0x438122d8cff518d18388099a5181f0d17a12b4f1b55faedf6e4a6acee0060c12",
    "bear": "0x0d8c1fe3e67ab767116a81f122b83c2557a8c2564019cb7c4f83de1aeb1f1f0d",
    "rewards": "0x6dfdfcb09c8804d0058826cd2539f1acfbe3cb887c9be03d928035bce0f1a58d",
    "minimum": "0x90eb87c560a0213754ceb3a7fa3012f01acab0a35602c1e1995adf69dabc9d50",
    "interval": "0xe60149e0431fec12df63dfab5fce2a9cefe9a4d3df5f41cb626f579ae1f2b91a",
    "fee": "0xb1c4ee38d35556741133da7ff9b6f7ab0fa88d0406133126ff128f635490a857",
}


def capture(first, last, topics):
    rows = []
    while first <= last:
        query = {
            "type": "evm", "fromBlock": first, "toBlock": last,
            "logs": [{"address": [ADDRESS], "topic0": topics}],
            "fields": {
                "block": {"number": True, "timestamp": True, "hash": True},
                "log": {key: True for key in ("address", "topics", "data", "transactionHash", "logIndex")},
            },
        }
        request = Request(ENDPOINT, data=json.dumps(query).encode(),
                          headers={"Content-Type": "application/json", "User-Agent": "pool-history/1"})
        with urlopen(request, timeout=60) as response:
            blocks = [json.loads(line) for line in response if line.strip()]
        numbers = [block["header"]["number"] for block in blocks]
        if not numbers or numbers != sorted(set(numbers)) or not first <= numbers[0] <= numbers[-1] <= last:
            raise ValueError("Incomplete or unordered archive response")
        rows.extend(block for block in blocks if block.get("logs"))
        first = numbers[-1] + 1
    return rows


if __name__ == "__main__":
    # 13,969,660 is the last block before 2022-01-01 UTC. Warm up & drain.
    blocks = capture(13969300, 13974660, list(TOPICS.values()))
    payload = json.dumps(blocks, separators=(",", ":"), sort_keys=True).encode()
    dest = ROOT / "events.json.gz"
    dest.write_bytes(gzip.compress(payload, mtime=0))
    print(len(blocks), "event-bearing blocks")
