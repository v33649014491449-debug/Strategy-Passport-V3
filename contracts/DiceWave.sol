// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;
interface IPassRegistry { function balanceOf(address user) external view returns (uint256); }

/// A single wave. The demo deploys an isolated instance to its browser EVM.
contract DiceWave {
    error AgentIdRequired();
    error RegistrationClosed();
    error AlreadyRegistered();
    error InvalidPolicy();
    error CannotSeal();
    IPassRegistry public immutable registry;
    bytes32 public immutable wave;
    bytes32 public immutable rules;
    uint256 public immutable starts;
    address public immutable publisher;
    bytes32 public result;
    mapping(address => uint8) public entry;
    event Registered(bytes32 indexed wave, address indexed account, uint8 policy, bytes32 rules);
    event Sealed(bytes32 indexed wave, bytes32 digest);
    constructor(IPassRegistry ids, bytes32 waveId, bytes32 rulesHash, uint256 startsAt) {
        require(address(ids) != address(0) && startsAt > block.timestamp);
        registry = ids; wave = waveId; rules = rulesHash; starts = startsAt; publisher = msg.sender;
    }
    function maxPolicy() internal pure virtual returns (uint8) { return 3; }
    function register(uint8 policy) external {
        if (block.timestamp >= starts) revert RegistrationClosed();
        if (policy < 1 || policy > maxPolicy()) revert InvalidPolicy();
        if (registry.balanceOf(msg.sender) == 0) revert AgentIdRequired();
        if (entry[msg.sender] != 0) revert AlreadyRegistered();
        entry[msg.sender] = policy;
        emit Registered(wave, msg.sender, policy, rules);
    }
    function seal(bytes32 digest) external {
        if (msg.sender != publisher || result != bytes32(0) || digest == bytes32(0) || block.timestamp < starts + 150) revert CannotSeal();
        result = digest;
        emit Sealed(wave, digest);
    }
}

contract SmallDiceWave is DiceWave {
    constructor(IPassRegistry ids, bytes32 waveId, bytes32 rulesHash, uint256 startsAt)
        DiceWave(ids, waveId, rulesHash, startsAt) {}
    function maxPolicy() internal pure override returns (uint8) { return 9; }
}

contract ComboDiceWave is DiceWave {
    constructor(IPassRegistry ids, bytes32 waveId, bytes32 rulesHash, uint256 startsAt)
        DiceWave(ids, waveId, rulesHash, startsAt) {}
    function maxPolicy() internal pure override returns (uint8) { return 5; }
}

