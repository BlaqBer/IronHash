# Deployments

## Sepolia (chainId 11155111)

### Current (v5, deployment id `ironhash-v5`)

Deployed with
`npx hardhat ignition deploy ignition/modules/IronHashV5.ts --network sepolia --deployment-id ironhash-v5 --verify`.
RuneToken v4 is reused (balances kept). IronHashItems adds `setBaseURI` (owner only), because
v4's base URI pointed at the image folder, which has no metadata JSON.

| Contract       | Address                                      | Block    | Etherscan                                                                 |
| -------------- | -------------------------------------------- | -------- | ------------------------------------------------------------------------- |
| RuneToken      | `0xbf171063eF03dE6Ef2Fa331eD8840f991362869B` | 12339452 | https://sepolia.etherscan.io/address/0xbf171063eF03dE6Ef2Fa331eD8840f991362869B#code |
| IronHashItems  | `0x93283048Af79a704ce0f3e514ab7B6125Ce3A300` | 12339633 | https://sepolia.etherscan.io/address/0x93283048Af79a704ce0f3e514ab7B6125Ce3A300#code |
| Marketplace    | `0x0900EDd91D03097299eF58129a72eB0C7100E78c` | 12339638 | https://sepolia.etherscan.io/address/0x0900EDd91D03097299eF58129a72eB0C7100E78c#code |

All three are verified on Etherscan, Blockscout and Sourcify.

Constructor arguments of `IronHashItems`:

- `vrfCoordinator`: `0x9DdfaCa8183c41ad55329BdeeD9F6A8d53168B1B` (`VRF_COORDINATOR` in `.env`, VRF v2.5 Sepolia)
- `runeToken`: `0xbf171063eF03dE6Ef2Fa331eD8840f991362869B` (RuneToken v4)
- `subscriptionId`: `VRF_SUBSCRIPTION_ID` in `.env` (subscription `403156…8021`, the same one as v1 and v2)
- `keyHash`: `0x787d74caea10b2b357790d5b5247c2f63d1d91572a9846f780606e4d953677ae` (`VRF_KEY_HASH`, 500 gwei lane)
- `baseURI`: deployed with `ipfs://bafybeicjwt23iiczfr3n2dgjsocwu46hxxwatm2r543sd2fhwgpxgdfgc4/`
  (`BASE_URI`, the image folder: `comun.png`, `raro.png`, `epico.png`, `legendario.png`),
  then set with `scripts/set-base-uri.ts` to the metadata folder (`metadata/` at the repo
  root): `ipfs://bafybeiajrxwoyurbdnukhb4r2domigcujdtuh2jbubtcwdbn5xezxmi5jm/`
  (tx `0x578ce7b4…3705`).

Constructor arguments of `Marketplace`:

- `items`: `0x93283048Af79a704ce0f3e514ab7B6125Ce3A300` (IronHashItems v5)
- `rune`: `0xbf171063eF03dE6Ef2Fa331eD8840f991362869B` (RuneToken v4)
- `treasury`: `0x8F426ECF470f072636b4707AF194d1f1CBD791Ab` (deployer account; immutable, receives 2.5% of each sale)

What changed from v2 (v3 had the IronHashItems changes; v4 adds the new RuneToken):

- `RuneToken` is `Ownable`: the owner (deployer) can `mint(to, amount)` any amount to any
  address. The frontend's House shows a "Generador de RUNE" panel only to that account.
- `callbackGasLimit` is a variable (620,000 at deploy) that the owner (deployer) can
  change with `setCallbackGasLimit`, without a redeploy.
- `forge()` holds the 10 RUNE in escrow instead of burning them. The callback burns
  them when it mints the item. If the callback reverts, `refund(requestId)` returns
  them to the player (`isRefundable(requestId)` tells whether it can). The frontend's
  Forge shows a "Recuperar 10 RUNE" button for those forges.

#### VRF cost

VRF is paid in LINK. The callback's worst case is ~491k gas (first item of the
contract and of the player, non-Common rarity: 4 new storage slots, plus the RUNE
burn), measured in `test/IronHashItems.ts` under the `amsterdam` hardfork, whose
state-creation pricing (EIP-8037) matches Sepolia's. A new storage slot costs ~108k
gas there instead of ~20k. 620k keeps 25% headroom.

The limit was lowered to **560,000** after deploy (v5 tx `0x80408adf…eccab`, with
`scripts/set-callback-gas-limit.ts`): 14% headroom over that worst case, which only the
contract's first forge can hit (later forges peak at ~385k). A callback that ran out of
gas would be refundable.

Before fulfilling, the Chainlink node simulates the whole fulfillment at the lane's max gas
price (500 gwei) and skips the request while the subscription cannot pay it. The billed
gas is the VRF proof verification (~112k, derived from v4's fulfillment payment) + the gas
the callback really uses + 26k (`gasAfterPaymentCalculation`), plus a 20% LINK premium:

| Callback gas used                         | Billed gas | Max cost (1 LINK = 0.00494 ETH) |
| ----------------------------------------- | ---------- | ------------------------------- |
| ~383k (a later forge, or a Common first)  | ~521k      | ~63 LINK                        |
| ~491k (contract's first forge, not Common)| ~629k      | ~76 LINK                        |
| 560k (the whole limit)                    | ~698k      | ~85 LINK                        |

Keep **~95 LINK** so any forge can be fulfilled; the figure moves with the LINK/ETH price.
With 75 LINK, v5's first forge (block 12339782) stayed pending: requests wait, they are
not lost, and get fulfilled once the balance covers them. The real charge is tiny: the
billed gas at the actual gas price, ~0.00015 LINK per forge.

#### Housekeeping

- v5 is the only consumer of subscription `403156…8021`. v1, v2 and v4 were removed with
  `scripts/remove-old-consumers.ts` once v1's two old requests (blocks 12337836 and
  12338170) were finally fulfilled (both callbacks failed) after the subscription was
  funded to 100 LINK. Until then `removeConsumer` reverted with `PendingRequestExists()`.
- v5's first forge (block 12339782) waited ~30 minutes for that funding and was minted as
  item #0, Rare, at block 12339940.

### v4 (retired)

RuneToken v4 is still current. Its IronHashItems had no `setBaseURI` and pointed at the
image folder, so item #0 (Common, minted fine by VRF in ~1 minute) has no metadata.

| Contract       | Address                                      |
| -------------- | -------------------------------------------- |
| IronHashItems  | `0xf87d4AF46537f52e95895AF5BD677149E9b5f4Ba` |
| Marketplace    | `0xC55b840a45d56413e4D801Be0A0db8f211b1914D` (deployment id `ironhash-v4`) |

### v3 (retired, never used)

Same IronHashItems as v4 but bound to the v1 RuneToken, which cannot mint for the
owner. Replaced by v4 before it was added as a VRF consumer.

| Contract       | Address                                      |
| -------------- | -------------------------------------------- |
| IronHashItems  | `0xdA5FB2bcab0b69a78048e017f1071f949BA7D108` |
| Marketplace    | `0x0dE7550046206042db466B19AD108B8802c73727` (deployment id `ironhash-v3`) |

### v2 (retired)

Its 140,000 callback gas limit was measured under an older hardfork (~107k). On
Sepolia the callback needs ~464k, so fulfillments reverted (`success = false`): the
first forge (tx `0xdcf79404…93e3`) burned 10 RUNE and minted nothing. v2 burned the
RUNE in `forge()`, so it has no refund.

| Contract       | Address                                      |
| -------------- | -------------------------------------------- |
| IronHashItems  | `0xDD7b328212Eba261E05A36771C8699ec0f533E4A` |
| Marketplace    | `0xe093BD9a41A97BD9655Eb3466F26369bd1799E7f` (deployment id `ironhash-v2`) |

### v1 (retired)

v1's RuneToken (`0x0A5a461bAB5001F3B27AA0BCfa040E385d13F13d`) was also used by v2 and v3.

v1 reserved 500,000 callback gas (~75 LINK per pending request), more than the
subscription held, so its requests were never fulfilled.

| Contract       | Address                                      |
| -------------- | -------------------------------------------- |
| IronHashItems  | `0x8C6eC461840727009c947A91ac0aD20A8ac24cDB` |
| Marketplace    | `0x46dfBdE20C9a6Da665967cb7552566E72D403275` (deployment id `ironhash-marketplace`) |
