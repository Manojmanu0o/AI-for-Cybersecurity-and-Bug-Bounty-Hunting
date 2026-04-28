// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/cryptography/MerkleProof.sol";

contract CommitRevealPoll {
    bytes32 public merkleRoot;
    uint256 public commitEndTime;
    uint256 public revealEndTime;

    // Tracking state
    mapping(address => bool) public hasCommitted;
    mapping(address => bytes32) public commitments;
    mapping(address => bool) public hasRevealed;

    // Tally
    uint256 public yesVotes;
    uint256 public noVotes;

    event VoteCommitted(address indexed voter, bytes32 commitment);
    event VoteRevealed(address indexed voter, bool vote);

    constructor(
        bytes32 _merkleRoot,
        uint256 _commitDurationSecs,
        uint256 _revealDurationSecs
    ) {
        merkleRoot = _merkleRoot;
        commitEndTime = block.timestamp + _commitDurationSecs;
        revealEndTime = commitEndTime + _revealDurationSecs;
    }

    modifier onlyDuringCommit() {
        require(block.timestamp <= commitEndTime, "Commit phase has ended");
        _;
    }

    modifier onlyDuringReveal() {
        require(block.timestamp > commitEndTime, "Commit phase has not ended");
        require(block.timestamp <= revealEndTime, "Reveal phase has ended");
        _;
    }

    modifier onlyAfterReveal() {
        require(block.timestamp > revealEndTime, "Reveal phase has not ended");
        _;
    }

    /**
     * @dev Commits a hashed vote.
     * @param commitment The keccak256 hash of (vote, salt) where vote is boolean (true=yes, false=no)
     * @param merkleProof Proof that the sender is in the Merkle tree of eligible voters
     */
    function commitVote(bytes32 commitment, bytes32[] calldata merkleProof) external onlyDuringCommit {
        require(!hasCommitted[msg.sender], "Already committed");

        // Verify membership
        bytes32 leaf = keccak256(abi.encodePacked(msg.sender));
        require(MerkleProof.verify(merkleProof, merkleRoot, leaf), "Not an eligible voter");

        hasCommitted[msg.sender] = true;
        commitments[msg.sender] = commitment;

        emit VoteCommitted(msg.sender, commitment);
    }

    /**
     * @dev Reveals a previously committed vote.
     * @param vote The actual vote (true=yes, false=no)
     * @param salt The secret salt used during the commit
     */
    function revealVote(bool vote, string calldata salt) external onlyDuringReveal {
        require(hasCommitted[msg.sender], "Did not commit");
        require(!hasRevealed[msg.sender], "Already revealed");

        // Verify the commitment
        bytes32 expectedCommitment = keccak256(abi.encodePacked(vote, salt));
        require(commitments[msg.sender] == expectedCommitment, "Commitment mismatch");

        hasRevealed[msg.sender] = true;

        if (vote) {
            yesVotes += 1;
        } else {
            noVotes += 1;
        }

        emit VoteRevealed(msg.sender, vote);
    }
}
