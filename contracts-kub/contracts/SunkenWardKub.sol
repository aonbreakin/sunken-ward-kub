// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract SunkenWardKub is ERC20 {
    address public immutable usdtToken;
    uint256 public nonce;

    struct PlayerStats {
        uint256 highScore;
        uint256 maxFloor;
        uint256 chestsOpened;
        bool vipRelic;
    }

    mapping(address => PlayerStats) public stats;

    event RunRecorded(address indexed player, uint256 floor, uint256 score, uint256 rewardMinted);
    event ChestOpened(address indexed player, uint256 rarityTier, string relicName);
    event VipUnlocked(address indexed player, uint256 usdtPaid);

    constructor(address _usdtToken) ERC20("Sunken Ward Token", "SWARD") {
        usdtToken = _usdtToken;
        _mint(msg.sender, 1_000_000 * 10 ** decimals());
    }

    function recordDungeonRun(uint256 floor, uint256 score) external {
        PlayerStats storage p = stats[msg.sender];
        if (score > p.highScore) p.highScore = score;
        if (floor > p.maxFloor) p.maxFloor = floor;

        uint256 multiplier = p.vipRelic ? 2 : 1;
        uint256 reward = (score > 0 ? score : 50) * multiplier * 10 ** decimals();
        _mint(msg.sender, reward);

        emit RunRecorded(msg.sender, floor, score, reward);
    }

    function openDungeonChest() external returns (uint256 tier, string memory item) {
        nonce++;
        uint256 rand = uint256(keccak256(abi.encodePacked(block.timestamp, block.prevrandao, msg.sender, nonce))) % 100;
        stats[msg.sender].chestsOpened += 1;

        if (rand < 15) {
            tier = 3;
            item = "Dragon Slayer Rifle (Legendary)";
        } else if (rand < 50) {
            tier = 2;
            item = "Abyssal Greatsword (Rare)";
        } else {
            tier = 1;
            item = "Arcane Prism Staff (Uncommon)";
        }

        emit ChestOpened(msg.sender, tier, item);
    }

    function unlockVipWithUSDT(uint256 amount) external {
        require(amount > 0, "Amount must be > 0");
        require(IERC20(usdtToken).transferFrom(msg.sender, address(this), amount), "USDT transfer failed");
        stats[msg.sender].vipRelic = true;
        emit VipUnlocked(msg.sender, amount);
    }
}