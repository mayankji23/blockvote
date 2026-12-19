const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("BlockVote", function () {
  let blockVote;
  let admin, voter1, voter2, nonAdmin;

  beforeEach(async function () {
    [admin, voter1, voter2, nonAdmin] = await ethers.getSigners();
    const BlockVote = await ethers.getContractFactory("BlockVote");
    blockVote = await BlockVote.deploy();
    await blockVote.waitForDeployment();
  });

  // ───── Admin Access Control ─────
  describe("Admin access control", function () {
    it("should set deployer as admin", async function () {
      expect(await blockVote.admin()).to.equal(admin.address);
    });

    it("should revert addCandidate from non-admin", async function () {
      await expect(
        blockVote.connect(nonAdmin).addCandidate("Alice", "Candidate A")
      ).to.be.revertedWith("Not admin");
    });

    it("should revert registerVoter from non-admin", async function () {
      await expect(
        blockVote.connect(nonAdmin).registerVoter(voter1.address)
      ).to.be.revertedWith("Not admin");
    });

    it("should revert registerVoters from non-admin", async function () {
      await expect(
        blockVote.connect(nonAdmin).registerVoters([voter1.address])
      ).to.be.revertedWith("Not admin");
    });

    it("should revert openElection from non-admin", async function () {
      await blockVote.addCandidate("Alice", "Candidate A");
      await expect(
        blockVote.connect(nonAdmin).openElection()
      ).to.be.revertedWith("Not admin");
    });

    it("should revert closeElection from non-admin", async function () {
      await blockVote.addCandidate("Alice", "Candidate A");
      await blockVote.openElection();
      await expect(
        blockVote.connect(nonAdmin).closeElection()
      ).to.be.revertedWith("Not admin");
    });
  });

  // ───── Candidate Management ─────
  describe("Candidate management", function () {
    it("should add a candidate and emit CandidateAdded", async function () {
      await expect(blockVote.addCandidate("Alice", "Candidate A"))
        .to.emit(blockVote, "CandidateAdded")
        .withArgs(0, "Alice");

      const candidates = await blockVote.getCandidates();
      expect(candidates.length).to.equal(1);
      expect(candidates[0].name).to.equal("Alice");
      expect(candidates[0].description).to.equal("Candidate A");
      expect(candidates[0].voteCount).to.equal(0);
    });

    it("should add multiple candidates with incrementing IDs", async function () {
      await blockVote.addCandidate("Alice", "Candidate A");
      await blockVote.addCandidate("Bob", "Candidate B");
      await blockVote.addCandidate("Charlie", "Candidate C");

      const candidates = await blockVote.getCandidates();
      expect(candidates.length).to.equal(3);
      expect(candidates[0].id).to.equal(0);
      expect(candidates[1].id).to.equal(1);
      expect(candidates[2].id).to.equal(2);
    });
  });

  // ───── Voter Registration ─────
  describe("Voter registration", function () {
    it("should register a voter and emit VoterRegistered", async function () {
      await expect(blockVote.registerVoter(voter1.address))
        .to.emit(blockVote, "VoterRegistered")
        .withArgs(voter1.address);

      expect(await blockVote.isRegistered(voter1.address)).to.be.true;
    });

    it("should register multiple voters in batch", async function () {
      await blockVote.registerVoters([voter1.address, voter2.address]);
      expect(await blockVote.isRegistered(voter1.address)).to.be.true;
      expect(await blockVote.isRegistered(voter2.address)).to.be.true;
    });

    it("should revert duplicate single registration", async function () {
      await blockVote.registerVoter(voter1.address);
      await expect(
        blockVote.registerVoter(voter1.address)
      ).to.be.revertedWith("Voter already registered");
    });

    it("batch registerVoters should skip already-registered silently", async function () {
      await blockVote.registerVoter(voter1.address);
      // Should not revert, just skips voter1
      await blockVote.registerVoters([voter1.address, voter2.address]);
      expect(await blockVote.isRegistered(voter2.address)).to.be.true;
    });
  });

  // ───── Election Lifecycle ─────
  describe("Election lifecycle", function () {
    it("should start with NOT_STARTED status", async function () {
      expect(await blockVote.getElectionStatus()).to.equal(0); // NOT_STARTED
    });

    it("should not open election without candidates", async function () {
      await expect(blockVote.openElection()).to.be.revertedWith(
        "Add candidates first"
      );
    });

    it("should open election and emit ElectionOpened", async function () {
      await blockVote.addCandidate("Alice", "Candidate A");
      await expect(blockVote.openElection()).to.emit(
        blockVote,
        "ElectionOpened"
      );
      expect(await blockVote.getElectionStatus()).to.equal(1); // OPEN
    });

    it("should close election and emit ElectionClosed", async function () {
      await blockVote.addCandidate("Alice", "Candidate A");
      await blockVote.openElection();
      await expect(blockVote.closeElection()).to.emit(
        blockVote,
        "ElectionClosed"
      );
      expect(await blockVote.getElectionStatus()).to.equal(2); // CLOSED
    });

    it("should not open election twice", async function () {
      await blockVote.addCandidate("Alice", "Candidate A");
      await blockVote.openElection();
      await expect(blockVote.openElection()).to.be.revertedWith(
        "Election already started"
      );
    });
  });

  // ───── Voting ─────
  describe("Voting", function () {
    beforeEach(async function () {
      await blockVote.addCandidate("Alice", "Candidate A");
      await blockVote.addCandidate("Bob", "Candidate B");
      await blockVote.addCandidate("Charlie", "Candidate C");
      await blockVote.registerVoter(voter1.address);
      await blockVote.registerVoter(voter2.address);
    });

    it("should not allow voting before election is open", async function () {
      await expect(
        blockVote.connect(voter1).vote(0)
      ).to.be.revertedWith("Election not open");
    });

    it("should not allow unregistered voter to vote", async function () {
      await blockVote.openElection();
      await expect(
        blockVote.connect(nonAdmin).vote(0)
      ).to.be.revertedWith("Voter not registered");
    });

    it("should allow registered voter to vote and emit Voted", async function () {
      await blockVote.openElection();
      await expect(blockVote.connect(voter1).vote(0))
        .to.emit(blockVote, "Voted");
      const filter = blockVote.filters.Voted(voter1.address, 0);
      const events = await blockVote.queryFilter(filter);
      expect(events.length).to.equal(1);
    });

    it("should increment vote count by exactly 1", async function () {
      await blockVote.openElection();
      await blockVote.connect(voter1).vote(0);

      const candidates = await blockVote.getCandidates();
      expect(candidates[0].voteCount).to.equal(1);
      expect(candidates[1].voteCount).to.equal(0);
    });

    it("should mark voter as hasVoted after voting", async function () {
      await blockVote.openElection();
      await blockVote.connect(voter1).vote(0);
      expect(await blockVote.hasVoted(voter1.address)).to.be.true;
    });

    it("should revert double voting with 'Already voted'", async function () {
      await blockVote.openElection();
      await blockVote.connect(voter1).vote(0);
      await expect(
        blockVote.connect(voter1).vote(1)
      ).to.be.revertedWith("Already voted");
    });

    it("should revert on invalid candidateId", async function () {
      await blockVote.openElection();
      await expect(
        blockVote.connect(voter1).vote(99)
      ).to.be.revertedWith("Invalid candidate");
    });

    it("should block voting after election is closed", async function () {
      await blockVote.openElection();
      await blockVote.closeElection();
      await expect(
        blockVote.connect(voter1).vote(0)
      ).to.be.revertedWith("Election not open");
    });
  });

  // ───── Results & Winner ─────
  describe("Results and winner", function () {
    beforeEach(async function () {
      await blockVote.addCandidate("Alice", "Candidate A");
      await blockVote.addCandidate("Bob", "Candidate B");
      await blockVote.addCandidate("Charlie", "Candidate C");
      await blockVote.registerVoter(voter1.address);
      await blockVote.registerVoter(voter2.address);
      await blockVote.openElection();
    });

    it("getResults should match on-chain vote counts", async function () {
      await blockVote.connect(voter1).vote(1); // Vote for Bob
      const results = await blockVote.getResults();
      expect(results[0].voteCount).to.equal(0);
      expect(results[1].voteCount).to.equal(1);
      expect(results[2].voteCount).to.equal(0);
    });

    it("getWinner should return correct winner", async function () {
      await blockVote.connect(voter1).vote(1); // Vote for Bob
      await blockVote.connect(voter2).vote(1); // Vote for Bob

      const [id, name, voteCount] = await blockVote.getWinner();
      expect(id).to.equal(1);
      expect(name).to.equal("Bob");
      expect(voteCount).to.equal(2);
    });

    it("getWinner should return earliest candidate on tie", async function () {
      await blockVote.connect(voter1).vote(0); // Vote for Alice
      await blockVote.connect(voter2).vote(1); // Vote for Bob (tie)

      const [id, name] = await blockVote.getWinner();
      // On a tie, earliest-added wins (Alice has id 0)
      expect(id).to.equal(0);
      expect(name).to.equal("Alice");
    });

    it("getWinner with no votes should return first candidate", async function () {
      const [id, name, voteCount] = await blockVote.getWinner();
      expect(id).to.equal(0);
      expect(name).to.equal("Alice");
      expect(voteCount).to.equal(0);
    });
  });
});

// Helper to get latest block timestamp (approximate for event checks)
async function getTimestamp() {
  const block = await ethers.provider.getBlock("latest");
  return block.timestamp;
}
