import { anyValue } from "@nomicfoundation/hardhat-ethers-chai-matchers/withArgs";
import { expect } from "chai";
import type { ContractTransactionResponse } from "ethers";
import { network } from "hardhat";

// Sepolia prices storage creation like Amsterdam (EIP-8037): a new slot costs ~108k gas
// instead of ~20k. Measuring the VRF callback under an older hardfork gave ~107k when
// Sepolia needed ~460k, so the 140k limit of v2 made every fulfillment revert.
const { ethers, networkHelpers } = await network.create({
  override: { hardfork: "amsterdam" },
});

const BASE_URI = "ipfs://ironhash-metadata/";
const FORGE_COST = ethers.parseEther("10");
const CLAIM_AMOUNT = ethers.parseEther("100");
const FUND_AMOUNT = 1_000n;

async function deployFixture() {
  const [owner, player, other] = await ethers.getSigners();

  const coordinator = await ethers.deployContract("VRFCoordinatorMock", [
    0n,
    0n,
    1n,
  ]);
  // Read the subscription id from the SubscriptionCreated event, not from a
  // staticCall: the mock's id is only valid for the transaction that created it.
  const createTx = await coordinator.createSubscription();
  const createReceipt = await createTx.wait();
  if (!createReceipt) throw new Error("createSubscription() was not mined");
  const [created] = await coordinator.queryFilter(
    coordinator.filters.SubscriptionCreated(),
    createReceipt.blockNumber,
  );
  const subscriptionId = created.args.subId;
  await coordinator.fundSubscription(subscriptionId, FUND_AMOUNT);

  const rune = await ethers.deployContract("RuneToken");
  const items = await ethers.deployContract("IronHashItems", [
    await coordinator.getAddress(),
    await rune.getAddress(),
    subscriptionId,
    ethers.ZeroHash,
    BASE_URI,
  ]);
  await coordinator.addConsumer(subscriptionId, await items.getAddress());

  return { owner, player, other, coordinator, rune, items };
}

/// Returns the VRF requestId emitted by ForgeRequested in `tx`.
async function requestIdFrom(
  items: Awaited<ReturnType<typeof deployFixture>>["items"],
  tx: ContractTransactionResponse,
): Promise<bigint> {
  const receipt = await tx.wait();
  if (!receipt) throw new Error("forge() transaction was not mined");

  const [event] = await items.queryFilter(
    items.filters.ForgeRequested(),
    receipt.blockNumber,
  );
  return event.args.requestId;
}

/// Forges as `player` and returns the VRF requestId.
async function forgeAs(
  items: Awaited<ReturnType<typeof deployFixture>>["items"],
  player: Awaited<ReturnType<typeof deployFixture>>["player"],
): Promise<bigint> {
  return requestIdFrom(items, await items.connect(player).forge());
}

/// Plays the VRF coordinator: delivers `word` as the random number for `requestId`.
async function fulfill(
  coordinator: Awaited<ReturnType<typeof deployFixture>>["coordinator"],
  items: Awaited<ReturnType<typeof deployFixture>>["items"],
  requestId: bigint,
  word: bigint,
) {
  return coordinator.fulfillRandomWordsWithOverride(
    requestId,
    await items.getAddress(),
    [word],
  );
}

describe("IronHashItems", function () {
  it("forges an item: takes RUNE, then mints on fulfillment", async function () {
    const { player, coordinator, rune, items } =
      await networkHelpers.loadFixture(deployFixture);

    await rune.connect(player).claim();
    await rune.connect(player).approve(await items.getAddress(), FORGE_COST);

    const tx = await items.connect(player).forge();
    const requestId = await requestIdFrom(items, tx);

    await expect(tx)
      .to.emit(items, "ForgeRequested")
      .withArgs(requestId, player.address);
    await expect(tx).to.changeTokenBalances(ethers, rune, [player], [-FORGE_COST]);

    await expect(fulfill(coordinator, items, requestId, 0n))
      .to.emit(items, "ItemForged")
      .withArgs(0n, player.address, 0n);

    expect(await items.ownerOf(0n)).to.equal(player.address);
    expect(await items.tokenURI(0n)).to.equal(`${BASE_URI}common.json`);
  });

  it("fails without approve", async function () {
    const { player, rune, items } = await networkHelpers.loadFixture(deployFixture);

    await rune.connect(player).claim();

    await expect(items.connect(player).forge())
      .to.be.revertedWithCustomError(rune, "ERC20InsufficientAllowance");
  });

  it("fails when the caller has less than FORGE_COST RUNE", async function () {
    const { player, rune, items } = await networkHelpers.loadFixture(deployFixture);

    // Approved, but never claimed: balance is zero.
    await rune.connect(player).approve(await items.getAddress(), FORGE_COST);

    await expect(items.connect(player).forge())
      .to.be.revertedWithCustomError(rune, "ERC20InsufficientBalance");
  });

  it("distributes rarities according to random % 100", async function () {
    const { player, coordinator, rune, items } =
      await networkHelpers.loadFixture(deployFixture);

    // One claim gives 100 RUNE, enough for 10 forges.
    await rune.connect(player).claim();
    await rune.connect(player).approve(await items.getAddress(), CLAIM_AMOUNT);

    // [random word, expected rarity]
    const cases: Array<[bigint, string]> = [
      [0n, "common"],
      [59n, "common"],
      [60n, "rare"],
      [84n, "rare"],
      [85n, "epic"],
      [96n, "epic"],
      [97n, "legendary"],
      [99n, "legendary"],
      [150n, "common"], // 150 % 100 = 50
      [260n, "rare"], // 260 % 100 = 60
    ];

    for (let tokenId = 0; tokenId < cases.length; tokenId++) {
      const [word, rarity] = cases[tokenId];
      const requestId = await forgeAs(items, player);
      await fulfill(coordinator, items, requestId, word);

      expect(await items.ownerOf(tokenId)).to.equal(player.address);
      expect(await items.tokenURI(tokenId)).to.equal(`${BASE_URI}${rarity}.json`);
    }
  });

  it("asks VRF to be paid in LINK", async function () {
    const { player, coordinator, rune, items } =
      await networkHelpers.loadFixture(deployFixture);

    await rune.connect(player).claim();
    await rune.connect(player).approve(await items.getAddress(), FORGE_COST);
    const tx = await items.connect(player).forge();
    const receipt = await tx.wait();
    if (!receipt) throw new Error("forge() transaction was not mined");

    const [requested] = await coordinator.queryFilter(
      coordinator.filters.RandomWordsRequested(),
      receipt.blockNumber,
    );
    // VRFV2PlusClient._argsToBytes(ExtraArgsV1({nativePayment: false})):
    // selector 0x92fd1338 followed by abi.encode(false).
    const expected = ethers.concat([
      "0x92fd1338",
      ethers.AbiCoder.defaultAbiCoder().encode(["bool"], [false]),
    ]);
    expect(requested.args.extraArgs).to.equal(expected);
    expect(requested.args.callbackGasLimit).to.equal(await items.callbackGasLimit());
  });

  it("fulfillment fits in callbackGasLimit with margin (worst case)", async function () {
    const { player, coordinator, rune } = await networkHelpers.loadFixture(deployFixture);

    // Worst case: the contract's first item (_nextTokenId goes 0 -> 1), the player's first
    // item (new balance slot), a new owner slot and a non-Common rarity (new rarityOf
    // slot): 4 storage slots created. The 67-character base URI is the one in use.
    const longBaseURI = `ipfs://${"b".repeat(59)}/`;
    const subscriptionId = (
      await coordinator.queryFilter(coordinator.filters.SubscriptionCreated())
    )[0].args.subId;
    const items = await ethers.deployContract("IronHashItems", [
      await coordinator.getAddress(),
      await rune.getAddress(),
      subscriptionId,
      ethers.ZeroHash,
      longBaseURI,
    ]);
    await coordinator.addConsumer(subscriptionId, await items.getAddress());

    await rune.connect(player).claim();
    await rune.connect(player).approve(await items.getAddress(), FORGE_COST);
    const requestId = await forgeAs(items, player);

    // Call the callback the way the coordinator does, and measure it.
    const coordinatorAddress = await coordinator.getAddress();
    await networkHelpers.impersonateAccount(coordinatorAddress);
    await networkHelpers.setBalance(coordinatorAddress, ethers.parseEther("1"));
    const asCoordinator = await ethers.getSigner(coordinatorAddress);
    const estimate = await items
      .connect(asCoordinator)
      .rawFulfillRandomWords.estimateGas(requestId, [97n]);
    // Remove the 21,000 intrinsic gas of a transaction; calldata cost stays in as margin.
    const callbackGas = estimate - 21_000n;
    const limit = await items.callbackGasLimit();
    console.log(`      callback gas (worst case): ${callbackGas} of ${limit}`);

    // At least 25 % headroom over the measured cost.
    expect(callbackGas * 125n / 100n).to.be.lessThanOrEqual(limit);

    // And it really runs: the item is minted with the longest URI.
    await items.connect(asCoordinator).rawFulfillRandomWords(requestId, [97n]);
    expect(await items.tokenURI(0n)).to.equal(`${longBaseURI}legendary.json`);
  });

  it("stores the rarity and reverts tokenURI for tokens that do not exist", async function () {
    const { player, coordinator, rune, items } =
      await networkHelpers.loadFixture(deployFixture);

    await expect(items.tokenURI(0n)).to.be.revertedWithCustomError(
      items,
      "ERC721NonexistentToken",
    );

    await rune.connect(player).claim();
    await rune.connect(player).approve(await items.getAddress(), FORGE_COST);
    await fulfill(coordinator, items, await forgeAs(items, player), 90n);

    expect(await items.rarityOf(0n)).to.equal(2n); // Epic
    expect(await items.tokenURI(0n)).to.equal(`${BASE_URI}epic.json`);
  });
});

describe("IronHashItems callbackGasLimit", function () {
  it("lets the owner change it and uses the new value in the next request", async function () {
    const { owner, player, coordinator, rune, items } =
      await networkHelpers.loadFixture(deployFixture);

    await expect(items.connect(owner).setCallbackGasLimit(600_000))
      .to.emit(items, "CallbackGasLimitUpdated")
      .withArgs(600_000);
    expect(await items.callbackGasLimit()).to.equal(600_000n);

    await rune.connect(player).claim();
    await rune.connect(player).approve(await items.getAddress(), FORGE_COST);
    const receipt = await (await items.connect(player).forge()).wait();
    if (!receipt) throw new Error("forge() transaction was not mined");
    const [requested] = await coordinator.queryFilter(
      coordinator.filters.RandomWordsRequested(),
      receipt.blockNumber,
    );
    expect(requested.args.callbackGasLimit).to.equal(600_000n);
  });

  it("rejects changes from anyone but the owner", async function () {
    const { player, items } = await networkHelpers.loadFixture(deployFixture);

    await expect(items.connect(player).setCallbackGasLimit(1)).to.be.revertedWith(
      "Only callable by owner",
    );
  });
});

describe("IronHashItems baseURI", function () {
  it("lets the owner repoint every token to new metadata", async function () {
    const { owner, player, coordinator, rune, items } =
      await networkHelpers.loadFixture(deployFixture);
    await rune.connect(player).claim();
    await rune.connect(player).approve(await items.getAddress(), FORGE_COST);
    await fulfill(coordinator, items, await forgeAs(items, player), 97n); // Legendary

    const newBase = "ipfs://new-metadata-cid/";
    await expect(items.connect(owner).setBaseURI(newBase))
      .to.emit(items, "BaseURIUpdated")
      .withArgs(newBase);
    expect(await items.baseURI()).to.equal(newBase);
    expect(await items.tokenURI(0n)).to.equal(`${newBase}legendary.json`);
  });

  it("rejects changes from anyone but the owner", async function () {
    const { player, items } = await networkHelpers.loadFixture(deployFixture);

    await expect(items.connect(player).setBaseURI("ipfs://x/")).to.be.revertedWith(
      "Only callable by owner",
    );
  });
});

describe("IronHashItems RUNE escrow and refunds", function () {
  async function forgedFixture() {
    const f = await deployFixture();
    await f.rune.connect(f.player).claim();
    await f.rune.connect(f.player).approve(await f.items.getAddress(), FORGE_COST);
    return f;
  }

  it("holds the RUNE while pending and burns it when the item is minted", async function () {
    const { player, coordinator, rune, items } = await networkHelpers.loadFixture(forgedFixture);
    const supplyBefore = await rune.totalSupply();

    const requestId = await forgeAs(items, player);
    expect(await rune.balanceOf(await items.getAddress())).to.equal(FORGE_COST);
    expect(await rune.totalSupply()).to.equal(supplyBefore);
    expect(await items.isRefundable(requestId)).to.equal(false); // pending

    await fulfill(coordinator, items, requestId, 0n);
    expect(await rune.balanceOf(await items.getAddress())).to.equal(0n);
    expect(await rune.totalSupply()).to.equal(supplyBefore - FORGE_COST);
    expect(await items.isRefundable(requestId)).to.equal(false); // minted
    await expect(items.refund(requestId))
      .to.be.revertedWithCustomError(items, "NotRefundable")
      .withArgs(requestId);
  });

  it("refunds a forge whose callback reverted, once, to the player", async function () {
    const { owner, player, other, coordinator, rune, items } =
      await networkHelpers.loadFixture(forgedFixture);

    // Too little gas for the callback: it reverts, as v2's 140k did on Sepolia.
    await items.connect(owner).setCallbackGasLimit(50_000);
    const requestId = await forgeAs(items, player);

    await expect(fulfill(coordinator, items, requestId, 0n))
      .to.emit(coordinator, "RandomWordsFulfilled")
      .withArgs(requestId, requestId, anyValue, anyValue, false, false, false);
    expect(await items.balanceOf(player.address)).to.equal(0n);
    expect(await items.isRefundable(requestId)).to.equal(true);

    // Anyone may trigger it; the RUNE goes to the player who forged.
    const tx = items.connect(other).refund(requestId);
    await expect(tx).to.emit(items, "ForgeRefunded").withArgs(requestId, player.address);
    await expect(tx).to.changeTokenBalances(
      ethers,
      rune,
      [player, items],
      [FORGE_COST, -FORGE_COST],
    );

    expect(await items.isRefundable(requestId)).to.equal(false);
    await expect(items.refund(requestId))
      .to.be.revertedWithCustomError(items, "NotRefundable")
      .withArgs(requestId);
  });

  it("does not refund a pending request or an unknown one", async function () {
    const { player, items } = await networkHelpers.loadFixture(forgedFixture);
    const requestId = await forgeAs(items, player);

    await expect(items.refund(requestId))
      .to.be.revertedWithCustomError(items, "NotRefundable")
      .withArgs(requestId);
    await expect(items.refund(12345n))
      .to.be.revertedWithCustomError(items, "NotRefundable")
      .withArgs(12345n);
  });
});

describe("RuneToken", function () {
  it("claims 100 RUNE once every 24 hours", async function () {
    const { player, rune } = await networkHelpers.loadFixture(deployFixture);

    await rune.connect(player).claim();
    expect(await rune.balanceOf(player.address)).to.equal(CLAIM_AMOUNT);

    await expect(rune.connect(player).claim()).to.be.revertedWithCustomError(
      rune,
      "ClaimTooSoon",
    );

    await networkHelpers.time.increase(24 * 60 * 60);
    await rune.connect(player).claim();
    expect(await rune.balanceOf(player.address)).to.equal(CLAIM_AMOUNT * 2n);
  });

  it("lets the owner mint any amount to any address", async function () {
    const { owner, player, rune } = await networkHelpers.loadFixture(deployFixture);
    const amount = ethers.parseEther("1234.5");

    expect(await rune.owner()).to.equal(owner.address);
    await expect(rune.connect(owner).mint(player.address, amount))
      .to.emit(rune, "Transfer")
      .withArgs(ethers.ZeroAddress, player.address, amount);
    expect(await rune.balanceOf(player.address)).to.equal(amount);
    expect(await rune.totalSupply()).to.equal(amount);
  });

  it("rejects mint from anyone but the owner", async function () {
    const { player, rune } = await networkHelpers.loadFixture(deployFixture);

    await expect(rune.connect(player).mint(player.address, 1n))
      .to.be.revertedWithCustomError(rune, "OwnableUnauthorizedAccount")
      .withArgs(player.address);
  });
});
