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

export default function VotePage() {
  const [account, setAccount] = useState<string | null>(null);
  const [isCorrectChain, setIsCorrectChain] = useState<boolean>(true);
  const [status, setStatus] = useState<ElectionStatus>(ElectionStatus.NOT_STARTED);
  const [isRegistered, setIsRegistered] = useState<boolean>(false);
  const [hasVoted, setHasVoted] = useState<boolean>(false);
  const [candidates, setCandidates] = useState<CandidateData[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [votingId, setVotingId] = useState<number | null>(null);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  // Address that should hold the contract but has no code on it ("unreachable"
  // when even the node didn't respond). Same guard as the admin page: a
  // restarted Hardhat node wipes the chain, so the saved address can point
  // at empty space and this page would otherwise lie about "no candidates".
  const [contractDown, setContractDown] = useState<string | null>(null);

  const fetchVoterAndElectionData = useCallback(async (currentAccount: string | null) => {
    const { address } = getContractMetadata();
    if (!address) return;

    try {
      const provider = new ethers.JsonRpcProvider("http://127.0.0.1:8545");

      const code = await provider.getCode(address);
      if (code === "0x") {
        setContractDown(address);
        return;
      }
      setContractDown(null);

      const contract = getContract(provider);

      const [st, rawCandidates] = await Promise.all([
        contract.getElectionStatus(),
        contract.getCandidates(),
      ]);

      setStatus(Number(st));

      const parsed: CandidateData[] = rawCandidates.map((c: any) => ({
        id: Number(c.id),
        name: c.name,
        description: c.description,
        voteCount: Number(c.voteCount),
      }));
      setCandidates(parsed);

      if (currentAccount) {
        const [reg, voted] = await Promise.all([
          contract.isRegistered(currentAccount),
          contract.hasVoted(currentAccount),
        ]);
        setIsRegistered(reg);
        setHasVoted(voted);
      } else {
        setIsRegistered(false);
        setHasVoted(false);
      }
    } catch (err) {
      console.warn("Could not query contract:", err);
      setContractDown(address || "unreachable");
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
          const userAcc = accounts && accounts.length > 0 ? accounts[0] : null;
          setAccount(userAcc);
          await fetchVoterAndElectionData(userAcc);
        } catch {
          await fetchVoterAndElectionData(null);
        }

        (window as any).ethereum.on?.("accountsChanged", (accs: string[]) => {
          const userAcc = accs[0] || null;
          setAccount(userAcc);
          fetchVoterAndElectionData(userAcc);
        });

        (window as any).ethereum.on?.("chainChanged", () => {
          window.location.reload();
        });
      } else {
        fetchVoterAndElectionData(null);
      }
    }
    init();

    const interval = setInterval(() => {
      fetchVoterAndElectionData(account);
    }, 10000);
    return () => clearInterval(interval);
  }, [account, fetchVoterAndElectionData]);

  async function connectWallet() {
    try {
      const provider = getProvider();
      const accounts = await provider.send("eth_requestAccounts", []);
      setAccount(accounts[0]);
      const correct = await checkIsCorrectChain();
      setIsCorrectChain(correct);
      await fetchVoterAndElectionData(accounts[0]);
    } catch (err: any) {
      setErrorMsg(parseContractError(err));
    }
  }

  async function castVote(candidateId: number) {
    setErrorMsg(null);
    setSuccessMsg(null);
    setLastTxHash(null);
    setVotingId(candidateId);

    try {
      const correct = await checkIsCorrectChain();
      if (!correct) {
        throw new Error("Wrong network! Please switch to Hardhat Localhost (Chain ID 31337).");
      }

      if (contractDown) {
        throw new Error(
          "Contract not reachable — restart the node and run 'npm run deploy' first."
        );
      }

      const provider = getProvider();
      const signer = await provider.getSigner();
      const contract = getContract(signer);

      const tx = await contract.vote(candidateId);
      setLastTxHash(tx.hash);

      await tx.wait();

      setSuccessMsg(`Vote successfully confirmed on blockchain! Tx Hash: ${tx.hash}`);
      await fetchVoterAndElectionData(account);
    } catch (err: any) {
      setErrorMsg(parseContractError(err));
    } finally {
      setVotingId(null);
    }
  }

  function getInitials(name: string): string {
    return name
      .split(" ")
      .map((n) => n[0])
      .slice(0, 2)
      .join("")
      .toUpperCase();
  }

  const canVote =
    Boolean(account) &&
    isCorrectChain &&
    status === ElectionStatus.OPEN &&
    isRegistered &&
    !hasVoted;

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Title & Wallet Bar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-card border border-surface-border rounded-2xl p-6 shadow-xl">
        <div>
          <h1 className="text-3xl font-extrabold text-white flex items-center gap-3">
            <span>🗳️ Voter Dashboard</span>
          </h1>
          <p className="text-sm text-gray-400 mt-1">
            Verify your registration, evaluate candidates, and cast your ballot
          </p>
        </div>

        <div className="flex items-center gap-3">
          {!account ? (
            <button
              onClick={connectWallet}
              className="bg-gradient-to-r from-blue-600 to-indigo-600 hover:opacity-90 text-white font-semibold px-5 py-2.5 rounded-xl text-sm shadow-lg shadow-blue-600/30 transition-all"
            >
              Connect MetaMask
            </button>
          ) : (
            <div className="flex items-center gap-2 bg-surface border border-surface-border px-3 py-1.5 rounded-xl text-xs font-mono text-gray-300">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              <span>{account.slice(0, 6)}...{account.slice(-4)}</span>
            </div>
          )}
        </div>
      </div>

      {/* Contract reachability — a restarted node wipes the chain, so the
          saved address can point at empty space. Say that loudly instead of
          pretending "no candidates have been registered yet". */}
      {contractDown && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-4 text-rose-300 text-sm flex items-start gap-3">
          <span className="text-xl">⛔</span>
          <div className="flex-1">
            <div className="font-semibold text-white">Contract Not Reachable</div>
            <p className="mt-1">
              {contractDown === "unreachable"
                ? "The Hardhat node is not responding at http://127.0.0.1:8545 — is it still running?"
                : `No contract exists at ${contractDown}. The Hardhat node was probably restarted, which wipes the chain.`}
            </p>
            <p className="mt-2 text-xs">
              Run this in the project root, then refresh this page:{" "}
              <span className="font-mono bg-black/40 px-2 py-1 rounded">npm run deploy</span>
            </p>
          </div>
        </div>
      )}

      {/* Notifications */}
      {errorMsg && (
        <div className="bg-rose-500/10 border border-rose-500/30 rounded-xl p-4 text-rose-300 text-sm flex items-start gap-3">
          <span className="text-xl">⚠️</span>
          <div className="flex-1 font-medium">{errorMsg}</div>
          <button onClick={() => setErrorMsg(null)} className="text-rose-400 hover:text-white">✕</button>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 rounded-xl p-4 text-emerald-300 text-sm flex items-start gap-3">
          <span className="text-xl">🎉</span>
          <div className="flex-1">
            <div className="font-semibold text-white">{successMsg}</div>
            {lastTxHash && (
              <div className="text-xs font-mono text-emerald-400/80 mt-1 break-all">
                Hash: {lastTxHash}
              </div>
            )}
          </div>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-400 hover:text-white">✕</button>
        </div>
      )}

      {/* Eligibility Panel */}
      <div className="bg-surface-card border border-surface-border rounded-2xl p-6 shadow-lg">
        <h2 className="text-lg font-bold text-white mb-4 flex items-center gap-2">
          <span>🛡️ Voting Eligibility Status</span>
        </h2>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {/* Election Status */}
          <div className="bg-surface p-4 rounded-xl border border-surface-border">
            <span className="text-xs text-gray-400 uppercase tracking-wider block mb-1">Election Phase</span>
            {status === ElectionStatus.NOT_STARTED && (
              <span className="text-amber-400 font-semibold text-sm">⏳ NOT STARTED (Setup)</span>
            )}
            {status === ElectionStatus.OPEN && (
              <span className="text-emerald-400 font-semibold text-sm animate-pulse">🟢 OPEN (Active)</span>
            )}
            {status === ElectionStatus.CLOSED && (
              <span className="text-purple-400 font-semibold text-sm">🔒 CLOSED (Ended)</span>
            )}
          </div>

          {/* Registration Status */}
          <div className="bg-surface p-4 rounded-xl border border-surface-border">
            <span className="text-xs text-gray-400 uppercase tracking-wider block mb-1">Registration</span>
            {!account ? (
              <span className="text-gray-500 text-sm">Connect wallet first</span>
            ) : isRegistered ? (
              <span className="text-emerald-400 font-semibold text-sm flex items-center gap-1.5">
                <span>✓</span> Whitelisted / Registered
              </span>
            ) : (
              <span className="text-rose-400 font-semibold text-sm flex items-center gap-1.5">
                <span>✕</span> Not Registered (Contact Admin)
              </span>
            )}
          </div>

          {/* Ballots Cast Status */}
          <div className="bg-surface p-4 rounded-xl border border-surface-border">
            <span className="text-xs text-gray-400 uppercase tracking-wider block mb-1">Ballot Status</span>
            {!account ? (
              <span className="text-gray-500 text-sm">Connect wallet first</span>
            ) : hasVoted ? (
              <span className="text-purple-400 font-semibold text-sm flex items-center gap-1.5">
                <span>✓</span> Ballot Cast (1 vote recorded)
              </span>
            ) : (
              <span className="text-blue-400 font-semibold text-sm flex items-center gap-1.5">
                <span>○</span> Eligible to Vote
              </span>
            )}
          </div>
        </div>

        {/* Informative banners based on state */}
        {account && !isRegistered && (
          <div className="mt-4 p-3 bg-amber-500/10 border border-amber-500/20 rounded-xl text-amber-300 text-xs">
            👉 Your wallet address is not registered in the smart contract whitelist. Ask the admin to register <span className="font-mono bg-black/40 px-1 py-0.5 rounded">{account}</span> on the Admin Dashboard.
          </div>
        )}

        {account && hasVoted && (
          <div className="mt-4 p-3 bg-purple-500/10 border border-purple-500/20 rounded-xl text-purple-300 text-xs">
            ✨ You have already cast your vote in this election! The smart contract permanently prevents duplicate voting.
          </div>
        )}

        {status === ElectionStatus.NOT_STARTED && (
          <div className="mt-4 p-3 bg-blue-500/10 border border-blue-500/20 rounded-xl text-blue-300 text-xs">
            ⏳ The election has not been opened yet by the administrator. Voting will become active once opened.
          </div>
        )}

        {status === ElectionStatus.CLOSED && (
          <div className="mt-4 p-3 bg-gray-700/50 border border-gray-600 rounded-xl text-gray-300 text-xs">
            🔒 This election is officially closed. No additional votes may be submitted. Check the Results tab.
          </div>
        )}
      </div>

      {/* Candidates List */}
      <div>
        <div className="flex items-center justify-between mb-6">
          <div>
            <h2 className="text-2xl font-bold text-white">Candidates on the Ballot</h2>
            <p className="text-xs text-gray-400 mt-0.5">Select a candidate and submit your transaction via MetaMask</p>
          </div>
          <span className="text-xs font-mono text-gray-400 bg-surface-card px-3 py-1 rounded-lg border border-surface-border">
            Total: {candidates.length}
          </span>
        </div>

        {candidates.length === 0 ? (
          <div className="bg-surface-card border border-surface-border rounded-2xl p-12 text-center text-gray-400">
            <span className="text-4xl block mb-2">📋</span>
            <p className="font-medium text-white">No candidates have been registered yet.</p>
            <p className="text-xs text-gray-500 mt-1">The election administrator must add candidates before voting can begin.</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {candidates.map((candidate) => {
              const isSubmittingThis = votingId === candidate.id;
              return (
                <div
                  key={candidate.id}
                  className="bg-surface-card border border-surface-border hover:border-blue-500/40 rounded-2xl p-6 shadow-xl flex flex-col justify-between transition-all"
                >
                  <div className="space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="w-12 h-12 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center text-white font-bold text-lg shadow-md">
                        {getInitials(candidate.name)}
                      </div>
                      <div className="text-right">
                        <span className="text-xs text-gray-400 block">Candidate</span>
                        <span className="font-mono text-xs text-blue-400 font-semibold">#{candidate.id}</span>
                      </div>
                    </div>

                    <div>
                      <h3 className="text-xl font-bold text-white">{candidate.name}</h3>
                      <p className="text-sm text-gray-400 mt-2 leading-relaxed min-h-[48px]">
                        {candidate.description || "No platform description provided."}
                      </p>
                    </div>
                  </div>

                  <div className="pt-6 border-t border-surface-border/80 mt-6 space-y-4">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-gray-400">Current Vote Count:</span>
                      <span className="font-mono font-bold text-white text-base bg-surface px-2.5 py-0.5 rounded border border-surface-border">
                        {candidate.voteCount}
                      </span>
                    </div>

                    <button
                      onClick={() => castVote(candidate.id)}
                      disabled={!canVote || votingId !== null}
                      className={`w-full py-3 px-4 rounded-xl font-semibold text-sm transition-all shadow-lg flex items-center justify-center gap-2 ${
                        canVote
                          ? "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-blue-600/30 active:scale-[0.98]"
                          : "bg-surface-border/50 text-gray-500 cursor-not-allowed"
                      }`}
                    >
                      {isSubmittingThis ? (
                        <>
                          <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                          <span>Confirming in MetaMask...</span>
                        </>
                      ) : !account ? (
                        "Connect Wallet to Vote"
                      ) : !isRegistered ? (
                        "Wallet Not Registered"
                      ) : hasVoted ? (
                        "Already Voted"
                      ) : status !== ElectionStatus.OPEN ? (
                        "Election Not Open"
                      ) : (
                        "Cast Vote 🗳️"
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
