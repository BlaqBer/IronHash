import { expect } from "chai";
import type { ContractTransactionResponse } from "ethers";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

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
  it("forges an item: burns RUNE, then mints on fulfillment", async function () {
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
});
