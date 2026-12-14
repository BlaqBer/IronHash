import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();

const BASE_URI = "ipfs://ironhash-metadata/";
const FORGE_COST = ethers.parseEther("10");
const CLAIM_AMOUNT = ethers.parseEther("100");
const PRICE = ethers.parseEther("50");
const FEE = ethers.parseEther("1.25"); // 2.5% of 50 RUNE
const SELLER_PROCEEDS = ethers.parseEther("48.75"); // 97.5% of 50 RUNE

async function deployFixture() {
  const [owner, seller, buyer, treasury] = await ethers.getSigners();

  const coordinator = await ethers.deployContract("VRFCoordinatorMock", [0n, 0n, 1n]);
  const createTx = await coordinator.createSubscription();
  const createReceipt = await createTx.wait();
  if (!createReceipt) throw new Error("createSubscription() was not mined");
  const [created] = await coordinator.queryFilter(
    coordinator.filters.SubscriptionCreated(),
    createReceipt.blockNumber,
  );
  const subscriptionId = created.args.subId;
  await coordinator.fundSubscription(subscriptionId, 1_000n);

  const rune = await ethers.deployContract("RuneToken");
  const items = await ethers.deployContract("IronHashItems", [
    await coordinator.getAddress(),
    await rune.getAddress(),
    subscriptionId,
    ethers.ZeroHash,
    BASE_URI,
  ]);
  await coordinator.addConsumer(subscriptionId, await items.getAddress());

  const marketplace = await ethers.deployContract("Marketplace", [
    await items.getAddress(),
    await rune.getAddress(),
    treasury.address,
  ]);

  return { owner, seller, buyer, treasury, coordinator, rune, items, marketplace };
}

type Fixture = Awaited<ReturnType<typeof deployFixture>>;

/// Forges one item for `player` through the VRF mock and returns its tokenId.
async function mintItem(f: Fixture, player: Fixture["seller"]): Promise<bigint> {
  // A claim gives 100 RUNE, enough for 10 forges. Skip it if already claimed.
  if ((await f.rune.lastClaimAt(player.address)) === 0n) {
    await f.rune.connect(player).claim();
  }
  await f.rune.connect(player).approve(await f.items.getAddress(), FORGE_COST);
  const forgeTx = await f.items.connect(player).forge();
  const forgeReceipt = await forgeTx.wait();
  if (!forgeReceipt) throw new Error("forge() was not mined");
  const [req] = await f.items.queryFilter(
    f.items.filters.ForgeRequested(),
    forgeReceipt.blockNumber,
  );

  const fulfillTx = await f.coordinator.fulfillRandomWordsWithOverride(
    req.args.requestId,
    await f.items.getAddress(),
    [0n],
  );
  const fulfillReceipt = await fulfillTx.wait();
  if (!fulfillReceipt) throw new Error("fulfill was not mined");
  const [minted] = await f.items.queryFilter(
    f.items.filters.ItemForged(undefined, player.address),
    fulfillReceipt.blockNumber,
  );
  return minted.args.tokenId;
}

/// Gives `who` RUNE from a claim and approves the marketplace for `amount`.
async function fundAndApproveMarketplace(f: Fixture, who: Fixture["buyer"], amount: bigint) {
  await f.rune.connect(who).claim();
  await f.rune.connect(who).approve(await f.marketplace.getAddress(), amount);
}

describe("Marketplace", function () {
  describe("list", function () {
    it("lists a token and emits Listed", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);

      await expect(f.marketplace.connect(f.seller).list(tokenId, PRICE))
        .to.emit(f.marketplace, "Listed")
        .withArgs(tokenId, f.seller.address, PRICE);

      const listing = await f.marketplace.listings(tokenId);
      expect(listing.seller).to.equal(f.seller.address);
      expect(listing.price).to.equal(PRICE);
    });

    it("fails without approve", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);

      await expect(f.marketplace.connect(f.seller).list(tokenId, PRICE))
        .to.be.revertedWithCustomError(f.marketplace, "NotApproved")
        .withArgs(tokenId);
    });

    it("fails if the caller is not the owner", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);

      await expect(f.marketplace.connect(f.buyer).list(tokenId, PRICE))
        .to.be.revertedWithCustomError(f.marketplace, "NotOwner")
        .withArgs(tokenId, f.buyer.address);
    });
  });

  describe("cancel", function () {
    it("lets the seller cancel and emits Cancelled", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);
      await f.marketplace.connect(f.seller).list(tokenId, PRICE);

      await expect(f.marketplace.connect(f.seller).cancel(tokenId))
        .to.emit(f.marketplace, "Cancelled")
        .withArgs(tokenId, f.seller.address);

      const listing = await f.marketplace.listings(tokenId);
      expect(listing.seller).to.equal(ethers.ZeroAddress);
    });

    it("rejects cancellation by anyone other than the seller", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);
      await f.marketplace.connect(f.seller).list(tokenId, PRICE);

      await expect(f.marketplace.connect(f.buyer).cancel(tokenId))
        .to.be.revertedWithCustomError(f.marketplace, "NotSeller")
        .withArgs(tokenId, f.buyer.address);
    });
  });

  describe("buy", function () {
    it("splits 97.5% to the seller and 2.5% to the treasury, and transfers the NFT", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);
      await f.marketplace.connect(f.seller).list(tokenId, PRICE);
      await fundAndApproveMarketplace(f, f.buyer, PRICE);

      await expect(f.marketplace.connect(f.buyer).buy(tokenId))
        .to.emit(f.marketplace, "Sold")
        .withArgs(tokenId, f.seller.address, f.buyer.address, PRICE, FEE);

      expect(await f.items.ownerOf(tokenId)).to.equal(f.buyer.address);
      const listing = await f.marketplace.listings(tokenId);
      expect(listing.seller).to.equal(ethers.ZeroAddress);
    });

    it("moves the RUNE in the right proportions", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);
      await f.marketplace.connect(f.seller).list(tokenId, PRICE);
      await fundAndApproveMarketplace(f, f.buyer, PRICE);

      await expect(f.marketplace.connect(f.buyer).buy(tokenId)).to.changeTokenBalances(
        ethers,
        f.rune,
        [f.buyer, f.seller, f.treasury],
        [-PRICE, SELLER_PROCEEDS, FEE],
      );
    });

    it("fails without approve", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);
      await f.marketplace.connect(f.seller).list(tokenId, PRICE);
      await f.rune.connect(f.buyer).claim(); // has RUNE, but no approve

      await expect(f.marketplace.connect(f.buyer).buy(tokenId))
        .to.be.revertedWithCustomError(f.rune, "ERC20InsufficientAllowance");
    });

    it("rejects a second purchase of the same listing", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);
      await f.marketplace.connect(f.seller).list(tokenId, PRICE);
      await fundAndApproveMarketplace(f, f.buyer, PRICE * 2n);
      await f.marketplace.connect(f.buyer).buy(tokenId);

      await expect(f.marketplace.connect(f.buyer).buy(tokenId))
        .to.be.revertedWithCustomError(f.marketplace, "ListingNotFound")
        .withArgs(tokenId);
    });

    it("rejects a purchase by the seller", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);
      await f.marketplace.connect(f.seller).list(tokenId, PRICE);

      await expect(f.marketplace.connect(f.seller).buy(tokenId))
        .to.be.revertedWithCustomError(f.marketplace, "SelfPurchase");
    });

    it("rejects a stale listing when the seller no longer owns the NFT", async function () {
      const f = await networkHelpers.loadFixture(deployFixture);
      const tokenId = await mintItem(f, f.seller);
      await f.items.connect(f.seller).approve(await f.marketplace.getAddress(), tokenId);
      await f.marketplace.connect(f.seller).list(tokenId, PRICE);

      // The seller moves the NFT out of band; the listing is now stale.
      await f.items.connect(f.seller).transferFrom(f.seller.address, f.treasury.address, tokenId);
      await fundAndApproveMarketplace(f, f.buyer, PRICE);

      await expect(f.marketplace.connect(f.buyer).buy(tokenId))
        .to.be.revertedWithCustomError(f.marketplace, "StaleListing")
        .withArgs(tokenId, f.seller.address, f.treasury.address);
    });
  });
});
