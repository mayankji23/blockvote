"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ethers } from "ethers";
import { getContractMetadata } from "@/lib/ethers";

enum ElectionStatus {
  NOT_STARTED = 0,
  OPEN = 1,
  CLOSED = 2,
}

export default function HomePage() {
  const [status, setStatus] = useState<ElectionStatus | null>(null);
  const [candidateCount, setCandidateCount] = useState<number>(0);
  const [contractAddress, setContractAddress] = useState<string>("");
  const [isDeployed, setIsDeployed] = useState<boolean>(true);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string>("");

  useEffect(() => {
    async function fetchStatus() {
      const { address, abi } = getContractMetadata();
      setContractAddress(address);

      if (!address || abi.length === 0) {
        setIsDeployed(false);
        setLoading(false);
        return;
      }

      try {
        // Connect via JsonRpcProvider to local chain for public viewing without needing MetaMask unlocked
        const provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545");
        const contract = new ethers.Contract(address, abi, provider);

        const [st, candidates] = await Promise.all([
          contract.getElectionStatus(),
          contract.getCandidates(),
        ]);

        setStatus(Number(st));
        setCandidateCount(candidates.length);
        setIsDeployed(true);
      } catch (err: any) {
        console.warn("Could not read from local RPC directly", err);
        setErrorMsg("Unable to connect to local Hardhat node at http://127.0.0.1:8545. Make sure 'npx hardhat node' is running.");
      } finally {
        setLoading(false);
      }
    }

    fetchStatus();
    const interval = setInterval(fetchStatus, 10000);
    return () => clearInterval(interval);
  }, []);

  const getStatusBadge = () => {
    if (loading) {
      return (
        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-gray-700 text-gray-300 animate-pulse">
          Connecting to node...
        </span>
      );
    }
    if (!isDeployed) {
      return (
        <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-rose-500/20 text-rose-300 border border-rose-500/30">
          ⚠️ Not Deployed (Run: npm run deploy)
        </span>
      );
    }
    switch (status) {
      case ElectionStatus.NOT_STARTED:
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-amber-500/20 text-amber-300 border border-amber-500/30">
            ⏳ NOT STARTED — Setup in Progress
          </span>
        );
      case ElectionStatus.OPEN:
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 animate-pulse">
            🟢 ELECTION IS OPEN — Voting Active
          </span>
        );
      case ElectionStatus.CLOSED:
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-purple-500/20 text-purple-300 border border-purple-500/30">
            🔒 ELECTION CLOSED — Final Results Ready
          </span>
        );
      default:
        return (
          <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-medium bg-gray-700 text-gray-300">
            Node Offline
          </span>
        );
    }
  };

  return (
    <div className="space-y-12 py-4">
      {/* Missing contract notice */}
      {!isDeployed && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-6 text-rose-200 shadow-xl">
          <div className="flex items-start space-x-4">
            <span className="text-3xl">⚠️</span>
            <div>
              <h3 className="text-lg font-bold text-white mb-1">Contract Not Deployed Yet</h3>
              <p className="text-sm text-rose-200/90 mb-3">
                No contract deployment details were found in <code className="bg-rose-950 px-2 py-0.5 rounded text-rose-300 font-mono">frontend/lib/deployed-address.json</code>.
              </p>
              <div className="bg-black/50 p-3 rounded-lg font-mono text-xs text-gray-300 border border-rose-500/20">
                1. Start Hardhat Node: <span className="text-emerald-400">npx hardhat node</span><br />
                2. Deploy Contract: <span className="text-emerald-400">npx hardhat run scripts/deploy.ts --network localhost</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {errorMsg && isDeployed && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-xl p-4 text-amber-200 text-sm">
          💡 {errorMsg}
        </div>
      )}

      {/* Hero Section */}
      <section className="text-center space-y-6 pt-4 pb-8">
        <div className="inline-flex items-center space-x-2 bg-surface-card border border-surface-border px-4 py-1.5 rounded-full shadow-inner">
          <span className="text-sm">Status:</span>
          {getStatusBadge()}
        </div>

        <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-white max-w-4xl mx-auto leading-tight">
          Decentralized, Immutable & Transparent{" "}
          <span className="bg-gradient-to-r from-blue-400 via-indigo-300 to-purple-400 bg-clip-text text-transparent">
            E-Voting
          </span>
        </h1>

        <p className="text-lg sm:text-xl text-gray-400 max-w-2xl mx-auto font-light leading-relaxed">
          Powered by Ethereum smart contracts. Every vote is cryptographically secured, permanently validated on-chain, and tallied in real-time.
        </p>

        {contractAddress && (
          <div className="flex items-center justify-center space-x-2 text-xs font-mono text-gray-400">
            <span>Contract Address:</span>
            <span className="bg-surface-card px-2.5 py-1 rounded border border-surface-border text-blue-400">
              {contractAddress}
            </span>
          </div>
        )}
      </section>

      {/* Action Cards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-8 max-w-4xl mx-auto">
        {/* Voter Card */}
        <div className="group relative bg-surface-card border border-surface-border hover:border-blue-500/50 rounded-2xl p-8 shadow-xl hover:shadow-2xl hover:shadow-blue-500/10 transition-all duration-300 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center text-3xl group-hover:scale-110 transition-transform">
              🗳️
            </div>
            <h2 className="text-2xl font-bold text-white group-hover:text-blue-400 transition-colors">
              Enter as Voter
            </h2>
            <p className="text-gray-400 text-sm leading-relaxed">
              Connect your MetaMask wallet, check your registered voting eligibility, explore the candidates, and cast your transparent vote on the blockchain.
            </p>
          </div>

          <div className="pt-8">
            <Link
              href="/vote"
              className="w-full inline-flex items-center justify-center space-x-2 bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white font-semibold px-6 py-3.5 rounded-xl shadow-lg shadow-blue-600/30 transition-all active:scale-[0.98]"
            >
              <span>Go to Voting Portal</span>
              <span>→</span>
            </Link>
          </div>
        </div>

        {/* Admin Card */}
        <div className="group relative bg-surface-card border border-surface-border hover:border-purple-500/50 rounded-2xl p-8 shadow-xl hover:shadow-2xl hover:shadow-purple-500/10 transition-all duration-300 flex flex-col justify-between">
          <div className="space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-purple-500/10 border border-purple-500/20 flex items-center justify-center text-3xl group-hover:scale-110 transition-transform">
              ⚙️
            </div>
            <h2 className="text-2xl font-bold text-white group-hover:text-purple-400 transition-colors">
              Enter as Admin
            </h2>
            <p className="text-gray-400 text-sm leading-relaxed">
              Manage the election lifecycle. Add candidates, whitelist individual or batch voter addresses, open voting, and conclude the election when finished.
            </p>
          </div>

          <div className="pt-8">
            <Link
              href="/admin"
              className="w-full inline-flex items-center justify-center space-x-2 bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-semibold px-6 py-3.5 rounded-xl shadow-lg shadow-purple-600/30 transition-all active:scale-[0.98]"
            >
              <span>Go to Admin Dashboard</span>
              <span>→</span>
            </Link>
          </div>
        </div>
      </section>

      {/* Quick Stats & Live Results Link */}
      <section className="bg-surface/50 border border-surface-border rounded-2xl p-8 max-w-4xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-6">
        <div className="flex items-center space-x-6 text-center sm:text-left">
          <div>
            <div className="text-3xl font-extrabold text-white">{candidateCount}</div>
            <div className="text-xs text-gray-400 font-medium uppercase tracking-wider">Candidates</div>
          </div>
          <div className="h-10 w-px bg-surface-border"></div>
          <div>
            <div className="text-3xl font-extrabold text-blue-400">31337</div>
            <div className="text-xs text-gray-400 font-medium uppercase tracking-wider">Chain ID</div>
          </div>
          <div className="h-10 w-px bg-surface-border"></div>
          <div>
            <div className="text-3xl font-extrabold text-emerald-400">100%</div>
            <div className="text-xs text-gray-400 font-medium uppercase tracking-wider">On-Chain</div>
          </div>
        </div>

        <Link
          href="/results"
          className="inline-flex items-center space-x-2 bg-surface-card hover:bg-surface-border border border-surface-border px-5 py-2.5 rounded-xl text-sm font-medium text-gray-200 hover:text-white transition-colors"
        >
          <span>📊 View Live Election Results</span>
          <span>→</span>
        </Link>
      </section>
    </div>
  );
}
