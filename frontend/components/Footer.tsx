export default function Footer() {
  return (
    <footer className="border-t border-surface-border bg-surface/60 backdrop-blur mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <div className="bg-surface-card/60 border border-amber-500/20 rounded-xl p-4 sm:p-5 mb-6">
          <div className="flex items-start space-x-3">
            <span className="text-xl">⚠️</span>
            <div>
              <h4 className="text-sm font-semibold text-amber-300 uppercase tracking-wider mb-1">
                Mandatory Educational Disclaimer
              </h4>
              <p className="text-xs sm:text-sm text-amber-200/80 leading-relaxed font-mono">
                Educational prototype. Votes are recorded publicly on-chain and are NOT anonymous — anyone can see which wallet voted for which candidate. This system is NOT suitable for real elections.
              </p>
            </div>
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between text-xs text-gray-400 gap-4">
          <div className="flex items-center space-x-2">
            <span>Powered by Solidity 0.8.20, Hardhat & Ethers.js v6</span>
            <span>•</span>
            <span>Localhost Chain (31337)</span>
          </div>
          <div>
            <span>BlockVote © 2026 — Decentralized Transparent Voting</span>
          </div>
        </div>
      </div>
    </footer>
  );
}
