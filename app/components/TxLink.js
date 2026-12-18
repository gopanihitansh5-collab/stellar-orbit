import { explorerTx, shortHash } from "../lib/format";

export default function TxLink({ hash, label, ledger, full = false }) {
  if (!hash) return <span className="muted">—</span>;
  return (
    <span className="tx">
      <a
        className="hash"
        href={explorerTx(hash)}
        target="_blank"
        rel="noreferrer"
        title={hash}
      >
        {label || (full ? hash : shortHash(hash))}
      </a>
      {ledger ? <span className="ledger">L{ledger}</span> : null}
    </span>
  );
}
