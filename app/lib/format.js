export const ONE_USDC = 10_000_000;

export function unitsToNumber(units) {
  if (units === null || units === undefined) return 0;
  return Number(units) / ONE_USDC;
}

export function fmtUsdc(units, digits = 2) {
  if (units === null || units === undefined) return "—";
  return unitsToNumber(units).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function fmtNumber(n, digits = 2) {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return "—";
  return Number(n).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

export function shortHash(hash, head = 8, tail = 6) {
  if (!hash) return "";
  if (hash.length <= head + tail + 1) return hash;
  return `${hash.slice(0, head)}…${hash.slice(-tail)}`;
}

export function shortAddr(addr) {
  if (!addr) return "";
  if (addr.length <= 13) return addr;
  return `${addr.slice(0, 5)}…${addr.slice(-5)}`;
}

export function pctFromBps(bps, digits = 1) {
  if (bps === null || bps === undefined) return "—";
  return `${(Number(bps) / 100).toFixed(digits)}%`;
}

export function factorFromBps(bps) {
  return `${(Number(bps) / 10_000).toFixed(4)}×`;
}

export function feePctFromBps(bps) {
  return `${((Number(bps) - 10_000) / 100).toFixed(2)}%`;
}

export function fmtDate(iso, withTime = true) {
  if (!iso) return "—";
  try {
    const opts = withTime
      ? { timeZone: "UTC", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" }
      : { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" };
    return (
      new Date(iso).toLocaleString("en-US", opts).replace(",", "") +
      (withTime ? " UTC" : "")
    );
  } catch {
    return iso;
  }
}

export const EXPLORER = "https://stellar.expert/explorer/testnet";
export const explorerTx = (hash) => `${EXPLORER}/tx/${hash}`;
export const explorerContract = (id) => `${EXPLORER}/contract/${id}`;
export const explorerAccount = (id) => `${EXPLORER}/account/${id}`;
