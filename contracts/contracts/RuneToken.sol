// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.39;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Burnable} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";

/// @title RuneToken
/// @notice Fungible currency of IronHash. Any address can claim CLAIM_AMOUNT
///         once every CLAIM_INTERVAL. Holders can burn their own tokens, or
///         tokens they have approved. The owner (the deployer) can mint any amount
///         to any address with mint().
contract RuneToken is ERC20, ERC20Burnable, Ownable {
    uint256 public constant CLAIM_AMOUNT = 100 * 10 ** 18;
    uint256 public constant CLAIM_INTERVAL = 1 days;

    /// @notice Timestamp of the last successful claim per address (0 = never claimed).
    mapping(address account => uint256 timestamp) public lastClaimAt;

    error ClaimTooSoon(uint256 nextClaimAt);

    event Claimed(address indexed account, uint256 amount);

    constructor() ERC20("RUNE", "RUNE") Ownable(msg.sender) {}

    /// @notice Mints `amount` RUNE (18 decimals) to `to`. Owner only.
    function mint(address to, uint256 amount) external onlyOwner {
        _mint(to, amount);
    }

    /// @notice Mints CLAIM_AMOUNT to the caller. Reverts if called again before
    ///         CLAIM_INTERVAL has passed since the caller's previous claim.
    function claim() external {
        uint256 last = lastClaimAt[msg.sender];
        if (last != 0) {
            uint256 nextClaimAt = last + CLAIM_INTERVAL;
            if (block.timestamp < nextClaimAt) {
                revert ClaimTooSoon(nextClaimAt);
            }
        }

        lastClaimAt[msg.sender] = block.timestamp;
        _mint(msg.sender, CLAIM_AMOUNT);
        emit Claimed(msg.sender, CLAIM_AMOUNT);
    }
}
