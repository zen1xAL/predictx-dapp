// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import {Ownable} from "@openzeppelin/contracts/access/Ownable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

// Wall-clock deadlines are part of the protocol. The timestamp never supplies randomness or prices.
// forge-lint: disable-start(block-timestamp)
contract PredictXPool is Ownable, ReentrancyGuard {
    enum Phase {
        Pending,
        Active,
        Locked,
        Resolved,
        Cancelled
    }

    struct Round {
        // Each pool shares a slot with a nonzero deadline, including on first entry.
        uint128 up;
        uint64 lock;
        Phase phase;
        uint128 down;
        uint64 close;
        uint128 lockPrice;
        uint128 closePrice;
    }

    struct Position {
        uint128 amount;
        bool up;
        bool claimed;
    }
    uint256 public constant MINIMUM = 0.001 ether;
    uint256 public constant TIMEOUT = 15 minutes;
    uint256 public lastId;
    uint256 public fees;
    mapping(uint256 => Round) public rounds;
    mapping(uint256 => mapping(address => Position)) public positions;
    event Opened(uint256 indexed id, uint64 start, uint64 lock, uint64 close);
    event PositionCommitted(uint256 indexed id, address indexed user, bool up, uint128 amount);
    event Locked(uint256 indexed id, uint128 price);
    event Closed(uint256 indexed id, uint128 price, bool cancelled);
    event Claimed(uint256 indexed id, address indexed user, uint256 amount);

    constructor(address oracle) Ownable(oracle) {}

    function openRound(uint64 lock, uint64 close) external onlyOwner {
        require(block.timestamp < lock && lock < close, "Invalid times");
        uint64 start = uint64(block.timestamp);
        rounds[++lastId] = Round(0, lock, Phase.Active, 0, close, 0, 0);
        emit Opened(lastId, start, lock, close);
    }

    function commitPosition(uint256 id, bool up) external payable {
        Round storage r = rounds[id];
        require(r.phase == Phase.Active && block.timestamp < r.lock, "Round is locked");
        require(msg.value >= MINIMUM && msg.value <= type(uint128).max, "Invalid amount");
        require(positions[id][msg.sender].amount == 0, "Already entered");
        uint128 amount = uint128(msg.value);
        positions[id][msg.sender] = Position(amount, up, false);
        if (up) r.up += amount;
        else r.down += amount;
        emit PositionCommitted(id, msg.sender, up, amount);
    }

    function lockRound(uint256 id, uint128 price) external onlyOwner {
        Round storage r = rounds[id];
        require(r.phase == Phase.Active && block.timestamp >= r.lock && block.timestamp < r.close, "Wrong phase");
        require(price > 0, "Invalid price");
        r.lockPrice = price;
        r.phase = Phase.Locked;
        emit Locked(id, price);
    }

    function resolve(uint256 id, uint128 price) external onlyOwner {
        Round storage r = rounds[id];
        require(
            r.phase == Phase.Locked && block.timestamp >= r.close && block.timestamp < uint256(r.close) + TIMEOUT,
            "Wrong phase"
        );
        require(price > 0, "Invalid price");
        r.closePrice = price;
        bool refund = price == r.lockPrice || (price > r.lockPrice ? r.up : r.down) == 0;
        r.phase = refund ? Phase.Cancelled : Phase.Resolved;
        if (!refund) fees += (uint256(r.up) + r.down) * 3 / 100;
        emit Closed(id, price, refund);
    }

    function cancelExpired(uint256 id) public {
        Round storage r = rounds[id];
        require(
            (r.phase == Phase.Active || r.phase == Phase.Locked) && block.timestamp >= uint256(r.close) + TIMEOUT,
            "Not expired"
        );
        r.phase = Phase.Cancelled;
        emit Closed(id, 0, true);
    }

    function claimWinnings(uint256 id) external nonReentrant {
        Round storage r = rounds[id];
        Position storage p = positions[id][msg.sender];
        require(p.amount != 0 && !p.claimed, "No position");
        if (r.phase == Phase.Active || r.phase == Phase.Locked) cancelExpired(id);
        uint256 amount = p.amount;
        if (r.phase == Phase.Resolved) {
            require(p.up == (r.closePrice > r.lockPrice), "Lost");
            uint256 pool = uint256(r.up) + r.down;
            amount = amount * (pool - pool * 3 / 100) / (p.up ? r.up : r.down);
        } else {
            require(r.phase == Phase.Cancelled, "Not finished");
        }
        p.claimed = true;
        emit Claimed(id, msg.sender, amount);
        _pay(amount);
    }

    function withdrawFees() external onlyOwner nonReentrant {
        uint256 amount = fees;
        fees = 0;
        _pay(amount);
    }

    function _pay(uint256 amount) private {
        (bool ok,) = msg.sender.call{value: amount}("");
        require(ok, "Transfer failed");
    }
}
