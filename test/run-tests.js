// Contract Pack 02 — executable test suite
// solc 0.8.20 + Ganache + ethers v6. Run: npm install && npm test
const fs = require("fs");
const path = require("path");
const solc = require("solc");
const ganache = require("ganache");
const { ethers } = require("ethers");

const ROOT = path.join(__dirname, "..");
let passed = 0, failed = 0;
function check(name, cond) {
  if (cond) { passed++; console.log("  PASS", name); }
  else { failed++; console.log("  FAIL", name); }
}
async function expectRevert(name, promise) {
  try { await promise; check(name + " (reverts)", false); }
  catch { check(name + " (reverts)", true); }
}
function compile() {
  const files = ["StakingVault.sol", "TokenVesting.sol", "MultiSigWallet.sol", "MockERC20.sol"];
  const sources = {};
  for (const f of files) sources[f] = { content: fs.readFileSync(path.join(ROOT, "contracts", f), "utf8") };
  const input = { language: "Solidity", sources, settings: { outputSelection: { "*": { "*": ["abi", "evm.bytecode"] } } } };
  const out = JSON.parse(solc.compile(JSON.stringify(input)));
  const errors = (out.errors || []).filter(e => e.severity === "error");
  if (errors.length) throw new Error(errors.map(e => e.formattedMessage).join("\n"));
  const artifacts = {};
  for (const f in out.contracts) for (const c in out.contracts[f])
    if (out.contracts[f][c].evm.bytecode.object) artifacts[c] = out.contracts[f][c];
  return artifacts;
}

async function main() {
  const art = compile();
  console.log("Compiled:", Object.keys(art).join(", "));
  const server = ganache.server({ logging: { quiet: true } });
  await server.listen(0);
  const provider = new ethers.JsonRpcProvider(`http://127.0.0.1:${server.address().port}`, undefined, { cacheTimeout: -1 });
  const [owner, alice, bob, carol, recipient] = await Promise.all([0,1,2,3,4].map(i => provider.getSigner(i)));
  const ETH = n => ethers.parseEther(String(n));
  const bal = async a => BigInt(await provider.send("eth_getBalance", [await a.getAddress(), "latest"]));
  const now = async () => Number(await provider.send("eth_getBlockByNumber", ["latest", false]).then(b => b.timestamp ? BigInt(b.timestamp) : 0n)) || Math.floor(Date.now()/1000);
  async function deploy(name, signer, args = []) {
    const f = new ethers.ContractFactory(art[name].abi, art[name].evm.bytecode.object, signer);
    const c = await f.deploy(...args); await c.waitForDeployment(); return c;
  }
  async function increaseTime(sec) {
    await provider.send("evm_increaseTime", [sec]);
    await provider.send("evm_mine", []);
  }

  console.log("\nStakingVault");
  {
    const tok = await deploy("MockERC20", owner, ["Stake Token", "STK"]);
    await (await tok.mint(await alice.getAddress(), ETH(1000))).wait();
    await (await tok.mint(await owner.getAddress(), ETH(1000))).wait();
    const vault = await deploy("StakingVault", owner, [await tok.getAddress(), await tok.getAddress()]);
    await (await vault.connect(owner).setRewardsDuration(100)).wait();
    await (await tok.connect(owner).approve(await vault.getAddress(), ETH(100))).wait();
    await (await vault.connect(owner).notifyRewardAmount(ETH(100))).wait(); // 1 token/sec for 100s
    await expectRevert("stake 0", vault.connect(alice).stake(0));
    await (await tok.connect(alice).approve(await vault.getAddress(), ETH(100))).wait();
    await (await vault.connect(alice).stake(ETH(100))).wait();
    check("alice staked 100", (await vault.balanceOf(await alice.getAddress())) === ETH(100));
    check("totalStaked 100", (await vault.totalStaked()) === ETH(100));
    await increaseTime(50);
    const earned = await vault.earned(await alice.getAddress());
    check("earned ~50 after 50s (sole staker)", earned > ETH(49) && earned <= ETH(51));
    await (await vault.connect(alice).getReward()).wait();
    const aliceBal = await tok.balanceOf(await alice.getAddress());
    check("alice claimed rewards (900 left staked-out + ~50)", aliceBal > ETH(949) && aliceBal <= ETH(951));
    await expectRevert("double reward claim (nothing new)", vault.connect(alice).getReward());
    await (await vault.connect(alice).withdraw(ETH(40))).wait();
    check("alice staked 60 after withdraw 40", (await vault.balanceOf(await alice.getAddress())) === ETH(60));
    await expectRevert("withdraw more than staked", vault.connect(alice).withdraw(ETH(61)));
    await expectRevert("non-owner fund rewards", vault.connect(alice).notifyRewardAmount(ETH(1)));
  }

  console.log("\nTokenVesting");
  {
    const tok = await deploy("MockERC20", owner, ["Vest Token", "VST"]);
    const block = await provider.getBlock("latest");
    const start = Number(block.timestamp);
    const vest = await deploy("TokenVesting", owner, [await tok.getAddress(), await alice.getAddress(), start, 100, 1000]);
    await (await tok.mint(await vest.getAddress(), ETH(1000))).wait();
    check("nothing releasable before cliff", (await vest.releasable()) === 0n);
    await expectRevert("release before cliff", vest.connect(alice).release());
    await increaseTime(600); // 60% through, past cliff
    const rel = await vest.releasable();
    check("~600 releasable at 60%", rel > ETH(590) && rel < ETH(615));
    await (await vest.connect(alice).release()).wait();
    const aliceBal = await tok.balanceOf(await alice.getAddress());
    check("alice received her vested tokens", aliceBal > ETH(590) && aliceBal < ETH(615));
    // second schedule for revoke path
    const block2 = await provider.getBlock("latest");
    const vest2 = await deploy("TokenVesting", owner, [await tok.getAddress(), await bob.getAddress(), Number(block2.timestamp), 0, 1000]);
    await (await tok.mint(await vest2.getAddress(), ETH(1000))).wait();
    await increaseTime(500); // 50% vested
    await expectRevert("non-owner revoke", vest2.connect(alice).revoke());
    const ownerBefore = await tok.balanceOf(await owner.getAddress());
    await (await vest2.connect(owner).revoke()).wait();
    const ownerGained = (await tok.balanceOf(await owner.getAddress())) - ownerBefore;
    check("owner recovered ~500 unvested on revoke", ownerGained > ETH(480) && ownerGained < ETH(520));
    await (await vest2.connect(bob).release()).wait();
    const bobBal = await tok.balanceOf(await bob.getAddress());
    check("bob still claims ~500 vested after revoke", bobBal > ETH(480) && bobBal < ETH(520));
  }

  console.log("\nMultiSigWallet (2-of-3)");
  {
    const owners = [await owner.getAddress(), await alice.getAddress(), await bob.getAddress()];
    const ms = await deploy("MultiSigWallet", owner, [owners, 2]);
    await (await owner.sendTransaction({ to: await ms.getAddress(), value: ETH(5) })).wait();
    check("wallet funded 5 ETH", (await bal2(ms)) === ETH(5));
    async function bal2(c) { return BigInt(await provider.send("eth_getBalance", [await c.getAddress(), "latest"])); }
    await expectRevert("non-owner submit", ms.connect(carol).submitTransaction(await recipient.getAddress(), ETH(1), "0x"));
    const txIndex = await ms.connect(owner).submitTransaction.staticCall(await recipient.getAddress(), ETH(1), "0x");
    await (await ms.connect(owner).submitTransaction(await recipient.getAddress(), ETH(1), "0x")).wait();
    await (await ms.connect(owner).confirmTransaction(txIndex)).wait();
    await expectRevert("execute with only 1 of 2 confirmations", ms.connect(owner).executeTransaction(txIndex));
    await expectRevert("double confirm", ms.connect(owner).confirmTransaction(txIndex));
    const before = await bal(recipient);
    await (await ms.connect(alice).confirmTransaction(txIndex)).wait();
    await (await ms.connect(alice).executeTransaction(txIndex)).wait();
    check("recipient received exactly 1 ETH", (await bal(recipient)) - before === ETH(1));
    await expectRevert("re-execute", ms.connect(owner).executeTransaction(txIndex));
    // revoke path
    const tx2 = await ms.connect(owner).submitTransaction.staticCall(await recipient.getAddress(), ETH(1), "0x");
    await (await ms.connect(owner).submitTransaction(await recipient.getAddress(), ETH(1), "0x")).wait();
    await (await ms.connect(owner).confirmTransaction(tx2)).wait();
    await (await ms.connect(owner).revokeConfirmation(tx2)).wait();
    const txn = await ms.getTransaction(tx2);
    check("confirmation revoked back to 0", txn.numConfirmations === 0n);
  }

  await server.close();
  console.log(`\nRESULT: ${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
}
main().catch(e => { console.error(e); process.exit(1); });
