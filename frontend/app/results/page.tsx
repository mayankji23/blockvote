"use client";

import { useEffect, useState, useCallback } from "react";
import { ethers } from "ethers";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import { getContract, getContractMetadata } from "@/lib/ethers";

enum ElectionStatus {
  NOT_STARTED = 0,
  OPEN = 1,
  CLOSED = 2,
}

interface CandidateResult {
  id: number;
  name: string;
  voteCount: number;
}

interface VoteHistoryEvent {
  voter: string;
  candidateId: number;
  candidateName: string;
  timestamp: number;
  transactionHash: string;
  blockNumber: number;
}

const CHART_COLORS = [
  "#3b82f6", // Blue
  "#8b5cf6", // Purple
  "#10b981", // Emerald
  "#f59e0b", // Amber
  "#ec4899", // Pink
  "#06b6d4", // Cyan
  "#f43f5e", // Rose
];

export default function ResultsPage() {
  const [status, setStatus] = useState<ElectionStatus>(ElectionStatus.NOT_STARTED);
  const [results, setResults] = useState<CandidateResult[]>([]);
  const [winner, setWinner] = useState<{ id: number; name: string; voteCount: number } | null>(null);
  const [totalVotes, setTotalVotes] = useState<number>(0);
  const [history, setHistory] = useState<VoteHistoryEvent[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [lastRefreshed, setLastRefreshed] = useState<Date>(new Date());
  // Same guard as the admin page: a restarted node wipes the chain, so the
  // saved address can point at empty space — don't silently show
  // "no candidates registered" when the real problem is the deployment.
  const [contractDown, setContractDown] = useState<string | null>(null);

  const fetchResults = useCallback(async () => {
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

      const [st, rawResults] = await Promise.all([
        contract.getElectionStatus(),
        contract.getResults(),
      ]);

      const electionSt = Number(st);
      setStatus(electionSt);

      const parsed: CandidateResult[] = rawResults.map((c: any) => ({
        id: Number(c.id),
        name: c.name,
        voteCount: Number(c.voteCount),
      }));
      setResults(parsed);

      const total = parsed.reduce((acc, curr) => acc + curr.voteCount, 0);
      setTotalVotes(total);

      // Fetch winner if there are candidates
      if (parsed.length > 0) {
        try {
          const [wId, wName, wVotes] = await contract.getWinner();
          setWinner({
            id: Number(wId),
            name: wName,
            voteCount: Number(wVotes),
          });
        } catch (wErr) {
          console.warn("Could not fetch winner:", wErr);
        }
      }

      // Fetch Voted events for transaction history
      try {
        const filter = contract.filters.Voted();
        const events = await contract.queryFilter(filter, 0, "latest");

        const parsedEvents: VoteHistoryEvent[] = [];
        for (const ev of events) {
          const log = ev as any;
          const candidateId = Number(log.args[1]);
          const matchedCand = parsed.find((c) => c.id === candidateId);
          parsedEvents.push({
            voter: log.args[0],
            candidateId: candidateId,
            candidateName: matchedCand ? matchedCand.name : `Candidate #${candidateId}`,
            timestamp: Number(log.args[2]),
            transactionHash: log.transactionHash,
            blockNumber: log.blockNumber,
          });
        }

        // Newest first
        parsedEvents.reverse();
        setHistory(parsedEvents);
      } catch (evErr) {
        console.warn("Could not query events:", evErr);
      }

      setLastRefreshed(new Date());
    } catch (err) {
      console.warn("Error fetching election results:", err);
      setContractDown(address || "unreachable");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchResults();
    const interval = setInterval(fetchResults, 10000);
    return () => clearInterval(interval);
  }, [fetchResults]);

  const handleManualRefresh = () => {
    setRefreshing(true);
    fetchResults();
  };

  const chartData = results.map((r) => ({
    name: r.name,
    votes: r.voteCount,
    percentage: totalVotes > 0 ? ((r.voteCount / totalVotes) * 100).toFixed(1) : 0,
  }));

  return (
    <div className="space-y-8 max-w-6xl mx-auto">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 bg-surface-card border border-surface-border rounded-2xl p-6 shadow-xl">
        <div>
          <h1 className="text-3xl font-extrabold text-white flex items-center gap-3">
            <span>📊 Election Results & Analytics</span>
          </h1>
          <p className="text-sm text-gray-400 mt-1">
            Real-time on-chain tally and transparent transaction audit trail
          </p>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-xs text-gray-400">
            Updated: {lastRefreshed.toLocaleTimeString()}
          </span>
          <button
            onClick={handleManualRefresh}
            disabled={refreshing}
            className="flex items-center gap-2 bg-surface hover:bg-surface-border border border-surface-border px-4 py-2 rounded-xl text-xs font-medium text-gray-200 transition-colors"
          >
            <span className={refreshing ? "animate-spin" : ""}>↻</span>
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Contract reachability — a restarted node wipes the chain, so the
          saved address can point at empty space. Say that loudly instead of
          pretending "no candidates registered" / "no votes cast yet". */}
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

      {/* Winner / Leader Banner */}
      {winner && results.length > 0 && (
        <div
          className={`border rounded-2xl p-6 shadow-2xl relative overflow-hidden ${
            status === ElectionStatus.CLOSED
              ? "bg-gradient-to-r from-purple-900/40 via-surface-card to-purple-900/40 border-purple-500/40"
              : "bg-gradient-to-r from-blue-900/30 via-surface-card to-blue-900/30 border-blue-500/30"
          }`}
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div
                className={`w-14 h-14 rounded-2xl flex items-center justify-center text-3xl shadow-lg ${
                  status === ElectionStatus.CLOSED ? "bg-purple-600/30 text-purple-300" : "bg-blue-600/30 text-blue-300"
                }`}
              >
                {status === ElectionStatus.CLOSED ? "🏆" : "⭐"}
              </div>
              <div>
                <span className="text-xs uppercase tracking-wider font-semibold text-gray-400">
                  {status === ElectionStatus.CLOSED ? "Official Election Winner" : "Current Vote Leader"}
                </span>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-white mt-0.5">
                  {winner.name}
                </h2>
                <p className="text-xs text-gray-400 mt-0.5">
                  Rule: In the event of a tie, the earliest-added candidate wins.
                </p>
              </div>
            </div>

            <div className="bg-surface/80 border border-surface-border rounded-xl px-5 py-3 text-center sm:text-right">
              <span className="text-xs text-gray-400 uppercase tracking-wider block">Total Votes</span>
              <span className="text-3xl font-extrabold text-blue-400 font-mono">
                {winner.voteCount}
              </span>
              <span className="text-xs text-gray-400 block mt-0.5">
                {totalVotes > 0 ? `${((winner.voteCount / totalVotes) * 100).toFixed(1)}% of total` : "0%"}
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Total Votes & Overview Counters */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-surface-card border border-surface-border p-5 rounded-2xl">
          <span className="text-xs text-gray-400 uppercase tracking-wider font-semibold">Total Votes Cast</span>
          <div className="text-3xl font-extrabold text-white mt-1 font-mono">{totalVotes}</div>
          <span className="text-xs text-emerald-400 mt-1 block">Live On-Chain Tally</span>
        </div>

        <div className="bg-surface-card border border-surface-border p-5 rounded-2xl">
          <span className="text-xs text-gray-400 uppercase tracking-wider font-semibold">Candidate Count</span>
          <div className="text-3xl font-extrabold text-white mt-1 font-mono">{results.length}</div>
          <span className="text-xs text-gray-400 mt-1 block">Contesting this election</span>
        </div>

        <div className="bg-surface-card border border-surface-border p-5 rounded-2xl">
          <span className="text-xs text-gray-400 uppercase tracking-wider font-semibold">Election Status</span>
          <div className="text-xl font-bold mt-2 font-mono">
            {status === ElectionStatus.NOT_STARTED && <span className="text-amber-400">NOT STARTED</span>}
            {status === ElectionStatus.OPEN && <span className="text-emerald-400 animate-pulse">OPEN & ACTIVE</span>}
            {status === ElectionStatus.CLOSED && <span className="text-purple-400">CLOSED</span>}
          </div>
          <span className="text-xs text-gray-400 mt-1 block">Chain ID: 31337</span>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        {/* Bar Chart */}
        <div className="bg-surface-card border border-surface-border rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-bold text-white mb-6 flex items-center justify-between">
            <span>📊 Vote Distribution (Bar Chart)</span>
            <span className="text-xs font-normal text-gray-400">Votes per candidate</span>
          </h2>

          {results.length === 0 ? (
            <div className="h-64 flex items-center justify-center text-gray-500 text-sm">
              No candidates registered
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={chartData} margin={{ top: 10, right: 10, left: -20, bottom: 20 }}>
                  <XAxis
                    dataKey="name"
                    stroke="#64748b"
                    fontSize={12}
                    tickLine={false}
                    interval={0}
                    angle={-15}
                    textAnchor="end"
                  />
                  <YAxis stroke="#64748b" fontSize={12} allowDecimals={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#111827",
                      borderColor: "#27354a",
                      borderRadius: "12px",
                      color: "#fff",
                      fontSize: "12px",
                    }}
                    cursor={{ fill: "rgba(59, 130, 246, 0.05)" }}
                  />
                  <Bar dataKey="votes" fill="#3b82f6" radius={[6, 6, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>

        {/* Pie Chart */}
        <div className="bg-surface-card border border-surface-border rounded-2xl p-6 shadow-xl">
          <h2 className="text-lg font-bold text-white mb-6 flex items-center justify-between">
            <span>🥧 Share of Votes (Pie Chart)</span>
            <span className="text-xs font-normal text-gray-400">Percentage share</span>
          </h2>

          {totalVotes === 0 ? (
            <div className="h-72 flex flex-col items-center justify-center text-gray-500 text-sm gap-2">
              <span>🗳️</span>
              <span>No votes have been cast yet.</span>
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={chartData}
                    dataKey="votes"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    outerRadius={95}
                    innerRadius={50}
                    paddingAngle={3}
                  >
                    {chartData.map((_, index) => (
                      <Cell
                        key={`cell-${index}`}
                        fill={CHART_COLORS[index % CHART_COLORS.length]}
                      />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#111827",
                      borderColor: "#27354a",
                      borderRadius: "12px",
                      color: "#fff",
                      fontSize: "12px",
                    }}
                  />
                  <Legend
                    wrapperStyle={{ fontSize: "12px", paddingTop: "8px" }}
                    iconType="circle"
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Transaction History (Voted Events) */}
      <div className="bg-surface-card border border-surface-border rounded-2xl p-6 shadow-xl">
        <div className="flex items-center justify-between mb-4">
          <div>
            <h2 className="text-xl font-bold text-white">Public Transaction Audit Log</h2>
            <p className="text-xs text-gray-400 mt-0.5">
              Every vote verified via on-chain <code className="text-blue-400">Voted</code> event logs
            </p>
          </div>
          <span className="text-xs font-mono text-gray-400 bg-surface px-3 py-1.5 rounded-lg border border-surface-border">
            Total Audited: {history.length}
          </span>
        </div>

        {history.length === 0 ? (
          <div className="text-center py-12 text-gray-500 text-sm">
            No voting transactions recorded on-chain yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-surface border-b border-surface-border text-xs text-gray-400 uppercase">
                <tr>
                  <th className="py-3 px-4">Voter Address</th>
                  <th className="py-3 px-4">Voted For</th>
                  <th className="py-3 px-4">Transaction Hash</th>
                  <th className="py-3 px-4">Block</th>
                  <th className="py-3 px-4 text-right">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-surface-border font-mono text-xs">
                {history.map((h, i) => (
                  <tr key={`${h.transactionHash}-${i}`} className="hover:bg-surface/50 transition-colors">
                    <td className="py-3.5 px-4 text-gray-200">
                      {h.voter.slice(0, 8)}...{h.voter.slice(-6)}
                    </td>
                    <td className="py-3.5 px-4 font-sans font-medium text-white">
                      <span className="inline-block px-2 py-0.5 rounded bg-blue-500/10 text-blue-300 border border-blue-500/20 mr-1.5 font-mono text-xs">
                        #{h.candidateId}
                      </span>
                      {h.candidateName}
                    </td>
                    <td className="py-3.5 px-4 text-blue-400 max-w-xs truncate">
                      {h.transactionHash.slice(0, 16)}...
                    </td>
                    <td className="py-3.5 px-4 text-gray-400">#{h.blockNumber}</td>
                    <td className="py-3.5 px-4 text-right text-gray-400">
                      {new Date(h.timestamp * 1000).toLocaleTimeString()}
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
