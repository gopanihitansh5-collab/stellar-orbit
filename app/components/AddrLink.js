import { explorerAccount, shortAddr } from "../lib/format";

export default function AddrLink({ address, label, full = false, role }) {
  if (!address) return <span className="muted">—</span>;
  return (
    <span className="addr">
      {role ? <span className="role-tag">{role}</span> : null}
      <a
        className="hash"
        href={explorerAccount(address)}
        target="_blank"
        rel="noreferrer"
        title={address}
      >
        {label || (full ? address : shortAddr(address))}
      </a>
    </span>
  );
}
