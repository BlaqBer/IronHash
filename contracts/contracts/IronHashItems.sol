// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.39;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {VRFConsumerBaseV2Plus} from "@chainlink/contracts/src/v0.8/vrf/VRFConsumerBaseV2Plus.sol";
import {VRFV2PlusClient} from "@chainlink/contracts/src/v0.8/vrf/libraries/VRFV2PlusClient.sol";
import {RuneToken} from "./RuneToken.sol";

/// @dev The one VRF v2.5 coordinator getter refund() needs: the commitment of a request is
///      non-zero while it is pending and deleted once the coordinator fulfills it, whether
///      the consumer's callback succeeded or reverted.
interface IVRFRequestCommitments {
    function s_requestCommitments(uint256 requestId) external view returns (bytes32);
}

/// @title IronHashItems
/// @notice Items forged with RUNE. Forging takes FORGE_COST RUNE in escrow and requests a
///         random word from Chainlink VRF v2.5 (paid in LINK); the callback picks a
///         rarity, mints the item and burns the escrowed RUNE. If the callback reverts,
///         refund() returns the RUNE. The token URI is <baseURI><rarity>.json, built on
///         read from the stored rarity, so the callback never writes a string.
contract IronHashItems is ERC721, VRFConsumerBaseV2Plus {
    using SafeERC20 for RuneToken;

    enum Rarity {
        Common,
        Rare,
        Epic,
        Legendary
    }

    uint256 public constant FORGE_COST = 10 * 10 ** 18;
    uint16 public constant REQUEST_CONFIRMATIONS = 3;
    uint32 public constant NUM_WORDS = 1;

    RuneToken public immutable rune;
    uint256 public immutable subscriptionId;
    bytes32 public immutable keyHash;
    string public baseURI;

    /// @notice Gas the coordinator gives fulfillRandomWords. If the callback needs more,
    ///         it reverts, the request is consumed and no item is minted.
    /// @dev    The worst case (first item of the contract and of the player, non-Common
    ///         rarity) creates 4 storage slots and burns the escrowed RUNE: ~491k gas under
    ///         Amsterdam's state-creation pricing (EIP-8037), which Sepolia uses (~107k
    ///         before it). 620k keeps 25% headroom (see test/IronHashItems.ts). Chainlink reserves this limit x the
    ///         lane's max gas price (500 gwei) per pending request; the real charge is the
    ///         gas used at the actual gas price. The owner can change it without a redeploy.
    uint32 public callbackGasLimit = 620_000;

    uint256 private _nextTokenId;
    mapping(uint256 requestId => address player) private _requestPlayer;
    mapping(uint256 tokenId => Rarity) public rarityOf;

    error UnknownRequest(uint256 requestId);
    error NotRefundable(uint256 requestId);

    event ForgeRequested(uint256 indexed requestId, address indexed player);
    event ItemForged(uint256 indexed tokenId, address indexed player, Rarity rarity);
    event CallbackGasLimitUpdated(uint32 callbackGasLimit);
    event ForgeRefunded(uint256 indexed requestId, address indexed player);
    event BaseURIUpdated(string baseURI);

    constructor(
        address vrfCoordinator,
        RuneToken runeToken,
        uint256 _subscriptionId,
        bytes32 _keyHash,
        string memory _baseURI
    ) ERC721("IronHash Item", "IRON") VRFConsumerBaseV2Plus(vrfCoordinator) {
        rune = runeToken;
        subscriptionId = _subscriptionId;
        keyHash = _keyHash;
        baseURI = _baseURI;
    }

    /// @notice Takes FORGE_COST RUNE from the caller in escrow and requests randomness.
    ///         The caller must have approved this contract for at least FORGE_COST.
    /// @return requestId The VRF request id; the item is minted when it is fulfilled.
    function forge() external returns (uint256 requestId) {
        rune.safeTransferFrom(msg.sender, address(this), FORGE_COST);

        requestId = s_vrfCoordinator.requestRandomWords(
            VRFV2PlusClient.RandomWordsRequest({
                keyHash: keyHash,
                subId: subscriptionId,
                requestConfirmations: REQUEST_CONFIRMATIONS,
                callbackGasLimit: callbackGasLimit,
                numWords: NUM_WORDS,
                extraArgs: VRFV2PlusClient._argsToBytes(
                    VRFV2PlusClient.ExtraArgsV1({nativePayment: false})
                )
            })
        );

        _requestPlayer[requestId] = msg.sender;
        emit ForgeRequested(requestId, msg.sender);
    }

    /// @notice Sets the callback gas limit for future forges; pending requests keep theirs.
    function setCallbackGasLimit(uint32 limit) external onlyOwner {
        callbackGasLimit = limit;
        emit CallbackGasLimitUpdated(limit);
    }

    /// @notice Points every token, existing and future, to <newBaseURI><rarity>.json. Owner
    ///         only. Must end with "/", e.g. ipfs://<CID>/.
    function setBaseURI(string calldata newBaseURI) external onlyOwner {
        baseURI = newBaseURI;
        emit BaseURIUpdated(newBaseURI);
    }

    /// @notice True when the VRF callback of `requestId` reverted: the coordinator has
    ///         fulfilled the request (its commitment is gone) but no item was minted (the
    ///         player is still recorded). Pending and successful requests return false.
    function isRefundable(uint256 requestId) public view returns (bool) {
        return
            _requestPlayer[requestId] != address(0) &&
            IVRFRequestCommitments(address(s_vrfCoordinator)).s_requestCommitments(requestId) ==
            bytes32(0);
    }

    /// @notice Returns the FORGE_COST RUNE of a forge whose VRF callback reverted. Anyone can
    ///         call it; the RUNE always goes to the player who forged.
    function refund(uint256 requestId) external {
        if (!isRefundable(requestId)) {
            revert NotRefundable(requestId);
        }
        address player = _requestPlayer[requestId];
        delete _requestPlayer[requestId];

        rune.safeTransfer(player, FORGE_COST);
        emit ForgeRefunded(requestId, player);
    }

    /// @dev VRF callback. Keeps logic minimal: map the random word to a rarity, mint to the
    ///      player who requested it and burn the escrowed RUNE. If anything here reverts,
    ///      every write is undone and the request becomes refundable.
    function fulfillRandomWords(uint256 requestId, uint256[] calldata randomWords) internal override {
        address player = _requestPlayer[requestId];
        if (player == address(0)) {
            revert UnknownRequest(requestId);
        }
        delete _requestPlayer[requestId];

        Rarity rarity = _rarityFrom(randomWords[0]);
        uint256 tokenId = _nextTokenId++;

        rarityOf[tokenId] = rarity;
        rune.burn(FORGE_COST);
        _safeMint(player, tokenId);

        emit ItemForged(tokenId, player, rarity);
    }

    /// @notice <baseURI><common|rare|epic|legendary>.json. Reverts for tokens that do not exist.
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        return string.concat(baseURI, _rarityName(rarityOf[tokenId]), ".json");
    }

    /// @dev Common 0-59, Rare 60-84, Epic 85-96, Legendary 97-99.
    function _rarityFrom(uint256 random) internal pure returns (Rarity) {
        uint256 roll = random % 100;
        if (roll < 60) return Rarity.Common;
        if (roll < 85) return Rarity.Rare;
        if (roll < 97) return Rarity.Epic;
        return Rarity.Legendary;
    }

    function _rarityName(Rarity rarity) internal pure returns (string memory) {
        if (rarity == Rarity.Common) return "common";
        if (rarity == Rarity.Rare) return "rare";
        if (rarity == Rarity.Epic) return "epic";
        return "legendary";
    }
}
