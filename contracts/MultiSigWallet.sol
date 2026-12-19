// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// @title MultiSigWallet
/// @notice A classic M-of-N multisignature wallet. Owners submit a proposed
///         transaction, other owners confirm it, and once it reaches the
///         required number of confirmations anyone can execute it.
///         No single owner can move funds alone.
/// @dev Self-contained. Execution marks the transaction executed BEFORE the
///      external call (checks-effects-interactions).
contract MultiSigWallet {
    struct Transaction {
        address to;
        uint256 value;
        bytes data;
        bool executed;
        uint256 numConfirmations;
    }

    address[] public owners;
    mapping(address => bool) public isOwner;
    uint256 public immutable numConfirmationsRequired;

    Transaction[] public transactions;
    mapping(uint256 => mapping(address => bool)) public isConfirmed;

    bool private _locked;
    modifier nonReentrant() {
        require(!_locked, "Reentrant call");
        _locked = true;
        _;
        _locked = false;
    }
    modifier onlyOwner() {
        require(isOwner[msg.sender], "Not an owner");
        _;
    }

    event Deposit(address indexed sender, uint256 amount, uint256 balance);
    event SubmitTransaction(address indexed owner, uint256 indexed txIndex, address indexed to, uint256 value, bytes data);
    event ConfirmTransaction(address indexed owner, uint256 indexed txIndex);
    event RevokeConfirmation(address indexed owner, uint256 indexed txIndex);
    event ExecuteTransaction(address indexed owner, uint256 indexed txIndex);

    constructor(address[] memory _owners, uint256 _numConfirmationsRequired) {
        require(_owners.length > 0, "No owners");
        require(_numConfirmationsRequired > 0 && _numConfirmationsRequired <= _owners.length, "Invalid confirmation count");
        for (uint256 i = 0; i < _owners.length; i++) {
            address o = _owners[i];
            require(o != address(0), "Owner is zero address");
            require(!isOwner[o], "Duplicate owner");
            isOwner[o] = true;
            owners.push(o);
        }
        numConfirmationsRequired = _numConfirmationsRequired;
    }

    receive() external payable {
        emit Deposit(msg.sender, msg.value, address(this).balance);
    }

    function submitTransaction(address to, uint256 value, bytes memory data) public onlyOwner returns (uint256) {
        require(to != address(0), "To is zero address");
        uint256 txIndex = transactions.length;
        transactions.push(Transaction({to: to, value: value, data: data, executed: false, numConfirmations: 0}));
        emit SubmitTransaction(msg.sender, txIndex, to, value, data);
        return txIndex;
    }

    function confirmTransaction(uint256 txIndex) public onlyOwner {
        require(txIndex < transactions.length, "Tx does not exist");
        Transaction storage txn = transactions[txIndex];
        require(!txn.executed, "Tx already executed");
        require(!isConfirmed[txIndex][msg.sender], "Already confirmed");
        txn.numConfirmations += 1;
        isConfirmed[txIndex][msg.sender] = true;
        emit ConfirmTransaction(msg.sender, txIndex);
    }

    function revokeConfirmation(uint256 txIndex) public onlyOwner {
        require(txIndex < transactions.length, "Tx does not exist");
        Transaction storage txn = transactions[txIndex];
        require(!txn.executed, "Tx already executed");
        require(isConfirmed[txIndex][msg.sender], "Not confirmed by you");
        txn.numConfirmations -= 1;
        isConfirmed[txIndex][msg.sender] = false;
        emit RevokeConfirmation(msg.sender, txIndex);
    }

    function executeTransaction(uint256 txIndex) public onlyOwner nonReentrant {
        require(txIndex < transactions.length, "Tx does not exist");
        Transaction storage txn = transactions[txIndex];
        require(!txn.executed, "Tx already executed");
        require(txn.numConfirmations >= numConfirmationsRequired, "Not enough confirmations");
        txn.executed = true;
        (bool ok, ) = txn.to.call{value: txn.value}(txn.data);
        require(ok, "Tx execution failed");
        emit ExecuteTransaction(msg.sender, txIndex);
    }

    function getOwners() public view returns (address[] memory) {
        return owners;
    }

    function getTransactionCount() public view returns (uint256) {
        return transactions.length;
    }

    function getTransaction(uint256 txIndex) public view returns (address to, uint256 value, bytes memory data, bool executed, uint256 numConfirmations) {
        Transaction storage txn = transactions[txIndex];
        return (txn.to, txn.value, txn.data, txn.executed, txn.numConfirmations);
    }
}
