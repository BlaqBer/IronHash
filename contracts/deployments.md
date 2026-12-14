# Deployments

## Sepolia (chainId 11155111)

Deployed with `npx hardhat ignition deploy ignition/modules/IronHash.ts --network sepolia`.

| Contract       | Address                                      | Etherscan                                                                 |
| -------------- | -------------------------------------------- | ------------------------------------------------------------------------- |
| RuneToken      | `0x0A5a461bAB5001F3B27AA0BCfa040E385d13F13d` | https://sepolia.etherscan.io/address/0x0A5a461bAB5001F3B27AA0BCfa040E385d13F13d#code |
| IronHashItems  | `0x8C6eC461840727009c947A91ac0aD20A8ac24cDB` | https://sepolia.etherscan.io/address/0x8C6eC461840727009c947A91ac0aD20A8ac24cDB#code |

Constructor arguments of `IronHashItems`:

- `vrfCoordinator`: value of `VRF_COORDINATOR` in `.env`
- `runeToken`: `0x0A5a461bAB5001F3B27AA0BCfa040E385d13F13d`
- `subscriptionId`: value of `VRF_SUBSCRIPTION_ID` in `.env`
- `keyHash`: value of `VRF_KEY_HASH` in `.env`
- `baseURI`: value of `BASE_URI` in `.env`

## Pending

- Add `IronHashItems` (`0x8C6eC461840727009c947A91ac0aD20A8ac24cDB`) as a consumer of your subscription in https://vrf.chain.link.
- Fund the subscription with Sepolia LINK.
