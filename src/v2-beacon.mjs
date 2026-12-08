import { bls12_381 } from '@noble/curves/bls12-381.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, hexToBytes } from '@noble/hashes/utils.js';

// https://api.drand.sh/v2/beacons/quicknet/info, bls-unchained-g1-rfc9380.
const publicKey = hexToBytes('83cf0f2896adee7eb8b5f01fcad3912212c437e0073e911fb90022d3e760183c8c4b450b6a0a6c3ac6a5776a2d1064510d1fec758c921cc22b0e17e63aaf4bcb5ed66304de9cf809bd274ca73bab4af5a6e9c76a4bc09e76eae8991ef5ece45a');
export const QUICKNET_HASH = '52db9ba70e0cc0f6eaf7803dd07447a1f5477735fd3f661792ba94600c84e971';
const genesis = 1692803367000;
const period = 3000;
const scheme = bls12_381.shortSignatures;

export function scheduledRound(at) {
  if (!Number.isSafeInteger(at) || at < genesis) throw new RangeError('Invalid quicknet freeze time');
  return Math.floor((at - genesis) / period) + 2;
}

export const roundTime = round => genesis + (round - 1) * period;

/** Offline verification against the pinned quicknet G2 key and the freeze time. */
export function verifyBeacon(beacon, at) {
  try {
    if (beacon?.round !== scheduledRound(at) || !/^[0-9a-f]{96}$/.test(beacon.signature)) return false;
    const signature = hexToBytes(beacon.signature);
    if (beacon.randomness !== bytesToHex(sha256(signature))) return false;
    const encodedRound = new Uint8Array(8);
    new DataView(encodedRound.buffer).setBigUint64(0, BigInt(beacon.round));
    const point = scheme.hash(sha256(encodedRound), 'BLS_SIG_BLS12381G1_XMD:SHA-256_SSWU_RO_NUL_');
    return scheme.verify(signature, point, publicKey);
  } catch {
    return false;
  }
}
