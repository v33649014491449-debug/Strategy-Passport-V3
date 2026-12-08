import {readFileSync, writeFileSync, mkdirSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import path from 'node:path';

const root = path.dirname(fileURLToPath(import.meta.url));
const HOUR = 3600000;
const protocol = JSON.parse(readFileSync(path.join(root, 'protocol.json')));
const utc = (s) => Date.parse(s + 'T00:00:00Z');
const round = (n) => Number(n.toFixed(10));

function readLocal(symbol) {
  const data = JSON.parse(readFileSync(path.join(root, '..', 'carry', 'data', symbol + '.json')));
  return {
    ...data,
    bars: data.bars.map((row) => [row[0], row[3], row[4], row[5], row[4], row[6]]),
    source: 'local v3/carry/data'
  };
}

async function fetchBinance(symbol, start, end) {
  const host = 'https://fapi.binance.com';
  const call = async (endpoint, query) => {
    const url = host + endpoint + '?' + new URLSearchParams(query);
    const response = await fetch(url, {signal: AbortSignal.timeout(15000)});
    if (!response.ok) throw new Error('Binance ' + response.status + ' ' + endpoint);
    return response.json();
  };
  const bars = [];
  let cursor = start;
  while (cursor < end) {
    const page = await call('/fapi/v1/klines', {symbol, interval: '1h', startTime: cursor, endTime: end - 1, limit: 1000});
    if (!page.length) throw new Error('no Binance bars for ' + symbol);
    for (const row of page) {
      const values = [row[0], row[1], row[4]].map(Number);
      if (values[0] !== cursor) throw new Error('non-contiguous ' + symbol + ' at ' + cursor);
      bars.push(values);
      cursor += HOUR;
    }
  }
  const mark = [];
  cursor = start;
  while (cursor < end) {
    const page = await call('/fapi/v1/markPriceKlines', {symbol, interval: '1h', startTime: cursor, endTime: end - 1, limit: 1000});
    if (!page.length) throw new Error('no Binance mark bars for ' + symbol);
    for (const row of page) {
      if (+row[0] !== cursor) throw new Error('non-contiguous mark ' + symbol + ' at ' + cursor);
      mark.push([+row[0], +row[2], +row[3], +row[4]]);
      cursor += HOUR;
    }
  }
  const funding = [];
  cursor = start;
  while (cursor < end) {
    const page = await call('/fapi/v1/fundingRate', {symbol, startTime: cursor, endTime: end - 1, limit: 1000});
    if (!page.length) break;
    for (const row of page) funding.push([+row.fundingTime, +row.fundingRate, +row.markPrice]);
    cursor = funding.at(-1)[0] + 1;
    if (page.length < 1000) break;
  }
  const exchangeInfo = await call('/fapi/v1/exchangeInfo', {symbol});
  return {
    symbol, start, end,
    bars: bars.map((row, i) => [...row, ...mark[i].slice(1)]),
    funding, filters: [[], exchangeInfo.symbols[0].filters], source: 'Binance USD-M futures public API'
  };
}

function mergePair(a, b, start, end) {
  const barsA = a.bars.filter((row) => row[0] >= start && row[0] < end);
  const barsB = b.bars.filter((row) => row[0] >= start && row[0] < end);
  if (barsA.length !== barsB.length || barsA.some((row, i) => row[0] !== barsB[i][0])) throw new Error('pair bars are not aligned');
  return barsA.map((row, i) => ({t: row[0], a: row, b: barsB[i]}));
}

function filterInfo(data) {
  const filters = data.filters?.[1] ?? [];
  const lot = filters.find((f) => ['LOT_SIZE', 'MARKET_LOT_SIZE'].includes(f.filterType)) ?? {minQty: '0.00000001', stepSize: '0.00000001'};
  const minimum = filters.find((f) => ['MIN_NOTIONAL', 'NOTIONAL'].includes(f.filterType));
  return {minQty: +lot.minQty, step: +lot.stepSize, minNotional: +(minimum?.notional ?? 5)};
}

function floorLot(quantity, filter) {
  return round(Math.floor((quantity + filter.step * 1e-7) / filter.step) * filter.step);
}

function fundingAt(data, t) {
  return data.funding.filter((row) => row[0] >= t && row[0] < t + 3600000);
}

function zScore(values) {
  if (values.length < 2) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  const deviation = Math.sqrt(variance);
  return deviation ? (values.at(-1) - mean) / deviation : null;
}

function actionPoint(t, nav, hold, action, reason, ledger) {
  return {
    t, nav: round(nav), hold: round(hold), action, reason,
    fees: round(ledger.fees), income: round(ledger.funding),
    basis: round(ledger.basis), slip: round(ledger.slip), roundTrips: ledger.roundTrips
  };
}

function simulate(pair, start, end, preset, label, source) {
  const allRows = pair.rows.filter((row) => row.t < end);
  const rows = allRows.filter((row) => row.t >= start);
  if (!rows.length || rows.at(-1).t + 3600000 !== end) throw new Error('missing bars in ' + label);
  const capital = protocol.capital;
  const fa = filterInfo(pair.dataA);
  const fb = filterInfo(pair.dataB);
  const ledger = {fees: 0, slip: 0, funding: 0, basis: 0, roundTrips: 0};
  const points = [];
  let cash = capital;
  let position = null;
  let peak = capital;
  let maxDrawdown = 0;
  let stopped = false;
  const ratioHistory = [];
  for (const row of allRows.filter((item) => item.t < start)) ratioHistory.push(Math.log(row.a[2] / row.b[2]));
  const holdQuantities = [
    floorLot((capital / 2) / rows[0].a[1], fa),
    floorLot((capital / 2) / rows[0].b[1], fb)
  ];
  const holdFees = holdQuantities[0] * rows[0].a[1] * protocol.benchmarkSpotFee + holdQuantities[1] * rows[0].b[1] * protocol.benchmarkSpotFee;
  const holdSlip = (holdQuantities[0] * rows[0].a[1] + holdQuantities[1] * rows[0].b[1]) * protocol.slippage;
  const holdCash = capital - holdQuantities[0] * rows[0].a[1] * (1 + protocol.benchmarkSpotFee + protocol.slippage) - holdQuantities[1] * rows[0].b[1] * (1 + protocol.benchmarkSpotFee + protocol.slippage);
  const navValue = (row) => {
    if (!position) return cash + ledger.basis + ledger.funding - ledger.fees - ledger.slip;
    const pnl = position.qa * (row.a[5] - position.entryA) + position.qb * (row.b[5] - position.entryB);
    return cash + pnl + ledger.basis + ledger.funding - ledger.fees - ledger.slip;
  };
  const holdValue = (row) => holdCash + holdQuantities[0] * row.a[2] * (1 - protocol.benchmarkSpotFee - protocol.slippage) + holdQuantities[1] * row.b[2] * (1 - protocol.benchmarkSpotFee - protocol.slippage);
  const costLegs = (qa, qb, row) => {
    const notional = qa * row.a[1] + qb * row.b[1];
    const fee = notional * protocol.futuresFee;
    const slip = notional * protocol.slippage;
    ledger.fees += fee;
    ledger.slip += slip;
  };
  const close = (row, liquidation, periodEnd) => {
    if (!position) return;
    const priceA = liquidation ? row.a[4] : (periodEnd ? row.a[2] : row.a[1]);
    const priceB = liquidation ? row.b[3] : (periodEnd ? row.b[2] : row.b[1]);
    ledger.basis += position.qa * (priceA - position.entryA) + position.qb * (priceB - position.entryB);
    const notional = Math.abs(position.qa) * priceA + Math.abs(position.qb) * priceB;
    ledger.fees += notional * protocol.futuresFee;
    ledger.slip += notional * protocol.slippage;
    if (liquidation) cash = Math.max(0, position.collateral);
    position = null;
    ledger.roundTrips += 1;
  };

  for (const row of rows) {
    const signalZ = zScore(ratioHistory.slice(-preset.window));
    let action = position ? '持有' : '空仓';
    let reason = position ? '等待比率回归或时间退出' : '等待完整滚动窗口与阈值';
    let exitedThisBar = false;
    const payments = [...fundingAt(pair.dataA, row.t), ...fundingAt(pair.dataB, row.t)];
    for (const [time, rate, mark] of payments) {
      if (!position) continue;
      const isA = pair.dataA.funding.some((item) => item[0] === time && item[1] === rate);
      ledger.funding += isA ? -position.qa * mark * rate : -position.qb * mark * rate;
      action = '资金费';
      reason = '实际结算费率按多空方向收付';
    }
    if (position) {
      const elapsed = row.t - position.openT;
      const hitExit = Math.abs(signalZ ?? 0) <= preset.exit || elapsed >= preset.maxHours;
      if (hitExit || row.t + 3600000 === end) {
        close(row, false, row.t + 3600000 === end);
        exitedThisBar = true;
        action = '平仓';
        reason = row.t + 3600000 === end ? '区间结束清算' : (elapsed >= preset.maxHours ? '达到最大持仓小时数' : 'z-score 回到退出阈值');
      }
    }
    ratioHistory.push(Math.log(row.a[2] / row.b[2]));
    if (!position && !exitedThisBar && !stopped && row.t + 3600000 < end && signalZ !== null && Math.abs(signalZ) >= preset.entry) {
      const cheapA = signalZ < 0;
      const gross = navValue(row) * protocol.legFraction;
      const qa = floorLot(gross / row.a[1], fa);
      const qb = floorLot(gross / row.b[1], fb);
      if (qa >= fa.minQty && qb >= fb.minQty && qa * row.a[1] >= fa.minNotional && qb * row.b[1] >= fb.minNotional) {
        position = {
          qa: cheapA ? qa : -qa, qb: cheapA ? -qb : qb,
          entryA: row.a[1], entryB: row.b[1],
          openT: row.t, collateral: navValue(row) - gross * 2
        };
        costLegs(qa, qb, row);
        position.gross = gross;
        action = '建仓';
        reason = cheapA ? 'A 比率便宜，等名义多 A 空 B' : 'B 比率便宜，等名义多 B 空 A';
      }
    }
    let nav = navValue(row);
    const hold = holdValue(row);
    peak = Math.max(peak, nav);
    maxDrawdown = Math.max(maxDrawdown, (peak - nav) / peak);
    if (position) {
      const worstA = position.qa > 0 ? row.a[3] : row.a[4];
      const worstB = position.qb > 0 ? row.b[3] : row.b[4];
      const margin = Math.abs(position.qa) * worstA + Math.abs(position.qb) * worstB;
      if (nav <= margin * protocol.maintenanceFraction) {
        close(row, true);
        exitedThisBar = true;
        stopped = true;
        action = '清算';
        reason = '最不利小时标记价下跨腿权益低于维持保证金';
        nav = navValue(row);
      }
    }
    points.push(actionPoint(row.t + 3600000 - 1, nav, hold, action, reason, ledger));
  }
  const last = points.at(-1);
  return {
    label, start, end, capital, net: last.nav, netProfit: round(last.nav - capital), hold: last.hold,
    fees: round(ledger.fees + holdFees), slip: round(ledger.slip + holdSlip),
    funding: round(ledger.funding), basis: round(ledger.basis),
    drawdown: round(maxDrawdown * 100), roundTrips: ledger.roundTrips, points, source
  };
}

function periods() {
  return [
    ['train', 'June-August 2026 train', '2026-06-01', '2026-09-01'],
    ['sep-oct', 'September-October 2026 holdout', '2026-09-01', '2026-11-01'],
    ['november', 'November 2026 full', '2026-11-01', '2026-12-01'],
    ['last7d', 'Last 7 complete UTC days', '2026-11-24', '2026-12-01'],
    ['full', 'June-November 2026 full', '2026-06-01', '2026-12-01'],
    ...Array.from({length: 6}, (_, i) => {
      const month = String(i + 6).padStart(2, '0');
      const next = String(i + 7).padStart(2, '0');
      return ['month-' + month, '2026-' + month, '2026-' + month + '-01', '2026-' + next + '-01'];
    })
  ].map(([id, label, start, end]) => ({id, label, start: utc(start), end: utc(end)}));
}

function sourceData(a, b, start, end) {
  return {dataA: a, dataB: b, rows: mergePair(a, b, start, end)};
}

export {simulate, sourceData, periods};

async function main() {
  const start = utc('2026-06-01');
  const end = utc('2026-12-01');
  const doge = readLocal('DOGEUSDT');
  const xrp = readLocal('XRPUSDT');
  const primary = sourceData(doge, xrp, start, end);
  const selection = [];
  for (const preset of protocol.presets) {
    const monthly = {};
    let train = null;
    for (const period of periods().filter((p) => ['month-06', 'month-07', 'month-08'].includes(p.id) || p.id === 'train')) {
      const result = simulate(primary, period.start, period.end, preset, period.label, 'local v3/carry/data actual hourly perp and signed funding');
      if (period.id === 'train') train = result;
      else monthly[period.label] = result.roundTrips;
    }
    selection.push({preset, training: {net: train.netProfit, monthTrips: monthly, qualifies: Object.values(monthly).every((trips) => trips >= protocol.minimumMonthlyClosedPairs)}});
  }
  const qualifying = selection.filter((item) => item.training.qualifies);
  const selected = (qualifying.length ? qualifying : selection).sort((a, b) => b.training.net - a.training.net)[0];
  const selectedPreset = selected.preset;
  const primaryPeriods = {};
  for (const period of periods()) primaryPeriods[period.id] = simulate(primary, period.start, period.end, selectedPreset, period.label, 'local v3/carry/data actual hourly perp and signed funding');

  const ltc = await fetchBinance('LTCUSDT', start, end);
  const bch = await fetchBinance('BCHUSDT', start, end);
  const independent = sourceData(ltc, bch, start, end);
  const independentPeriods = {};
  for (const period of periods()) independentPeriods[period.id] = simulate(independent, period.start, period.end, selectedPreset, period.label, 'Binance USD-M futures public API');
  mkdirSync(path.join(root, 'data'), {recursive: true});
  writeFileSync(path.join(root, 'data', 'LTCUSDT.json'), JSON.stringify(ltc) + '\n');
  writeFileSync(path.join(root, 'data', 'BCHUSDT.json'), JSON.stringify(bch) + '\n');
  const hashes = {};
  for (const file of ['DOGEUSDT.json', 'XRPUSDT.json']) hashes[file] = createHash('sha256').update(readFileSync(path.join(root, '..', 'carry', 'data', file))).digest('hex');
  for (const file of ['LTCUSDT.json', 'BCHUSDT.json']) hashes[file] = createHash('sha256').update(readFileSync(path.join(root, 'data', file))).digest('hex');
  const report = {
    schema: 'relative-value-v1', generatedAtUTC: new Date().toISOString(), selectedPreset,
    selection: {protocol: protocol.selection, candidates: selection, selectedTraining: selected.training},
    primary: {pair: ['DOGEUSDT', 'XRPUSDT'], periods: primaryPeriods},
    independentPair: {pair: ['LTCUSDT', 'BCHUSDT'], periods: independentPeriods},
    reproduction: {
      command: 'node backtest.mjs',
      localInputs: ['../carry/data/DOGEUSDT.json', '../carry/data/XRPUSDT.json'],
      downloadedInputs: ['data/LTCUSDT.json', 'data/BCHUSDT.json'],
      hashes,
      api: 'https://fapi.binance.com/fapi/v1/klines, /fapi/v1/markPriceKlines, /fapi/v1/fundingRate',
      limits: 'LTC/BCH were fetched once for 2026-06-01 through 2026-12-01 with bounded 15s requests. No uncontrolled search or retry loop was used.'
    }
  };
  writeFileSync(path.join(root, 'report.json'), JSON.stringify(report, null, 2) + '\n');
  console.log(JSON.stringify({selected: selectedPreset.id, selection, primary: primaryPeriods.train.netProfit, independent: independentPeriods.train.netProfit}));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {console.error(error.stack); process.exitCode = 1;});
}
