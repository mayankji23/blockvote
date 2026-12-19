"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { checkIsCorrectChain, getContractMetadata, switchOrAddLocalhostNetwork } from "@/lib/ethers";

export default function Navbar() {
  const pathname = usePathname();
  const [account, setAccount] = useState<string | null>(null);
  const [isCorrectChain, setIsCorrectChain] = useState<boolean>(true);
  const [deployed, setDeployed] = useState<boolean>(true);

  useEffect(() => {
    const meta = getContractMetadata();
    setDeployed(Boolean(meta.address));

    async function checkChain() {
      if (typeof window !== "undefined" && (window as any).ethereum) {
        const correct = await checkIsCorrectChain();
        setIsCorrectChain(correct);

        try {
          const accounts = await (window as any).ethereum.request({ method: "eth_accounts" });
          if (accounts && accounts.length > 0) {
            setAccount(accounts[0]);
          }
        } catch {}

        (window as any).ethereum.on?.("chainChanged", () => {
          window.location.reload();
        });
        (window as any).ethereum.on?.("accountsChanged", (accs: string[]) => {
          setAccount(accs[0] || null);
        });
      }
    }
    checkChain();
  }, []);

  async function connectWallet() {
    if (typeof window !== "undefined" && (window as any).ethereum) {
      try {
        const accs = await (window as any).ethereum.request({ method: "eth_requestAccounts" });
        setAccount(accs[0] || null);
        const correct = await checkIsCorrectChain();
        setIsCorrectChain(correct);
      } catch (e) {
        console.error(e);
      }
    } else {
      alert("MetaMask not detected! Please install MetaMask extension.");
    }
  }

  return (
    <header className="border-b border-surface-border bg-surface/80 backdrop-blur-md sticky top-0 z-50">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center space-x-8">
          <Link href="/" className="flex items-center space-x-3 group">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-accent-blue to-accent-purple flex items-center justify-center shadow-lg shadow-accent-blue/20 group-hover:scale-105 transition-transform">
              <span className="text-xl">🗳️</span>
            </div>
            <div>
              <span className="text-xl font-bold bg-gradient-to-r from-blue-400 via-indigo-300 to-purple-400 bg-clip-text text-transparent">
                BlockVote
              </span>
              <span className="ml-2 text-xs font-medium px-2 py-0.5 rounded-full bg-blue-500/10 text-blue-400 border border-blue-500/20">
                v1.0
              </span>
            </div>
          </Link>

          <nav className="hidden md:flex space-x-1">
            <Link
              href="/"
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                pathname === "/"
                  ? "bg-surface-card text-white border border-surface-border"
                  : "text-gray-400 hover:text-white hover:bg-surface-card/50"
              }`}
            >
              Overview
            </Link>
            <Link
              href="/vote"
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                pathname === "/vote"
                  ? "bg-surface-card text-white border border-surface-border"
                  : "text-gray-400 hover:text-white hover:bg-surface-card/50"
              }`}
            >
              Voter Portal
            </Link>
            <Link
              href="/results"
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                pathname === "/results"
                  ? "bg-surface-card text-white border border-surface-border"
                  : "text-gray-400 hover:text-white hover:bg-surface-card/50"
              }`}
            >
              Live Results
            </Link>
            <Link
              href="/admin"
              className={`px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                pathname === "/admin"
                  ? "bg-surface-card text-white border border-surface-border"
                  : "text-gray-400 hover:text-white hover:bg-surface-card/50"
              }`}
            >
              Admin Dashboard
            </Link>
          </nav>
        </div>

        <div className="flex items-center space-x-3">
          {!deployed && (
            <span className="text-xs bg-rose-500/10 text-rose-400 border border-rose-500/30 px-3 py-1.5 rounded-lg font-medium animate-pulse">
              ⚠️ Not Deployed
            </span>
          )}

          {!isCorrectChain && account && (
            <button
              onClick={() => switchOrAddLocalhostNetwork()}
              className="text-xs bg-amber-500/10 hover:bg-amber-500/20 text-amber-300 border border-amber-500/30 px-3 py-1.5 rounded-lg font-medium transition-colors"
            >
              ⚠️ Switch to Localhost (31337)
            </button>
          )}

          {isCorrectChain && account && (
            <div className="hidden sm:flex items-center space-x-1.5 px-2.5 py-1 rounded-lg bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 text-xs">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>Localhost:8545</span>
            </div>
          )}

          {account ? (
            <div className="flex items-center space-x-2 bg-surface-card border border-surface-border px-3 py-1.5 rounded-lg text-sm">
              <div className="w-2 h-2 rounded-full bg-accent-blue"></div>
              <span className="font-mono text-gray-200">
                {account.slice(0, 6)}...{account.slice(-4)}
              </span>
            </div>
          ) : (
            <button
              onClick={connectWallet}
              className="bg-gradient-to-r from-accent-blue to-accent-purple hover:opacity-90 text-white font-medium px-4 py-2 rounded-lg text-sm shadow-md shadow-accent-blue/20 transition-all active:scale-95"
            >
              Connect Wallet
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
