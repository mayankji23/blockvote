// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/**
 * @title BlockVote
 * @notice Educational blockchain-based e-voting smart contract.
 * @dev Votes are recorded publicly on-chain and are NOT anonymous.
 *      This system is NOT suitable for real elections.
 */
contract BlockVote {
    // ───── Types ─────
    enum ElectionStatus { NOT_STARTED, OPEN, CLOSED }

    struct Candidate {
        uint256 id;
        string name;
        string description;
        uint256 voteCount;
    }

    struct Voter {
        bool registered;
        bool hasVoted;
    }

    // ───── State ─────
    address public admin;
    ElectionStatus public electionStatus;

    Candidate[] private candidates;
    mapping(address => Voter) private voters;

    // ───── Events ─────
    event CandidateAdded(uint256 indexed id, string name);
    event VoterRegistered(address indexed voter);
    event ElectionOpened(uint256 timestamp);
    event ElectionClosed(uint256 timestamp);
    event Voted(address indexed voter, uint256 indexed candidateId, uint256 timestamp);

    // ───── Modifiers ─────
    modifier onlyAdmin() {
        require(msg.sender == admin, "Not admin");
        _;
    }

    // ───── Constructor ─────
    constructor() {
        admin = msg.sender;
        electionStatus = ElectionStatus.NOT_STARTED;
    }

    // ───── Admin Functions ─────

    /**
     * @notice Add a new candidate. Only callable by admin before or while election is open.
     */
    function addCandidate(string calldata _name, string calldata _description) external onlyAdmin {
        require(electionStatus != ElectionStatus.CLOSED, "Election is closed");
        uint256 id = candidates.length;
        candidates.push(Candidate(id, _name, _description, 0));
        emit CandidateAdded(id, _name);
    }

    /**
     * @notice Register a single voter address.
     */
    function registerVoter(address _voter) external onlyAdmin {
        require(!voters[_voter].registered, "Voter already registered");
        voters[_voter].registered = true;
        emit VoterRegistered(_voter);
    }

    /**
     * @notice Register multiple voter addresses in a single transaction.
     */
    function registerVoters(address[] calldata _voters) external onlyAdmin {
        for (uint256 i = 0; i < _voters.length; i++) {
            if (!voters[_voters[i]].registered) {
                voters[_voters[i]].registered = true;
                emit VoterRegistered(_voters[i]);
            }
        }
    }

    /**
     * @notice Open the election for voting.
     */
    function openElection() external onlyAdmin {
        require(electionStatus == ElectionStatus.NOT_STARTED, "Election already started");
        require(candidates.length > 0, "Add candidates first");
        electionStatus = ElectionStatus.OPEN;
        emit ElectionOpened(block.timestamp);
    }

    /**
     * @notice Close the election permanently.
     */
    function closeElection() external onlyAdmin {
        require(electionStatus == ElectionStatus.OPEN, "Election not open");
        electionStatus = ElectionStatus.CLOSED;
        emit ElectionClosed(block.timestamp);
    }

    // ───── Voter Functions ─────

    /**
     * @notice Cast a vote for a candidate. Requires election OPEN, voter registered, not already voted.
     */
    function vote(uint256 _candidateId) external {
        require(electionStatus == ElectionStatus.OPEN, "Election not open");
        require(voters[msg.sender].registered, "Voter not registered");
        require(!voters[msg.sender].hasVoted, "Already voted");
        require(_candidateId < candidates.length, "Invalid candidate");

        voters[msg.sender].hasVoted = true;
        candidates[_candidateId].voteCount += 1;
        emit Voted(msg.sender, _candidateId, block.timestamp);
    }

    // ───── View Functions ─────

    /**
     * @notice Get full details of all candidates.
     */
    function getCandidates() external view returns (Candidate[] memory) {
        return candidates;
    }

    /**
     * @notice Get election results: id, name, voteCount for each candidate.
     */
    function getResults() external view returns (Candidate[] memory) {
        return candidates;
    }

    /**
     * @notice Get the winner. On a tie the earliest-added candidate wins.
     * @return id The candidate id of the winner.
     * @return name The name of the winner.
     * @return voteCount The vote count of the winner.
     */
    function getWinner() external view returns (uint256 id, string memory name, uint256 voteCount) {
        require(candidates.length > 0, "No candidates");
        uint256 winnerId = 0;
        uint256 maxVotes = 0;
        for (uint256 i = 0; i < candidates.length; i++) {
            if (candidates[i].voteCount > maxVotes) {
                maxVotes = candidates[i].voteCount;
                winnerId = i;
            }
        }
        return (candidates[winnerId].id, candidates[winnerId].name, candidates[winnerId].voteCount);
    }

    /**
     * @notice Get the current election lifecycle status.
     */
    function getElectionStatus() external view returns (ElectionStatus) {
        return electionStatus;
    }

    /**
     * @notice Check if an address is registered as a voter.
     */
    function isRegistered(address _addr) external view returns (bool) {
        return voters[_addr].registered;
    }

    /**
     * @notice Check if an address has already cast a vote.
     */
    function hasVoted(address _addr) external view returns (bool) {
        return voters[_addr].hasVoted;
    }
}
