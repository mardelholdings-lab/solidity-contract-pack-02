// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20V {
    function transfer(address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @title TokenVesting
/// @notice Linear token vesting with a cliff, for one beneficiary.
///         Nothing is releasable before the cliff; after that tokens unlock
///         linearly until the end of the duration. The owner can revoke —
///         the beneficiary keeps whatever had already vested, the unvested
///         remainder returns to the owner.
/// @dev Self-contained. Fund the contract by transferring tokens to it.
contract TokenVesting {
    IERC20V public immutable token;
    address public immutable beneficiary;
    address public immutable owner;
    uint256 public immutable start;
    uint256 public immutable cliffDuration;
    uint256 public immutable duration;

    uint256 public released;
    bool public revoked;
    uint256 public vestedAtRevoke; // frozen vested amount, set by revoke()

    event TokensReleased(uint256 amount);
    event VestingRevoked(uint256 unvestedReturned);

    constructor(address _token, address _beneficiary, uint256 _start, uint256 _cliffDuration, uint256 _duration) {
        require(_token != address(0) && _beneficiary != address(0), "Zero address");
        require(_duration > 0, "Duration is 0");
        require(_cliffDuration <= _duration, "Cliff longer than duration");
        token = IERC20V(_token);
        beneficiary = _beneficiary;
        start = _start;
        cliffDuration = _cliffDuration;
        duration = _duration;
        owner = msg.sender;
    }

    function vestedAmount(uint256 timestamp) public view returns (uint256) {
        if (revoked) return vestedAtRevoke;
        uint256 total = token.balanceOf(address(this)) + released;
        if (timestamp < start + cliffDuration) return 0;
        if (timestamp >= start + duration) return total;
        return (total * (timestamp - start)) / duration;
    }

    /// @notice How much the beneficiary can claim right now.
    function releasable() public view returns (uint256) {
        uint256 vested = vestedAmount(block.timestamp);
        return vested > released ? vested - released : 0;
    }

    /// @notice Release vested tokens to the beneficiary. Anyone may call it;
    ///         the tokens can only ever go to the beneficiary.
    function release() public {
        uint256 amount = releasable();
        require(amount > 0, "Nothing releasable");
        released += amount;
        require(token.transfer(beneficiary, amount), "Release transfer failed");
        emit TokensReleased(amount);
    }

    /// @notice Owner stops the vesting. Beneficiary keeps vested tokens
    ///         (still claimable via release), unvested returns to owner.
    function revoke() external {
        require(msg.sender == owner, "Only owner");
        require(!revoked, "Already revoked");
        uint256 vested = vestedAmount(block.timestamp);
        vestedAtRevoke = vested;
        revoked = true;
        uint256 unvested = 0;
        uint256 bal = token.balanceOf(address(this));
        // unvested = total allocation - vested; total = balance + released
        uint256 total = bal + released;
        if (total > vested) unvested = total - vested;
        if (unvested > bal) unvested = bal;
        if (unvested > 0) {
            require(token.transfer(owner, unvested), "Revoke transfer failed");
        }
        emit VestingRevoked(unvested);
    }
}
