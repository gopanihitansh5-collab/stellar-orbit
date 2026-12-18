import "./globals.css";
import Header from "./components/Header";
import snapshot from "./lib/snapshot.json";

const dep = snapshot.deployment;

export const metadata = {
  title: {
    default: "Restock — working capital for Stellar merchants",
    template: "%s · Restock",
  },
  description:
    "Restock gives Stellar merchants a USDC cash advance underwritten from on-chain sales and repaid automatically at checkout.",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body>
        <div className="bg-glow" aria-hidden="true" />
        <Header explorer={dep.contract.explorer} />
        <main className="container">{children}</main>
        <footer className="footer">
          <div className="container footer-inner">
            <div>
              Restock · Stellar Hacks: Full Orbit · testnet prototype with Circle testnet USDC — no real
              funds, not a licensed lending product.
            </div>
            <div className="footer-links">
              <a
                href="https://github.com/gopanihitansh5-collab/stellar-orbit"
                target="_blank"
                rel="noreferrer"
              >
                GitHub
              </a>
              <a
                href="https://dorahacks.io/hackathon/stellar-hacks-full-orbit"
                target="_blank"
                rel="noreferrer"
              >
                DoraHacks
              </a>
              <a href={dep.contract.explorer} target="_blank" rel="noreferrer">
                Explorer
              </a>
            </div>
          </div>
        </footer>
      </body>
    </html>
  );
}
