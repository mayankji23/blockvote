"use client";

import { useEffect, useState, useCallback } from "react";
import { ethers } from "ethers";
import {
  getProvider,
  getContract,
  checkIsCorrectChain,
  switchOrAddLocalhostNetwork,
  parseContractError,
  getContractMetadata,
} from "@/lib/ethers";

enum ElectionStatus {
  NOT_STARTED = 0,
  OPEN = 1,
  CLOSED = 2,
}

interface CandidateData {
  id: number;
  name: string;
  description: string;
  voteCount: number;
}

export default function AdminPage() {
  const [account, setAccount] = useState<string | null>(null);
  const [adminAddress, setAdminAddress] = useState<string | null>(null);
  const [contractError, setContractError] = useState<string | null>(null);
  const [isCorrectChain, setIsCorrectChain] = useState<boolean>(true);
  const [status, setStatus] = useState<ElectionStatus>(ElectionStatus.NOT_STARTED);
  const [candidates, setCandidates] = useState<CandidateData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Forms
  const [candidateName, setCandidateName] = useState("");
  const [candidateDesc, setCandidateDesc] = useState("");
  const [singleVoter, setSingleVoter] = useState("");
  const [batchVoters, setBatchVoters] = useState("");

  const fetchData = useCallback(async () => {
    const { address } = getContractMetadata();
    try {
      if (!address) {
        setContractError("missing");
        setAdminAddress(null);
        return;
      }

      const provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545");

      // A restarted Hardhat node wipes the chain, so the saved address may
      // point at empty space. Detect that explicitly instead of failing
      // silently (which used to lock even the real admin into read-only
      // mode with a misleading "not the administrator" message).
      const code = await provider.getCode(address);
      if (code === "0x") {
        setContractError(address);
        setAdminAddress(null);
        return;
      }
      setContractError(null);

      const contract = getContract(provider);

      const [admin, st, rawCandidates] = await Promise.all([
        contract.admin(),
        contract.getElectionStatus(),
        contract.getCandidates(),
      ]);

      setAdminAddress(admin);
      setStatus(Number(st));

      const parsedCandidates: CandidateData[] = rawCandidates.map((c: any) => ({
        id: Number(c.id),
        name: c.name,
        description: c.description,
        voteCount: Number(c.voteCount),
      }));
      setCandidates(parsedCandidates);
    } catch (err: any) {
      console.warn("Error fetching data:", err);
      // Node unreachable (not started) — surface it as a contract problem so
      // the banner explains the real cause instead of blaming the wallet.
      setContractError(address || "unreachable");
      setAdminAddress(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    async function init() {
      if (typeof window !== "undefined" && (window as any).ethereum) {
        const correct = await checkIsCorrectChain();
        setIsCorrectChain(correct);

        try {
          const accounts = await (window as any).ethereum.request({ method: "eth_accounts" });
          if (accounts && accounts.length > 0) {
            setAccount(accounts[0]);
          }
        } catch {}

        (window as any).ethereum.on?.("accountsChanged", (accs: string[]) => {
          setAccount(accs[0] || null);
        });
        (window as any).ethereum.on?.("chainChanged", () => {
          checkIsCorrectChain().then(setIsCorrectChain);
          fetchData();
        });
      }
      fetchData();
    }
    init();

    const interval = setInterval(fetchData, 10000);
    return () => clearInterval(interval);
  }, [fetchData]);

  async function connectWallet() {
    try {
      // Make sure MetaMask is on the localhost chain first, so a single
      // click on Connect is enough (no separate network fix-up needed).
      const correct = await checkIsCorrectChain();
      if (!correct) {
        await switchOrAddLocalhostNetwork();
      }
      const provider = getProvider();
      const accounts = await provider.send("eth_requestAccounts", []);
      setAccount(accounts[0]);
      setIsCorrectChain(await checkIsCorrectChain());
      await fetchData();
    } catch (err: any) {
      setErrorMsg(parseContractError(err));
    }
  }

  // Re-open MetaMask's account picker so the user can switch to the admin
  // account (Hardhat Account #0) without leaving the page.
  async function switchAccount() {
    try {
      await (window as any).ethereum.request({
        method: "wallet_requestPermissions",
        params: [{ eth_accounts: {} }],
      });
      const accounts = await (window as any).ethereum.request({ method: "eth_accounts" });
      if (accounts && accounts.length > 0) {
        setAccount(accounts[0]);
      }
    } catch (err: any) {
      setErrorMsg(parseContractError(err));
    }
  }

  const isAdmin = Boolean(
    account && adminAddress && account.toLowerCase() === adminAddress.toLowerCase()
  );

  // Admin action handler
  async function handleAction(name: string, fn: (contractWithSigner: ethers.Contract) => Promise<any>) {
    setErrorMsg(null);
    setSuccessMsg(null);
    setActionLoading(name);

    try {
      const correct = await checkIsCorrectChain();
      if (!correct) {
        throw new Error("Wrong network! Please switch to Hardhat Localhost (Chain ID 31337).");
      }

      const provider = getProvider();
      const signer = await provider.getSigner();
      const contract = getContract(signer);

      const tx = await fn(contract);
      await tx.wait();

      setSuccessMsg(`Action "${name}" succeeded! Tx: ${tx.hash.slice(0, 10)}...`);
      await fetchData();
    } catch (err: any) {
      setErrorMsg(parseContractError(err));
    } finally {
      setActionLoading(null);
    }
  }

  // Add Candidate
  async function handleAddCandidate(e: React.FormEvent) {
    e.preventDefault();
    if (!candidateName.trim()) return;

    await handleAction("Add Candidate", async (contract) => {
      return contract.addCandidate(candidateName.trim(), candidateDesc.trim());
    });
    setCandidateName("");
    setCandidateDesc("");
  }

  // Register Single Voter
  async function handleRegisterSingle(e: React.FormEvent) {
    e.preventDefault();
    const addr = singleVoter.trim();
    if (!addr) return;

    if (!ethers.isAddress(addr)) {
      setErrorMsg("Invalid Ethereum address checksum/format.");
      return;
    }

    await handleAction("Register Voter", async (contract) => {
      return contract.registerVoter(ethers.getAddress(addr));
    });
    setSingleVoter("");
  }

  // Register Batch Voters
  async function handleRegisterBatch(e: React.FormEvent) {
    e.preventDefault();
    const lines = batchVoters
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l.length > 0);

    if (lines.length === 0) return;

    const validAddresses: string[] = [];
    for (const line of lines) {
      if (!ethers.isAddress(line)) {
        setErrorMsg(`Invalid address encountered: ${line}`);
        return;
      }
      validAddresses.push(ethers.getAddress(line));
    }

    await handleAction(`Batch Register (${validAddresses.length} voters)`, async (contract) => {
      return contract.registerVoters(validAddresses);
    });
    setBatchVoters("");
  }

  // Open Election
  async function handleOpenElection() {
    await handleAction("Open Election", async (contract) => {
      return contract.openElection();
    });
  }

  // Close Election
  async function handleCloseElection() {
    await handleAction("Close Election", async (contract) => {
      return contract.closeElection();
    });
  }

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header & Status */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-card border border-surface-border rounded-2xl p-6 shadow-xl">
        <div>
          <h1 className="text-3xl font-extrabold text-white flex items-center gap-3">
            <span>⚙️ Admin Dashboard</span>
          </h1>
          <p className="text-sm text-gray-400 mt-1">
            Manage candidates, voter whitelist, and election lifecycle
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Status Pill */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg bg-surface border border-surface-border text-sm">
            <span className="text-gray-400 text-xs">Lifecycle:</span>
            {status === ElectionStatus.NOT_STARTED && (
              <span className="text-amber-400 font-semibold">⏳ NOT_STARTED</span>
            )}
            {status === ElectionStatus.OPEN && (
              <span className="text-emerald-400 font-semibold animate-pulse">🟢 OPEN</span>
            )}
            {status === ElectionStatus.CLOSED && (
              <span className="text-purple-400 font-semibold">🔒 CLOSED</span>
            )}
          </div>

          {/* Network Switcher */}
          {!isCorrectChain && (
            <button
              onClick={() => switchOrAddLocalhostNetwork()}
              className="text-xs bg-amber-500/20 text-amber-300 border border-amber-500/30 px-3 py-1.5 rounded-lg font-medium hover:bg-amber-500/30"
            >
              ⚠️ Switch to 31337
            </button>
          )}

          {/* Wallet Connection */}
          {account ? (
            <div className="text-xs font-mono bg-surface border border-surface-border px-3 py-1.5 rounded-lg text-gray-300">
              {account.slice(0, 6)}...{account.slice(-4)}
              {isAdmin && <span className="ml-2 text-purple-400 font-bold">(Admin)</span>}
            </div>
          ) : (
            <button
              onClick={connectWallet}
              className="bg-accent-blue hover:bg-blue-600 text-white text-xs font-semibold px-4 py-2 rounded-lg transition-colors"
            >
              Connect MetaMask
            </button>
          )}
        </div>
      </div>

      {/* Notifications */}
      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-4 text-rose-300 text-sm flex items-start gap-3">
          <span>❌</span>
          <div className="flex-1 font-medium">{errorMsg}</div>
          <button onClick={() => setErrorMsg(null)} className="text-rose-400 hover:text-white">✕</button>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 text-emerald-300 text-sm flex items-start gap-3">
          <span>✅</span>
          <div className="flex-1 font-medium">{successMsg}</div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Contract unreachable / stale deployment notice */}
      {contractError && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-2xl p-6 text-rose-200">
          <div className="flex items-start gap-4">
            <span className="text-3xl">⚠️</span>
            <div>
              <h3 className="text-lg font-bold text-white">Contract Not Reachable — Read-Only Mode</h3>
              <p className="text-sm text-rose-200/90 mt-1">
                The app could not find the BlockVote contract
                {contractError !== "missing" && contractError !== "unreachable" && (
                  <> at <span className="font-mono">{contractError}</span></>
                )}
                . This happens when the Hardhat node is not running, or the node was
                restarted (a restart wipes the chain) without redeploying the contract.
                Start the node, run{" "}
                <span className="font-mono bg-black/40 px-1.5 py-0.5 rounded">npm run deploy</span>{" "}
                in the project folder, then refresh this page.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Non-Admin Notice */}
      {!contractError && !isAdmin && (
        <div className="bg-amber-500/10 border border-amber-500/30 rounded-2xl p-6 text-amber-200">
          <div className="flex items-start gap-4">
            <span className="text-3xl">🛡️</span>
            <div>
              <h3 className="text-lg font-bold text-white">Read-Only Mode Active</h3>
              <p className="text-sm text-amber-200/90 mt-1">
                {account
                  ? "The connected wallet is not the contract administrator. Switch MetaMask to the admin account (Hardhat Account #0) to make changes."
                  : "No wallet connected. Please connect the administrator wallet (Hardhat Account #0)."}
              </p>
              {account && (
                <p className="text-xs font-mono text-amber-300 mt-2 bg-black/40 px-3 py-1.5 rounded block">
                  Connected Wallet: {account}
                </p>
              )}
              {adminAddress && (
                <p className="text-xs font-mono text-amber-300 mt-1 bg-black/40 px-3 py-1.5 rounded block">
                  Admin Wallet: {adminAddress}
                </p>
              )}
              {account && adminAddress && (
                <button
                  onClick={switchAccount}
                  className="mt-3 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-500/40 text-xs font-semibold px-4 py-2 rounded-lg"
                >
                  Switch MetaMask Account
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Controls Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Candidate Registration */}
        <div className="bg-surface-card border border-surface-border rounded-2xl p-6 space-y-6">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <span>👤 Add Candidate</span>
          </h2>

          <form onSubmit={handleAddCandidate} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">Candidate Name</label>
              <input
                type="text"
                value={candidateName}
                onChange={(e) => setCandidateName(e.target.value)}
                placeholder="e.g. Satoshi Nakamoto"
                disabled={!isAdmin || status === ElectionStatus.CLOSED}
                className="w-full bg-surface border border-surface-border rounded-xl px-4 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 disabled:opacity-50"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1">Description / Manifesto</label>
              <textarea
                value={candidateDesc}
                onChange={(e) => setCandidateDesc(e.target.value)}
                placeholder="e.g. Vision for decentralized governance..."
                rows={3}
                disabled={!isAdmin || status === ElectionStatus.CLOSED}
                className="w-full bg-surface border border-surface-border rounded-xl px-4 py-2.5 text-sm text-white placeholder-gray-500 focus:outline-none focus:border-blue-500 disabled:opacity-50 resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={!isAdmin || !candidateName.trim() || status === ElectionStatus.CLOSED || actionLoading !== null}
              className="w-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-all shadow-md"
            >
              {actionLoading === "Add Candidate" ? "Submitting to chain..." : "+ Add Candidate"}
            </button>
            {status === ElectionStatus.CLOSED && (
              <p className="text-xs text-gray-500 text-center">Cannot add candidates after election is closed.</p>
            )}
          </form>
        </div>

        {/* Voter Whitelist Management */}
        <div className="bg-surface-card border border-surface-border rounded-2xl p-6 space-y-6">
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <span>📋 Whitelist Voters</span>
          </h2>

          {/* Single Address */}
          <form onSubmit={handleRegisterSingle} className="space-y-3">
            <label className="block text-xs font-medium text-gray-400">Single Address Registration</label>
            <div className="flex gap-2">
              <input
                type="text"
                value={singleVoter}
                onChange={(e) => setSingleVoter(e.target.value)}
                placeholder="0x..."
                disabled={!isAdmin}
                className="flex-1 font-mono text-xs bg-surface border border-surface-border rounded-xl px-3 py-2 text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!isAdmin || !singleVoter.trim() || actionLoading !== null}
                className="bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white font-medium px-4 py-2 rounded-xl text-xs whitespace-nowrap transition-colors"
              >
                {actionLoading === "Register Voter" ? "Registering..." : "Whitelist"}
              </button>
            </div>
          </form>

          <div className="border-t border-surface-border pt-4">
            {/* Batch Addresses */}
            <form onSubmit={handleRegisterBatch} className="space-y-3">
              <label className="block text-xs font-medium text-gray-400">
                Batch Registration (one address per line)
              </label>
              <textarea
                value={batchVoters}
                onChange={(e) => setBatchVoters(e.target.value)}
                placeholder="0x70997970C51812dc3A010C7d01b50e0d17dc79C8&#10;0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"
                rows={3}
                disabled={!isAdmin}
                className="w-full font-mono text-xs bg-surface border border-surface-border rounded-xl p-3 text-white placeholder-gray-500 focus:outline-none focus:border-purple-500 disabled:opacity-50 resize-none"
              />
              <button
                type="submit"
                disabled={!isAdmin || !batchVoters.trim() || actionLoading !== null}
                className="w-full bg-surface-border hover:bg-gray-700 disabled:opacity-40 text-gray-200 font-semibold py-2 rounded-xl text-xs transition-colors"
              >
                {actionLoading?.startsWith("Batch Register") ? "Processing Batch..." : "Batch Whitelist Voters"}
              </button>
            </form>
          </div>
        </div>
      </div>

      {/* Lifecycle Actions */}
      <div className="bg-surface-card border border-surface-border rounded-2xl p-6">
        <h2 className="text-xl font-bold text-white mb-4">Election Lifecycle Controls</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="bg-surface p-4 rounded-xl border border-surface-border flex flex-col justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Open Election</h3>
              <p className="text-xs text-gray-400 mt-1">
                Allows registered voters to start casting ballots. Requires at least 1 candidate.
              </p>
            </div>
            <button
              onClick={handleOpenElection}
              disabled={!isAdmin || status !== ElectionStatus.NOT_STARTED || candidates.length === 0 || actionLoading !== null}
              className="w-full bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors shadow-md shadow-emerald-600/20"
            >
              {actionLoading === "Open Election" ? "Opening..." : "🟢 Open Election"}
            </button>
            {status !== ElectionStatus.NOT_STARTED && (
              <span className="text-[11px] text-gray-500 text-center">Already opened or closed</span>
            )}
          </div>

          <div className="bg-surface p-4 rounded-xl border border-surface-border flex flex-col justify-between gap-3">
            <div>
              <h3 className="text-sm font-semibold text-white">Close Election</h3>
              <p className="text-xs text-gray-400 mt-1">
                Permanently ends voting. Once closed, no more votes can be cast and winner is finalized.
              </p>
            </div>
            <button
              onClick={handleCloseElection}
              disabled={!isAdmin || status !== ElectionStatus.OPEN || actionLoading !== null}
              className="w-full bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white font-semibold py-2.5 rounded-xl text-sm transition-colors shadow-md shadow-purple-600/20"
            >
              {actionLoading === "Close Election" ? "Closing..." : "🔒 Close Election"}
            </button>
            {status !== ElectionStatus.OPEN && (
              <span className="text-[11px] text-gray-500 text-center">Can only close while OPEN</span>
            )}
          </div>
        </div>
      </div>

      {/* Live Candidates Table */}
      <div className="bg-surface-card border border-surface-border rounded-2xl p-6">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-bold text-white">Live Candidate Standings</h2>
            <p className="text-xs text-gray-400">Auto-refreshes every 10 seconds from blockchain state</p>
          </div>
          <button
            onClick={() => fetchData()}
            className="text-xs bg-surface hover:bg-surface-border border border-surface-border px-3 py-1.5 rounded-lg text-gray-300 transition-colors"
          >
            ↻ Manual Refresh
          </button>
        </div>

        {candidates.length === 0 ? (
          <div className="text-center py-10 text-gray-500 text-sm">
            No candidates added yet. Add candidates above to get started.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface border-b border-surface-border text-xs text-gray-400 uppercase">
                <tr>
                  <th className="py-3 px-4">ID</th>
                  <th className="py-3 px-4">Candidate</th>
                  <th className="py-3 px-4">Description</th>
                  <th className="py-3 px-4 text-right">Votes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border">
                {candidates.map((c) => (
                  <tr key={c.id} className="hover:bg-surface/50 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-gray-400">#{c.id}</td>
                    <td className="py-3.5 px-4 font-semibold text-white">{c.name}</td>
                    <td className="py-3.5 px-4 text-gray-400 text-xs max-w-xs truncate">{c.description}</td>
                    <td className="py-3.5 px-4 text-right font-mono font-bold text-blue-400 text-base">
                      {c.voteCount}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
