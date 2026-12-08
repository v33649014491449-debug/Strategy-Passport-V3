# Strategy Passport V3 · 策略擂台

![Strategy Passport V3 Cover](docs/Strategy-Passport-Cover.png)

> **Binance Wallet × BNB Chain Agent ID Hackathon**  
> A **BNB Chain SPACE ID Agent ID (ERC-721)** gated, **40 USDT-capped** real-ledger strategy replay & verifiable SHA-256 audit arena.

## Quick Links

- **Live Web App (中文主站)**: https://strategy-passport-bnb.pages.dev/
- **Live Web App (English Judge View)**: https://strategy-passport-bnb.pages.dev/?lang=en
- **Demo Video (~49s HD with Subtitles)**: https://strategy-passport-bnb.pages.dev/demo.html ([Direct MP4](https://strategy-passport-bnb.pages.dev/demo.mp4))
- **5-Page Pitch Deck (PDF)**: https://strategy-passport-bnb.pages.dev/pitch.pdf
- **Verified BSC Mainnet Contract (`StrategyPassportV3`)**: https://bscscan.com/address/0x196BEeE387d9B85C4Cd231546F6376c7A465883F#code
- **Official SPACE ID Agent ID Registry (BSC Mainnet 56)**: https://bscscan.com/address/0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F
- **V2 Combo Arena Archive**: https://strategy-passport-bnb.pages.dev/legacy-v2.html

---

## What Problem It Solves

1. **Micro-Cap Fee & Slippage Illusion**: Retail traders often equate guessing price direction with making money, overlooking how 10–15 bp/side fees, queue slippage, and gas quietly turn micro-cap (≤40 USDT) trades into net losses.
2. **Black-Box, Sybil-Prone Paper Contests**: Most paper-trading competitions run unverifiable off-chain scoring and are trivially gamed by multi-wallet scripts.

## Deep BNB Chain Agent ID Integration (`StrategyPassportV3.sol`)

Single-file, MIT-licensed, non-custodial, strictly zero-value Solidity `^0.8.24` contract verified on BscScan:

- **On-Chain Sybil-Resistant Gate (`onlyAgentIdHolder`)**: Calls official SPACE ID Agent ID ERC-721 `balanceOf(msg.sender) > 0` (`0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F`) on both `registerStrategy()` and `recordAuditReceipt()`. Non-holders revert immediately with `AgentIdRequired()`.
- **40 USDT Micro-Cap Discipline On-Chain**: Enforces `1 <= capitalUsdt <= 40` (`CapitalOutOfBounds()` revert otherwise) across 6 real-ledger strategy lanes (`0..5`), with per-round deduplication and live `uniqueParticipants` telemetry.
- **Verifiable SHA-256 Audit Receipts**: Participants replay real Binance 1m klines, spot-perp funding carry, or 144,000 PancakeSwap Prediction V2 rounds in the browser, export canonical JSON with browser-native SHA-256 digests, and optionally anchor receipts on BNB Chain via `recordAuditReceipt()`.
- **Strict Hackathon Compliance**: Zero value transfer (`non-payable`), zero token approvals, zero session custody, standard EIP-1193 / EIP-6963 user-confirmed wallet interaction (no Agentic Wallet QR/pairing login, no wallet reverse-lookup, no yield promises).

---

## 6 Real-Ledger Strategy Lanes (40 U Cap)

| Lane | Data Source | Audit Verdict |
| --- | --- | --- |
| Stablecoin Depeg Reversion · Standard Fee (10 bp) | Binance Public 1m Klines | Failed Cost Hurdle (39.79–39.98 U) |
| Stablecoin Depeg Reversion · FDUSD 0-Fee Promo | Binance Public 1m Klines | Fee-Conditional (39.98–40.09 U) |
| Stablecoin Depeg Reversion · Stress Cost (15 bp) | Binance Public 1m Klines | Failed Cost Hurdle (39.69–39.93 U) |
| DOGE Spot-Perp Funding Carry | Binance Spot + USD-M Funding | Near Cash / Market-Neutral |
| XRP Spot-Perp Funding Carry | Binance Spot + USD-M Funding | Near Cash / Market-Neutral |
| BNB Prediction Pool · Historical Scenario | PancakeSwap V2 (144,000 rounds) | Scenario Only (missing pre-lock pool snapshots) |

---

## Local Verification & Testing

```bash
npm ci
npm test                                                      # 26 Node + EVM contract unit tests (incl. StrategyPassportV3)
node --test v3/carry/ledger.test.mjs v3/relative/*.test.mjs   # 4 V3 ledger tests
python -m unittest v3/market/test_market.py                   # 1 Python execution engine test
node test/browser-v3.mjs                                      # Desktop 1440px + Mobile 390px + EN/ZH + Live BSC RPC
```

## Repository Structure

```text
contracts/
  StrategyPassportV3.sol                       # Mainnet deployed & BscScan verified contract (MIT)
  StrategyPassportV3.bscscan-standard-input.json
scripts/
  deploy-bsc.mjs                               # Zero-secret env-driven deployment helper
v3/
  app/                                         # Zero-backend bilingual web app (HTML/CSS/JS + real ledger data)
  market/ carry/ pool/ relative/               # Reproducible backtest engines & unit tests
test/
  v3-contract.test.mjs                         # EVM unit tests for StrategyPassportV3
  browser-v3.mjs                               # Playwright headless Chrome E2E verification
docs/
  Strategy-Passport-Pitch.pdf                  # 5-page 16:9 Pitch Deck
  Strategy-Passport-V3-Demo.mp4                # 49s HD Demo Video with subtitles
  screenshots/                                 # Desktop, mobile, EN/ZH, and Agent ID gate captures
```

## License

MIT License — see [LICENSE](LICENSE).
