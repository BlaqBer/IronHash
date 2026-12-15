// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.39;

import {VRFCoordinatorV2_5Mock} from "@chainlink/contracts/src/v0.8/vrf/mocks/VRFCoordinatorV2_5Mock.sol";

// Test-only wrapper. Hardhat only emits artifacts for contracts in this project,
// so the Chainlink mock is re-declared here to make it deployable from tests.
contract VRFCoordinatorMock is VRFCoordinatorV2_5Mock {
    constructor(uint96 baseFee, uint96 gasPrice, int256 weiPerUnitLink)
        VRFCoordinatorV2_5Mock(baseFee, gasPrice, weiPerUnitLink)
    {}

    /// @dev Mirrors VRFCoordinatorV2_5.s_requestCommitments, which the Chainlink mock lacks:
    ///      non-zero while a request is pending, zero once it is fulfilled (even when the
    ///      consumer's callback reverted) or if it never existed.
    function s_requestCommitments(uint256 requestId) external view returns (bytes32) {
        return s_requests[requestId].subId == 0 ? bytes32(0) : bytes32(uint256(1));
    }
}
