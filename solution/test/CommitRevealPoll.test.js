import { expect } from "chai";
import hre from "hardhat";
import { MerkleTree } from "merkletreejs";
import keccak256 from "keccak256";
import { time } from "@nomicfoundation/hardhat-toolbox/network-helpers.js";

describe("CommitRevealPoll", function () {
  let poll;
  let owner;
  let voter1;
  let voter2;
  let nonVoter;
  let addrs;
  let merkleTree;
  let merkleRoot;
  let leaves;

  const COMMIT_DURATION = 60 * 60; // 1 hour
  const REVEAL_DURATION = 60 * 60; // 1 hour

  beforeEach(async function () {
    [owner, voter1, voter2, nonVoter, ...addrs] = await hre.ethers.getSigners();

    // Create Merkle Tree
    const voters = [voter1.address, voter2.address];
    leaves = voters.map(addr => hre.ethers.solidityPackedKeccak256(['address'], [addr]));
    merkleTree = new MerkleTree(leaves, hre.ethers.keccak256, { sortPairs: true });
    merkleRoot = merkleTree.getHexRoot();

    const Poll = await hre.ethers.getContractFactory("CommitRevealPoll");
    poll = await Poll.deploy(merkleRoot, COMMIT_DURATION, REVEAL_DURATION);
  });

  describe("Deployment", function () {
    it("Should set the right merkle root and timings", async function () {
      expect(await poll.merkleRoot()).to.equal(merkleRoot);
      const latestTime = await time.latest();
      expect(await poll.commitEndTime()).to.be.closeTo(latestTime + COMMIT_DURATION, 5);
      expect(await poll.revealEndTime()).to.be.closeTo(latestTime + COMMIT_DURATION + REVEAL_DURATION, 5);
    });
  });

  describe("Commit Phase", function () {
    it("Should allow an eligible voter to commit", async function () {
      const leaf = hre.ethers.solidityPackedKeccak256(['address'], [voter1.address]);
      const proof = merkleTree.getHexProof(leaf);

      const vote = true;
      const salt = "secret123";
      const commitment = hre.ethers.solidityPackedKeccak256(['bool', 'string'], [vote, salt]);

      await expect(poll.connect(voter1).commitVote(commitment, proof))
        .to.emit(poll, "VoteCommitted")
        .withArgs(voter1.address, commitment);

      expect(await poll.hasCommitted(voter1.address)).to.equal(true);
      expect(await poll.commitments(voter1.address)).to.equal(commitment);
    });

    it("Should prevent non-eligible voters from committing", async function () {
      const leaf = hre.ethers.solidityPackedKeccak256(['address'], [nonVoter.address]);
      const proof = merkleTree.getHexProof(leaf); // will be invalid for root

      const vote = true;
      const salt = "secret123";
      const commitment = hre.ethers.solidityPackedKeccak256(['bool', 'string'], [vote, salt]);

      await expect(poll.connect(nonVoter).commitVote(commitment, proof)).to.be.revertedWith("Not an eligible voter");
    });

    it("Should prevent committing twice", async function () {
      const leaf = hre.ethers.solidityPackedKeccak256(['address'], [voter1.address]);
      const proof = merkleTree.getHexProof(leaf);
      const commitment = hre.ethers.solidityPackedKeccak256(['bool', 'string'], [true, "salt"]);

      await poll.connect(voter1).commitVote(commitment, proof);
      await expect(poll.connect(voter1).commitVote(commitment, proof)).to.be.revertedWith("Already committed");
    });

    it("Should prevent committing after phase ends", async function () {
      await time.increase(COMMIT_DURATION + 1);

      const leaf = hre.ethers.solidityPackedKeccak256(['address'], [voter1.address]);
      const proof = merkleTree.getHexProof(leaf);
      const commitment = hre.ethers.solidityPackedKeccak256(['bool', 'string'], [true, "salt"]);

      await expect(poll.connect(voter1).commitVote(commitment, proof)).to.be.revertedWith("Commit phase has ended");
    });
  });

  describe("Reveal Phase", function () {
    let voter1Commitment;
    let voter1Vote = true;
    let voter1Salt = "mySecretSalt";

    beforeEach(async function () {
      const leaf = hre.ethers.solidityPackedKeccak256(['address'], [voter1.address]);
      const proof = merkleTree.getHexProof(leaf);
      voter1Commitment = hre.ethers.solidityPackedKeccak256(['bool', 'string'], [voter1Vote, voter1Salt]);
      await poll.connect(voter1).commitVote(voter1Commitment, proof);
    });

    it("Should revert if reveal phase hasn't started", async function () {
      await expect(poll.connect(voter1).revealVote(voter1Vote, voter1Salt)).to.be.revertedWith("Commit phase has not ended");
    });

    it("Should allow revealing an honest vote", async function () {
      await time.increase(COMMIT_DURATION + 1);

      await expect(poll.connect(voter1).revealVote(voter1Vote, voter1Salt))
        .to.emit(poll, "VoteRevealed")
        .withArgs(voter1.address, voter1Vote);

      expect(await poll.hasRevealed(voter1.address)).to.equal(true);
      expect(await poll.yesVotes()).to.equal(1);
      expect(await poll.noVotes()).to.equal(0);
    });

    it("Should prevent revealing with wrong salt or vote", async function () {
      await time.increase(COMMIT_DURATION + 1);

      await expect(poll.connect(voter1).revealVote(voter1Vote, "wrongSalt")).to.be.revertedWith("Commitment mismatch");
      await expect(poll.connect(voter1).revealVote(false, voter1Salt)).to.be.revertedWith("Commitment mismatch");
    });

    it("Should prevent revealing twice", async function () {
      await time.increase(COMMIT_DURATION + 1);
      await poll.connect(voter1).revealVote(voter1Vote, voter1Salt);
      await expect(poll.connect(voter1).revealVote(voter1Vote, voter1Salt)).to.be.revertedWith("Already revealed");
    });

    it("Should prevent revealing after phase ends", async function () {
      await time.increase(COMMIT_DURATION + REVEAL_DURATION + 1);
      await expect(poll.connect(voter1).revealVote(voter1Vote, voter1Salt)).to.be.revertedWith("Reveal phase has ended");
    });
  });
});
