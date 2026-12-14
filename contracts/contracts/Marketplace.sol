// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.39;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {IERC721} from "@openzeppelin/contracts/token/ERC721/IERC721.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title Marketplace
/// @notice Fixed-price listings of IronHashItems, paid in RUNE. On each sale
///         97.5% goes to the seller and 2.5% to the treasury.
contract Marketplace is ReentrancyGuard {
    using SafeERC20 for IERC20;

    struct Listing {
        address seller;
        uint256 price;
    }

    /// Fee in basis points (250 = 2.5%).
    uint256 public constant FEE_BPS = 250;
    uint256 public constant BPS_DENOMINATOR = 10_000;

    IERC721 public immutable items;
    IERC20 public immutable rune;
    address public immutable treasury;

    mapping(uint256 tokenId => Listing listing) public listings;

    error ZeroAddress();
    error ZeroPrice();
    error NotOwner(uint256 tokenId, address caller);
    error NotApproved(uint256 tokenId);
    error AlreadyListed(uint256 tokenId);
    error ListingNotFound(uint256 tokenId);
    error NotSeller(uint256 tokenId, address caller);
    error SelfPurchase();
    error StaleListing(uint256 tokenId, address seller, address currentOwner);

    event Listed(uint256 indexed tokenId, address indexed seller, uint256 price);
    event Cancelled(uint256 indexed tokenId, address indexed seller);
    event Sold(
        uint256 indexed tokenId,
        address indexed seller,
        address indexed buyer,
        uint256 price,
        uint256 fee
    );

    constructor(address items_, address rune_, address treasury_) {
        if (items_ == address(0) || rune_ == address(0) || treasury_ == address(0)) {
            revert ZeroAddress();
        }
        items = IERC721(items_);
        rune = IERC20(rune_);
        treasury = treasury_;
    }

    /// @notice Lists `tokenId` for `price` RUNE. The marketplace must be approved
    ///         for the token (approve or setApprovalForAll) before listing.
    function list(uint256 tokenId, uint256 price) external {
        if (price == 0) revert ZeroPrice();
        if (items.ownerOf(tokenId) != msg.sender) revert NotOwner(tokenId, msg.sender);
        if (
            items.getApproved(tokenId) != address(this) &&
            !items.isApprovedForAll(msg.sender, address(this))
        ) revert NotApproved(tokenId);
        if (listings[tokenId].seller != address(0)) revert AlreadyListed(tokenId);

        listings[tokenId] = Listing({seller: msg.sender, price: price});
        emit Listed(tokenId, msg.sender, price);
    }

    /// @notice Removes a listing. Only the seller can cancel.
    function cancel(uint256 tokenId) external {
        Listing memory listing = listings[tokenId];
        if (listing.seller == address(0)) revert ListingNotFound(tokenId);
        if (listing.seller != msg.sender) revert NotSeller(tokenId, msg.sender);

        delete listings[tokenId];
        emit Cancelled(tokenId, msg.sender);
    }

    /// @notice Buys a listed token. The buyer must approve the marketplace for
    ///         at least `price` RUNE.
    function buy(uint256 tokenId) external nonReentrant {
        Listing memory listing = listings[tokenId];
        if (listing.seller == address(0)) revert ListingNotFound(tokenId);
        if (listing.seller == msg.sender) revert SelfPurchase();

        address currentOwner = items.ownerOf(tokenId);
        if (currentOwner != listing.seller) {
            revert StaleListing(tokenId, listing.seller, currentOwner);
        }

        // Effects before interactions.
        delete listings[tokenId];

        uint256 fee = (listing.price * FEE_BPS) / BPS_DENOMINATOR;
        uint256 sellerProceeds = listing.price - fee;

        // Interactions.
        rune.safeTransferFrom(msg.sender, listing.seller, sellerProceeds);
        if (fee > 0) {
            rune.safeTransferFrom(msg.sender, treasury, fee);
        }
        items.safeTransferFrom(listing.seller, msg.sender, tokenId);

        emit Sold(tokenId, listing.seller, msg.sender, listing.price, fee);
    }
}
