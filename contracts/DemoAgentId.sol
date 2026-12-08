// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// Browser fixture. The official registry is external to StrategyPassport.
contract DemoAgentId {
    address private immutable holder;
    constructor(address account) { holder = account; }
    function balanceOf(address account) external view returns (uint256) {
        return account == holder ? 1 : 0;
    }
}

