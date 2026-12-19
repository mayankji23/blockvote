import { ethers } from "hardhat";
import * as fs from "fs";
import * as path from "path";

async function expectRevert(promise: Promise<any>, reason: string, label: string) {
  try {
    await promise;
    console.log(`❌ FAIL [${label}]: expected revert "${reason}" but tx succeeded`);
    process.exitCode = 1;
  } catch (e: any) {
    const msg = e.message || "";
    if (msg.includes(reason)) {
      console.log(`✅ PASS [${label}]: reverted with "${reason}"`);
    } else {
      console.log(`❌ FAIL [${label}]: wrong revert. Got: ${msg.slice(0, 120)}`);
      process.exitCode = 1;
    }
  }
}

function check(cond: boolean, label: string) {
  if (cond) console.log(`✅ PASS [${label}]`);
  else { console.log(`❌ FAIL [${label}]`); process.exitCode = 1; }
}

async function main() {
  const addr = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "frontend", "lib", "deployed-address.json"), "utf-8")
  ).address;
  const { abi } = JSON.parse(
    fs.readFileSync(path.join(__dirname, "..", "frontend", "lib", "BlockVote.json"), "utf-8")
  );

  const [admin, voter1, voter2, stranger] = await ethers.getSigners();
  const c = new ethers.Contract(addr, abi, admin);
  console.log(`Testing against ${addr}\n`);

  // 1. Admin adds 3 candidates
  await (await c.addCandidate("Alice Smith", "Decentralized Infrastructure")).wait();
  await (await c.addCandidate("Bob Johnson", "Zero Knowledge Research")).wait();
  await (await c.addCandidate("Carol Davis", "Web3 Public Goods")).wait();
  const cands = await c.getCandidates();
  check(cands.length === 3, "3 candidates added");

  // 2. Non-admin cannot add candidate
  await expectRevert(c.connect(stranger).addCandidate("Eve", "x"), "Not admin", "non-admin addCandidate blocked");

  // 3. Admin registers voters (single + batch)
  await (await c.registerVoter(voter1.address)).wait();
  await (await c.registerVoters([voter2.address])).wait();
  check(await c.isRegistered(voter1.address), "voter1 registered");
  check(await c.isRegistered(voter2.address), "voter2 registered (batch)");

  // 4. Open election
  await (await c.openElection()).wait();
  check(Number(await c.getElectionStatus()) === 1, "election OPEN");

  // 5. Voter1 votes for Alice (id 0)
  const voteTx = await c.connect(voter1).vote(0);
  const receipt = await voteTx.wait();
  console.log(`   vote tx hash: ${receipt.hash}`);
  const after = await c.getCandidates();
  check(Number(after[0].voteCount) === 1, "Alice voteCount = 1");
  check(await c.hasVoted(voter1.address), "voter1 marked hasVoted");

  // 6. Double vote blocked
  await expectRevert(c.connect(voter1).vote(1), "Already voted", "double vote blocked");

  // 7. Unregistered voter blocked
  await expectRevert(c.connect(stranger).vote(0), "Voter not registered", "unregistered vote blocked");

  // 8. Voter2 votes for Bob (id 1)
  await (await c.connect(voter2).vote(1)).wait();
  const after2 = await c.getResults();
  check(Number(after2[1].voteCount) === 1, "Bob voteCount = 1");

  // 9. Close election
  await (await c.closeElection()).wait();
  check(Number(await c.getElectionStatus()) === 2, "election CLOSED");

  // 10. Vote after close blocked
  await expectRevert(c.connect(voter2).vote(2), "Election not open", "post-close vote blocked");

  // 11. Winner (tie 1-1 → earliest added = Alice)
  const [wId, wName, wVotes] = await c.getWinner();
  check(Number(wId) === 0 && wName === "Alice Smith" && Number(wVotes) === 1, `winner = Alice Smith (tie-break), got ${wName}`);

  // 12. Voted events query (what /results page does)
  const filter = c.filters.Voted();
  const events = await c.queryFilter(filter, 0, "latest");
  check(events.length === 2, `2 Voted events found (got ${events.length})`);
  for (const ev of events) {
    const log: any = ev;
    console.log(`   event: voter=${log.args[0].slice(0,10)}... candidate=${log.args[1]} tx=${log.transactionHash.slice(0,18)}... block=${log.blockNumber}`);
  }

  console.log("\n🎉 E2E workflow test complete.");
}

main().catch((e) => { console.error(e); process.exit(1); });
