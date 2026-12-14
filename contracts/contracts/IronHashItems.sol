// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.39;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {ERC721URIStorage} from "@openzeppelin/contracts/token/ERC721/extensions/ERC721URIStorage.sol";
import {VRFConsumerBaseV2Plus} from "@chainlink/contracts/src/v0.8/vrf/VRFConsumerBaseV2Plus.sol";
import {VRFV2PlusClient} from "@chainlink/contracts/src/v0.8/vrf/libraries/VRFV2PlusClient.sol";
import {RuneToken} from "./RuneToken.sol";

/// @title IronHashItems
/// @notice Items forged with RUNE. Forging burns FORGE_COST RUNE and requests a
///         random word from Chainlink VRF v2.5; the callback picks a rarity and
///         mints the item.
contract IronHashItems is ERC721URIStorage, VRFConsumerBaseV2Plus {
    enum Rarity {
        Common,
        Rare,
        Epic,
        Legendary
    }

    uint256 public constant FORGE_COST = 10 * 10 ** 18;
    uint32 public constant CALLBACK_GAS_LIMIT = 500_000;
    uint16 public constant REQUEST_CONFIRMATIONS = 3;
    uint32 public constant NUM_WORDS = 1;

    RuneToken public immutable rune;
    uint256 public immutable subscriptionId;
    bytes32 public immutable keyHash;
    string public baseURI;

    uint256 private _nextTokenId;
    mapping(uint256 requestId => address player) private _requestPlayer;

    error UnknownRequest(uint256 requestId);

    event ForgeRequested(uint256 indexed requestId, address indexed player);
    event ItemForged(uint256 indexed tokenId, address indexed player, Rarity rarity);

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

    /// @notice Burns FORGE_COST RUNE from the caller and requests randomness.
    ///         The caller must have approved this contract for at least FORGE_COST.
    /// @return requestId The VRF request id; the item is minted when it is fulfilled.
    function forge() external returns (uint256 requestId) {
        rune.burnFrom(msg.sender, FORGE_COST);

        requestId = s_vrfCoordinator.requestRandomWords(
            VRFV2PlusClient.RandomWordsRequest({
                keyHash: keyHash,
                subId: subscriptionId,
                requestConfirmations: REQUEST_CONFIRMATIONS,
                callbackGasLimit: CALLBACK_GAS_LIMIT,
                numWords: NUM_WORDS,
                extraArgs: VRFV2PlusClient._argsToBytes(
                    VRFV2PlusClient.ExtraArgsV1({nativePayment: false})
                )
            })
        );

        _requestPlayer[requestId] = msg.sender;
        emit ForgeRequested(requestId, msg.sender);
    }

    /// @dev VRF callback. Keeps logic minimal: map the random word to a rarity,
    ///      mint to the player who requested it, and set the token URI.
    function fulfillRandomWords(uint256 requestId, uint256[] calldata randomWords) internal override {
        address player = _requestPlayer[requestId];
        if (player == address(0)) {
            revert UnknownRequest(requestId);
        }
        delete _requestPlayer[requestId];

        Rarity rarity = _rarityFrom(randomWords[0]);
        uint256 tokenId = _nextTokenId++;

        _safeMint(player, tokenId);
        _setTokenURI(tokenId, string.concat(baseURI, _rarityName(rarity), ".json"));

        emit ItemForged(tokenId, player, rarity);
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
