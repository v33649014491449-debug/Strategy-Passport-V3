// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IAgentId {
    function balanceOf(address account) external view returns (uint256);
}

/// One immutable season with three independent observation windows.
/// Prices are positive integer USDT cents; all results are integer basis points.
contract StrategyPassport {
    error AgentIdRequired();
    error AlreadyEntered();
    error SeasonClosed();
    error NotOpen();
    error TooEarly();
    error RevealExpired();
    error AlreadyRevealed();
    error BadCommitment();
    error BadSample();
    error InvalidStrategy();
    error Unauthorized();

    uint256 public constant SEASON = 1;
    uint256 public constant FEE = 10;
    uint64 public constant MAX_PRICE_CENTS = 1_000_000_000;
    bytes32 public constant RULE = keccak256("SP/BTCUSDT/1h-observe/15m-validate/v1");
    address public immutable publisher;
    IAgentId public immutable registry;
    uint256 public immutable cutoff;
    uint256 public immutable expires;
    bytes32 public commitment;
    bool public revealed;
    mapping(address => uint8) public choice;
    int256[3] public totals;
    event Entered(address indexed account, uint8 strategy);
    event Revealed(bytes32 commitment, int256[3] scores);

    constructor(IAgentId id, uint256 deadline, uint256 expiry) {
        require(address(id) != address(0) && deadline > block.timestamp && expiry > deadline);
        registry = id;
        cutoff = deadline;
        expires = expiry;
        publisher = msg.sender;
    }

    function open(bytes32 digest) external {
        if (msg.sender != publisher) revert Unauthorized();
        if (commitment != 0 || digest == 0 || block.timestamp >= cutoff) revert NotOpen();
        commitment = digest;
    }

    function enterSeason(uint256 season, uint8 strategy) external {
        if (season != SEASON || commitment == 0) revert NotOpen();
        if (block.timestamp >= cutoff) revert SeasonClosed();
        if (strategy < 1 || strategy > 3) revert InvalidStrategy();
        if (registry.balanceOf(msg.sender) == 0) revert AgentIdRequired();
        if (choice[msg.sender] != 0) revert AlreadyEntered();
        choice[msg.sender] = strategy;
        emit Entered(msg.sender, strategy);
    }

    // Each row is [observation open, observation close / entry, validation close].
    function reveal(uint64[3][3] calldata windows, bytes32 salt) external {
        if (commitment == 0) revert NotOpen();
        if (revealed) revert AlreadyRevealed();
        if (block.timestamp < cutoff) revert TooEarly();
        if (block.timestamp > expires) revert RevealExpired();
        bytes32 digest = keccak256(abi.encode(
            block.chainid, address(this), SEASON, RULE, FEE, cutoff, expires, windows, salt
        ));
        if (digest != commitment) revert BadCommitment();
        for (uint256 i; i < 3; ++i) {
            uint64[3] calldata prices = windows[i];
            if (prices[0] == 0 || prices[1] == 0 || prices[2] == 0) revert BadSample();
            if (prices[0] > MAX_PRICE_CENTS || prices[1] > MAX_PRICE_CENTS || prices[2] > MAX_PRICE_CENTS) revert BadSample();
            if (prices[0] == prices[1]) continue;
            int256 change = (int256(uint256(prices[2])) - int256(uint256(prices[1]))) * 10000
                / int256(uint256(prices[1]));
            int256 trend = prices[1] > prices[0] ? change : -change;
            totals[0] += trend - int256(FEE);
            totals[1] += -trend - int256(FEE);
        }
        revealed = true;
        emit Revealed(digest, totals);
    }
}

