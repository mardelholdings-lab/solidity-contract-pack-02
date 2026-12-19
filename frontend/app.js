// StakingVault demo front-end — ethers v6, MetaMask, testnet only.
const VAULT_ABI = [
  "function stake(uint256 amount)",
  "function withdraw(uint256 amount)",
  "function getReward()",
  "function exit()",
  "function balanceOf(address) view returns (uint256)",
  "function earned(address) view returns (uint256)",
  "function totalStaked() view returns (uint256)",
  "function stakingToken() view returns (address)"
];
const ERC20_ABI = [
  "function balanceOf(address) view returns (uint256)",
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256) returns (bool)",
  "function decimals() view returns (uint8)",
  "function symbol() view returns (string)"
];

let provider, signer, account;
const $ = (id) => document.getElementById(id);
const status = (m) => { $("status").textContent = m; };

async function connect() {
  if (!window.ethereum) { status("MetaMask not detected. Install MetaMask to use this demo."); return; }
  provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  signer = await provider.getSigner();
  account = await signer.getAddress();
  $("account").textContent = "Connected: " + account;
  status("Wallet connected. Paste the contract addresses and refresh.");
  refresh();
}

function contracts() {
  const vaultAddr = $("vaultAddr").value.trim();
  const tokenAddr = $("tokenAddr").value.trim();
  if (!ethers.isAddress(vaultAddr) || !ethers.isAddress(tokenAddr)) {
    status("Enter valid StakingVault and token addresses first.");
    return null;
  }
  return {
    vault: new ethers.Contract(vaultAddr, VAULT_ABI, signer),
    token: new ethers.Contract(tokenAddr, ERC20_ABI, signer),
    vaultAddr
  };
}

async function refresh() {
  const c = contracts(); if (!c || !signer) return;
  try {
    const dec = await c.token.decimals();
    const sym = await c.token.symbol().catch(() => "TKN");
    const f = (v) => ethers.formatUnits(v, dec) + " " + sym;
    $("walletBal").textContent = f(await c.token.balanceOf(account));
    $("stakedBal").textContent = f(await c.vault.balanceOf(account));
    $("earned").textContent = f(await c.vault.earned(account));
    $("totalStaked").textContent = f(await c.vault.totalStaked());
    status("Balances refreshed.");
  } catch (e) { status("Refresh failed: " + (e.shortMessage || e.message)); }
}

async function stake() {
  const c = contracts(); if (!c) return;
  const dec = await c.token.decimals();
  const amount = ethers.parseUnits($("amount").value || "0", dec);
  if (amount <= 0n) { status("Enter an amount to stake."); return; }
  try {
    const allowance = await c.token.allowance(account, c.vaultAddr);
    if (allowance < amount) {
      status("Approving token spend… confirm in MetaMask.");
      await (await c.token.approve(c.vaultAddr, amount)).wait();
    }
    status("Staking… confirm in MetaMask.");
    await (await c.vault.stake(amount)).wait();
    status("Staked. Rewards now accrue over time.");
    refresh();
  } catch (e) { status("Stake failed: " + (e.shortMessage || e.message)); }
}

async function withdraw() {
  const c = contracts(); if (!c) return;
  const dec = await c.token.decimals();
  const amount = ethers.parseUnits($("amount").value || "0", dec);
  if (amount <= 0n) { status("Enter an amount to withdraw."); return; }
  try {
    status("Withdrawing… confirm in MetaMask.");
    await (await c.vault.withdraw(amount)).wait();
    status("Withdrawn back to your wallet.");
    refresh();
  } catch (e) { status("Withdraw failed: " + (e.shortMessage || e.message)); }
}

async function claim() {
  const c = contracts(); if (!c) return;
  try {
    status("Claiming rewards… confirm in MetaMask.");
    await (await c.vault.getReward()).wait();
    status("Rewards claimed.");
    refresh();
  } catch (e) { status("Claim failed: " + (e.shortMessage || e.message)); }
}

async function exitAll() {
  const c = contracts(); if (!c) return;
  try {
    status("Exiting (withdraw all + claim)… confirm in MetaMask.");
    await (await c.vault.exit()).wait();
    status("Exited. Stake and rewards returned.");
    refresh();
  } catch (e) { status("Exit failed: " + (e.shortMessage || e.message)); }
}

$("connect").onclick = connect;
$("refresh").onclick = refresh;
$("stake").onclick = stake;
$("withdraw").onclick = withdraw;
$("claim").onclick = claim;
$("exit").onclick = exitAll;
