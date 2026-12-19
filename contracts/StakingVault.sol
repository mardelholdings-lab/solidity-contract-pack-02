// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IERC20S {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

/// @title StakingVault
/// @notice Synthetix-style staking: stake a token, earn a second (or the same)
///         token pro-rata by share of the pool and time staked.
///         Rewards are funded by the owner for a set duration at a fixed rate.
/// @dev Self-contained. Reward-per-token accumulator pattern, reentrancy lock,
///      checks-effects-interactions on every payout path.
contract StakingVault {
    IERC20S public immutable stakingToken;
    IERC20S public immutable rewardToken;

    address public owner;
    uint256 public rewardsDuration = 7 days;
    uint256 public periodFinish;
    uint256 public rewardRate; // reward tokens per second, distributed pro-rata
    uint256 public lastUpdateTime;
    uint256 public rewardPerTokenStored;

    uint256 public totalStaked;
    mapping(address => uint256) public balanceOf; // staked per user
    mapping(address => uint256) public userRewardPerTokenPaid;
    mapping(address => uint256) public rewards; // accrued, unclaimed

    bool private _locked;
    modifier nonReentrant() {
        require(!_locked, "Reentrant call");
        _locked = true;
        _;
        _locked = false;
    }
    modifier onlyOwner() {
        require(msg.sender == owner, "Only owner");
        _;
    }
    modifier updateReward(address account) {
        rewardPerTokenStored = rewardPerToken();
        lastUpdateTime = lastTimeRewardApplicable();
        if (account != address(0)) {
            rewards[account] = earned(account);
            userRewardPerTokenPaid[account] = rewardPerTokenStored;
        }
        _;
    }

    event Staked(address indexed user, uint256 amount);
    event Withdrawn(address indexed user, uint256 amount);
    event RewardPaid(address indexed user, uint256 reward);
    event RewardsFunded(uint256 amount, uint256 duration);
    event RewardsDurationSet(uint256 duration);

    constructor(address _stakingToken, address _rewardToken) {
        require(_stakingToken != address(0) && _rewardToken != address(0), "Zero token address");
        stakingToken = IERC20S(_stakingToken);
        rewardToken = IERC20S(_rewardToken);
        owner = msg.sender;
    }

    function lastTimeRewardApplicable() public view returns (uint256) {
        return block.timestamp < periodFinish ? block.timestamp : periodFinish;
    }

    function rewardPerToken() public view returns (uint256) {
        if (totalStaked == 0) return rewardPerTokenStored;
        uint256 elapsed = lastTimeRewardApplicable() - lastUpdateTime;
        return rewardPerTokenStored + ((elapsed * rewardRate * 1e18) / totalStaked);
    }

    function earned(address account) public view returns (uint256) {
        uint256 rpt = rewardPerToken();
        uint256 accrued = (balanceOf[account] * (rpt - userRewardPerTokenPaid[account])) / 1e18;
        return accrued + rewards[account];
    }

    function stake(uint256 amount) external nonReentrant updateReward(msg.sender) {
        require(amount > 0, "Cannot stake 0");
        totalStaked += amount;
        balanceOf[msg.sender] += amount;
        require(stakingToken.transferFrom(msg.sender, address(this), amount), "Stake transfer failed");
        emit Staked(msg.sender, amount);
    }

    function withdraw(uint256 amount) public nonReentrant updateReward(msg.sender) {
        require(amount > 0 && balanceOf[msg.sender] >= amount, "Insufficient staked balance");
        totalStaked -= amount;
        balanceOf[msg.sender] -= amount;
        require(stakingToken.transfer(msg.sender, amount), "Withdraw transfer failed");
        emit Withdrawn(msg.sender, amount);
    }

    function getReward() public nonReentrant updateReward(msg.sender) {
        uint256 reward = rewards[msg.sender];
        require(reward > 0, "No rewards");
        rewards[msg.sender] = 0;
        require(rewardToken.transfer(msg.sender, reward), "Reward transfer failed");
        emit RewardPaid(msg.sender, reward);
    }

    /// @notice Stake out + claim in one call.
    function exit() external {
        withdraw(balanceOf[msg.sender]);
        getReward();
    }

    /// @notice Owner funds a reward period. Must approve this contract first.
    function notifyRewardAmount(uint256 amount) external onlyOwner updateReward(address(0)) {
        require(block.timestamp >= periodFinish, "Previous period still active");
        require(amount > 0, "Amount is 0");
        require(rewardToken.transferFrom(msg.sender, address(this), amount), "Reward funding failed");
        rewardRate = amount / rewardsDuration;
        require(rewardRate > 0, "Reward rate is 0");
        lastUpdateTime = block.timestamp;
        periodFinish = block.timestamp + rewardsDuration;
        emit RewardsFunded(amount, rewardsDuration);
    }

    function setRewardsDuration(uint256 duration) external onlyOwner {
        require(block.timestamp > periodFinish, "Period still active");
        require(duration > 0, "Duration is 0");
        rewardsDuration = duration;
        emit RewardsDurationSet(duration);
    }
}
