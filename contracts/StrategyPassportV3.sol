// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @title Minimal ERC-721 read interface for official SPACE ID Agent ID on BNB Smart Chain
/// @notice Official BSC Mainnet (Chain ID 56) Registry: 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F
interface IAgentIdRegistry {
    function balanceOf(address owner) external view returns (uint256);
}

/// @title StrategyPassportV3
/// @notice Non-custodial, zero-value BNB Chain Agent ID entry gate & verifiable audit registry
///         for Strategy Passport V3 (40 USDT micro-cap real-ledger quantitative replay arena).
/// @dev Single-file contract with zero external imports for one-click BscScan source verification.
///      Strictly non-payable: holds zero funds, requests zero token approvals, and enforces
///      official SPACE ID Agent ID ownership (`balanceOf(msg.sender) > 0`) on every write action.
contract StrategyPassportV3 {
    // -------------------------------------------------------------------------
    // Custom Errors
    // -------------------------------------------------------------------------
    error ZeroAddress();
    error AgentIdRequired();
    error InvalidLane();
    error CapitalOutOfBounds();
    error InvalidDigest();
    error AlreadyRegisteredInRound();
    error AlreadyAudited();
    error Unauthorized();
    error RoundAlreadySealed();

    // -------------------------------------------------------------------------
    // Constants & Immutables
    // -------------------------------------------------------------------------
    string public constant APP_NAME = "Strategy Passport V3";
    string public constant RULES_VERSION = "SP-V3.2/BNB-AGENT-ID/40U-CAP";
    uint8 public constant MAX_LANE_ID = 5; // 0..5: 6 real-ledger strategy lanes
    uint16 public constant MIN_CAPITAL_USDT = 1;
    uint16 public constant MAX_CAPITAL_USDT = 40; // Hard 40 USDT micro-cap discipline

    IAgentIdRegistry public immutable agentIdRegistry;
    address public immutable publisher;
    uint256 public immutable deployedAt;

    // -------------------------------------------------------------------------
    // Storage
    // -------------------------------------------------------------------------
    struct RoundEntry {
        uint8 laneId;
        uint16 capitalUsdt;
        uint64 registeredAt;
        bytes32 ledgerDigest;
    }

    struct PassportSummary {
        uint32 registrationCount;
        uint32 auditCount;
        uint64 firstSeenAt;
        uint64 lastActionAt;
        uint8 lastLaneId;
        uint16 lastCapitalUsdt;
    }

    struct AuditReceipt {
        address auditor;
        uint8 laneId;
        uint8 periodId;
        uint64 attestedAt;
        bytes32 proofHash;
    }

    uint256 public uniqueParticipants;
    uint256 public totalRegistrations;
    uint256 public totalAudits;

    mapping(address => bool) public hasParticipated;
    mapping(address => PassportSummary) public passports;
    mapping(uint256 => mapping(address => RoundEntry)) public roundEntries;
    mapping(uint256 => uint256) public roundParticipantCount;
    mapping(uint256 => bytes32) public sealedRoundDigests;
    mapping(bytes32 => AuditReceipt) public auditReceipts;

    // -------------------------------------------------------------------------
    // Events
    // -------------------------------------------------------------------------
    event StrategyRegistered(
        uint256 indexed roundId,
        address indexed participant,
        uint8 indexed laneId,
        uint16 capitalUsdt,
        bytes32 ledgerDigest,
        uint64 timestamp
    );

    event AuditReceiptRecorded(
        bytes32 indexed receiptKey,
        address indexed auditor,
        uint8 indexed laneId,
        uint8 periodId,
        bytes32 proofHash,
        uint64 timestamp
    );

    event RoundDigestSealed(
        uint256 indexed roundId,
        bytes32 indexed rootDigest,
        address indexed publisher,
        uint64 timestamp
    );

    // -------------------------------------------------------------------------
    // Modifiers
    // -------------------------------------------------------------------------
    modifier onlyAgentIdHolder() {
        if (agentIdRegistry.balanceOf(msg.sender) == 0) revert AgentIdRequired();
        _;
    }

    // -------------------------------------------------------------------------
    // Constructor
    // -------------------------------------------------------------------------
    /// @param registryAddress Official SPACE ID Agent ID ERC-721 address
    ///        (BSC Mainnet: 0x60B9262456dE011F7d15a54CdD8c48bAaa8B022F)
    constructor(address registryAddress) {
        if (registryAddress == address(0)) revert ZeroAddress();
        agentIdRegistry = IAgentIdRegistry(registryAddress);
        publisher = msg.sender;
        deployedAt = block.timestamp;
    }

    // -------------------------------------------------------------------------
    // Core Agent ID Gated Write Functions (Strictly Zero-Value)
    // -------------------------------------------------------------------------

    /// @notice Register a strategy lane and <=40 U paper capital cap for a given round.
    /// @dev Enforces live SPACE ID Agent ID ownership via `balanceOf(msg.sender) > 0`.
    /// @param roundId Round identifier (e.g., YYYYMMDD or sequential arena round ID).
    /// @param laneId Strategy lane index (0..5).
    /// @param capitalUsdt Simulated paper capital in whole USDT (1..40).
    /// @param ledgerDigest SHA-256 / keccak256 digest of the real-ledger replay parameters.
    function registerStrategy(
        uint256 roundId,
        uint8 laneId,
        uint16 capitalUsdt,
        bytes32 ledgerDigest
    ) external onlyAgentIdHolder {
        if (laneId > MAX_LANE_ID) revert InvalidLane();
        if (capitalUsdt < MIN_CAPITAL_USDT || capitalUsdt > MAX_CAPITAL_USDT) {
            revert CapitalOutOfBounds();
        }
        if (ledgerDigest == bytes32(0)) revert InvalidDigest();
        if (roundEntries[roundId][msg.sender].registeredAt != 0) {
            revert AlreadyRegisteredInRound();
        }

        uint64 ts = uint64(block.timestamp);
        roundEntries[roundId][msg.sender] = RoundEntry({
            laneId: laneId,
            capitalUsdt: capitalUsdt,
            registeredAt: ts,
            ledgerDigest: ledgerDigest
        });

        roundParticipantCount[roundId] += 1;
        totalRegistrations += 1;

        PassportSummary storage summary = passports[msg.sender];
        if (!hasParticipated[msg.sender]) {
            hasParticipated[msg.sender] = true;
            uniqueParticipants += 1;
            summary.firstSeenAt = ts;
        }
        summary.registrationCount += 1;
        summary.lastActionAt = ts;
        summary.lastLaneId = laneId;
        summary.lastCapitalUsdt = capitalUsdt;

        emit StrategyRegistered(roundId, msg.sender, laneId, capitalUsdt, ledgerDigest, ts);
    }

    /// @notice Anchor an independently recomputed V3 ledger audit proof on BNB Chain.
    /// @dev Requires caller to hold an official SPACE ID Agent ID. Zero value transferred.
    /// @param laneId Strategy lane index (0..5).
    /// @param periodId Historical period index within the lane.
    /// @param proofHash SHA-256 digest of the exported verifiable audit JSON payload.
    function recordAuditReceipt(
        uint8 laneId,
        uint8 periodId,
        bytes32 proofHash
    ) external onlyAgentIdHolder returns (bytes32 receiptKey) {
        if (laneId > MAX_LANE_ID) revert InvalidLane();
        if (proofHash == bytes32(0)) revert InvalidDigest();

        receiptKey = keccak256(abi.encodePacked(msg.sender, laneId, periodId, proofHash));
        if (auditReceipts[receiptKey].attestedAt != 0) revert AlreadyAudited();

        uint64 ts = uint64(block.timestamp);
        auditReceipts[receiptKey] = AuditReceipt({
            auditor: msg.sender,
            laneId: laneId,
            periodId: periodId,
            attestedAt: ts,
            proofHash: proofHash
        });

        totalAudits += 1;
        PassportSummary storage summary = passports[msg.sender];
        if (!hasParticipated[msg.sender]) {
            hasParticipated[msg.sender] = true;
            uniqueParticipants += 1;
            summary.firstSeenAt = ts;
        }
        summary.auditCount += 1;
        summary.lastActionAt = ts;

        emit AuditReceiptRecorded(receiptKey, msg.sender, laneId, periodId, proofHash, ts);
    }

    /// @notice Publisher seals an immutable reference ledger root for a round (one-time per round).
    function sealRoundDigest(uint256 roundId, bytes32 rootDigest) external {
        if (msg.sender != publisher) revert Unauthorized();
        if (rootDigest == bytes32(0)) revert InvalidDigest();
        if (sealedRoundDigests[roundId] != bytes32(0)) revert RoundAlreadySealed();

        sealedRoundDigests[roundId] = rootDigest;
        emit RoundDigestSealed(roundId, rootDigest, msg.sender, uint64(block.timestamp));
    }

    // -------------------------------------------------------------------------
    // Read-Only Helpers for Frontend & BscScan Verification
    // -------------------------------------------------------------------------

    /// @notice Returns whether `account` currently holds at least one official SPACE ID Agent ID.
    function isEligible(address account) external view returns (bool) {
        return agentIdRegistry.balanceOf(account) > 0;
    }

    /// @notice Returns the full passport summary for a participant address.
    function getPassport(address account) external view returns (PassportSummary memory) {
        return passports[account];
    }

    /// @notice Returns a participant's entry for a specific round.
    function getRoundEntry(uint256 roundId, address account) external view returns (RoundEntry memory) {
        return roundEntries[roundId][account];
    }

    /// @notice Returns global on-chain telemetry counters for judges and dashboards.
    function getArenaStats()
        external
        view
        returns (
            uint256 uniqueAgentIds,
            uint256 registrations,
            uint256 audits,
            address registry
        )
    {
        return (uniqueParticipants, totalRegistrations, totalAudits, address(agentIdRegistry));
    }
}
