// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.39;

import {VRFCoordinatorV2_5Mock} from "@chainlink/contracts/src/v0.8/vrf/mocks/VRFCoordinatorV2_5Mock.sol";

// Test-only wrapper. Hardhat only emits artifacts for contracts in this project,
// so the Chainlink mock is re-declared here to make it deployable from tests.
contract VRFCoordinatorMock is VRFCoordinatorV2_5Mock {
    constructor(uint96 baseFee, uint96 gasPrice, int256 weiPerUnitLink)
        VRFCoordinatorV2_5Mock(baseFee, gasPrice, weiPerUnitLink)
    {}
}
