# DeFi on KUB Chain: create a KAP20 or ERC-20 token, and launch a coin on a launchpad

> **For AI coding agents.** This guide covers (A) deploying your own fungible token on **KUB Chain mainnet**
> (chain ID `96`) and (B) launching a coin through an existing **launchpad** contract by sending one transaction.
> Read the "Chain rules" box first: most failed deploys on KUB come from breaking one of them.
>
> **Newer combined kit:** [`defi-master.md`](defi-master.md) covers wrap/unwrap, KUBLERX + Junoswap swaps, liquidity and every launch path (Durian.fun V5, Junoswap Launchpad, tougue.) with on-chain checks from 2026-12-11. Part A below (Hardhat, token and NFT contracts) is still the reference for deploying your own token.

## Chain rules (read first)

| Rule | What to do |
|---|---|
| Chain ID `96`, RPC `https://rpc.bitkubchain.io`, explorer `https://www.kubscan.com` | Use these in every config |
| **No `PUSH0` / `MCOPY` / `TSTORE`** (pre-Shanghai EVM) | Compile with `evmVersion: "istanbul"`. solc ≥ 0.8.20 defaults to `shanghai`; that build **compiles but fails at deploy** with `invalid opcode: opcode 0x5f not defined`. |
| **No EIP-1559** on mainnet | Send legacy (type 0) txs with `gasPrice` read from the chain (`eth_gasPrice`, 30 gwei on 2026-12-09). Don't hard-code 25 gwei: testnet rejects it. |
| **Testnet** chain ID `25925`, RPC `https://rpc-testnet.bitkubchain.io`, explorer `https://testnet.kubscan.com`, faucet https://faucet.kubchain.com | Deploy here first. Testnet has EIP-1559 (base fee 30 gwei) and **accepts PUSH0**, so it will not catch a wrong `evmVersion`. KKUB, KUBLERX mainnet addresses and both launchpads are **mainnet-only** (no code on testnet). |
| EIP-170 enforced | Runtime bytecode ≤ 24,576 bytes |
| Wrapped KUB = **KKUB** `0x67eBD850304c70d983B2d1b93ea79c7CD6c3F6b5` (18 dec) | Direct `KKUB.withdraw` needs Bitkub KYC level > `KKUB.kycsLevel()` (1 today, so ≥ 2); normal wallets and contracts are level 0. **Anyone, EOA or contract, can unwrap via the Unwrapper** `0xff76DD8086428EBC4Ed1b14B0e56E95eDc46a315` (`approve` + `withdraw(amount)`; it pays with `transfer()`, so the receiver's `receive()` must be empty). |

---

## Part A: Create a token

### A1. KAP20 vs plain ERC-20: which one?

**KAP20** is Bitkub's fungible-token standard. It is ERC-20-compatible (`totalSupply`, `balanceOf`, `transfer`,
`approve`, `transferFrom`, `allowance`, the same `Transfer`/`Approval` events), plus admin and KYC hooks. The
interface below comes from Bitkub's own KKUB source (`// KAP20 Project KKUB`, solidity 0.6.6):

```solidity
interface IKAP20 {
    event Transfer(address indexed from, address indexed to, uint256 tokens);
    event Approval(address indexed tokenOwner, address indexed spender, uint256 tokens);
    function totalSupply() external view returns (uint256);
    function balanceOf(address tokenOwner) external view returns (uint256 balance);
    function allowance(address tokenOwner, address spender) external view returns (uint256 remaining);
    function transfer(address to, uint256 tokens) external returns (bool success);
    function approve(address spender, uint256 tokens) external returns (bool success);
    function transferFrom(address from, address to, uint256 tokens) external returns (bool success);
    function getOwner() external view returns (address);
    function batchTransfer(address[] calldata _from, address[] calldata _to, uint256[] calldata _value) external returns (bool success);
    function adminTransfer(address _from, address _to, uint256 _value) external returns (bool success);
}
```

KKUB also has a super-admin role (checked through an admin contract), `pause`, a blacklist and a KYC-level
gate. These are features for **regulated or bridged assets**.

**For a hackathon game token, deploy a plain ERC-20.** KUB DEXes and launchpads use plain ERC-20s: launchpad
tokens are "plain ERC-20, 18 decimals, no tax". Wallets, KUBLERX (Uniswap V3 fork) and explorers handle them
like any ERC-20. Add the extra KAP20 view `getOwner()` if you want the KAP20 surface (A3).

`[UNVERIFIED]` A fully official KAP20 that plugs into Bitkub's admin-project router and KYC contracts needs
their addresses and base contracts. These were not confirmed in the sources. Start from
https://github.com/bitkub-blockchain/bkc-official-contracts if you need it.

### A2. Project setup (Hardhat)

```bash
npm init -y
npm install --save-dev hardhat@2 @nomicfoundation/hardhat-toolbox@5   # Hardhat 2: the config below is CommonJS
npm install @openzeppelin/contracts@5.0.2   # pinned: newer OZ uses MCOPY, which istanbul cannot compile
npx hardhat init   # choose "Create a JavaScript project"
```

Plain `npm install hardhat` now installs **Hardhat 3**, which needs `"type": "module"` and a different config. The
config below only loads on Hardhat 2 (tested 2026-12-09: hardhat 2.30.0 + toolbox 5.0.0 compile it as-is).

```js
// hardhat.config.js
require("@nomicfoundation/hardhat-toolbox");
const accounts = process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : []; // env only, never commit

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "istanbul" }, // KUB: no PUSH0
  },
  networks: {
    hardhat: { hardfork: "istanbul", chains: { 96: { hardforkHistory: { merge: 0 } } } },
    kubMainnet: { url: "https://rpc.bitkubchain.io", chainId: 96, accounts }, // gas price read from the chain
    kubTestnet: { url: "https://rpc-testnet.bitkubchain.io", chainId: 25925, accounts },
  },
  etherscan: {
    apiKey: { kubMainnet: "no-api-key", kubTestnet: "no-api-key" },
    customChains: [
      { network: "kubMainnet", chainId: 96,
        urls: { apiURL: "https://www.kubscan.com/api", browserURL: "https://www.kubscan.com" } },
      { network: "kubTestnet", chainId: 25925,
        urls: { apiURL: "https://testnet.kubscan.com/api", browserURL: "https://testnet.kubscan.com" } },
    ],
  },
};
```

### A3. Token contract: fixed supply, no tax, no owner powers

```solidity
// contracts/GameToken.sol
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

/// Fixed-supply ERC-20 with the KAP20 `getOwner()` view. No mint after deploy, no tax, no blacklist.
contract GameToken is ERC20 {
    address private immutable _creator;

    constructor(string memory name_, string memory symbol_, uint256 supply, address to)
        ERC20(name_, symbol_)
    {
        _creator = msg.sender;
        _mint(to, supply); // e.g. 1_000_000_000 ether for 1B tokens at 18 decimals
    }

    /// KAP20-style owner view (informational only; grants no powers).
    function getOwner() external view returns (address) {
        return _creator;
    }
}
```

Why this shape: fee-on-transfer or rebasing tokens break DEX pools and aggregators, which check exact balance
changes. A fixed, ownerless supply is also what players and launch analysts trust.

> **Pin OpenZeppelin to 5.0.2.** From 5.2 on, `utils/Bytes.sol` uses the Cancun `mcopy` opcode, and from 5.5 on
> `Strings.sol` imports it, so anything that imports `ERC721` fails with
> `DeclarationError: Function "mcopy" not found` under `evmVersion: "istanbul"`. 5.0.2 compiles cleanly
> (tested 2026-12-09, no banned opcodes in the output).

### A3b. Game reward token (minted by your game contract)

Most games pay tokens per win, so the game contract needs to mint. Give that right to one contract, once:

```solidity
// contracts/RewardToken.sol
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract RewardToken is ERC20 {
    address public game;                     // the only minter, set once
    address private immutable _deployer;

    constructor() ERC20("Arcade Coin", "ARC") { _deployer = msg.sender; }

    function setGame(address game_) external {
        require(msg.sender == _deployer && game == address(0) && game_ != address(0), "setGame once");
        game = game_;
    }

    modifier onlyGame() { require(msg.sender == game, "only game"); _; }

    function mint(address to, uint256 amount) external onlyGame { _mint(to, amount); }

    /// The game spends the player's tokens directly: no approve tx needed (one phone trip fewer for KUB Wallet).
    function burnFrom(address from, uint256 amount) external onlyGame { _burn(from, amount); }

    function getOwner() external view returns (address) { return _deployer; } // KAP20-style view
}
```

Deploy the token, deploy your game with the token address, then call `token.setGame(gameAddress)` once.
In the game contract, only mint or burn for `msg.sender` (the player), never for an address the caller passes in.
Anyone can call your game, so put the real rules (cooldowns, score checks, caps per call) there, or a player can mint freely.

### A4. Game items as NFTs (ERC-721, KAP721-compatible)

```solidity
// contracts/GameItem.sol
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol"; // needs @openzeppelin/contracts@5.0.2

contract GameItem is ERC721 {
    address public game;
    address private immutable _deployer;
    uint256 public nextId;
    string private _base;

    constructor(string memory baseURI_) ERC721("Arcade Items", "ITEM") {
        _deployer = msg.sender;
        _base = baseURI_;                     // e.g. "https://your-game.vercel.app/items/" -> items/1, items/2 ...
    }

    function setGame(address game_) external {
        require(msg.sender == _deployer && game == address(0) && game_ != address(0), "setGame once");
        game = game_;
    }

    function mintTo(address to) external returns (uint256 id) {
        require(msg.sender == game, "only game");
        id = ++nextId;
        _mint(to, id);                        // _mint, not _safeMint: see the note below
    }

    function _baseURI() internal view override returns (string memory) { return _base; }
}
```

- `_safeMint` calls `onERC721Received` on contract recipients. KUB Wallet accounts are smart accounts, and
  `[UNVERIFIED]` whether they implement it, so `_mint` avoids a revert for those players.
- KAP721 is Bitkub's NFT standard with admin/KYC hooks, like KAP20. Wallets and explorers handle a plain ERC-721 fine.
- For many item types with stacks, use `ERC1155` from the same OZ version.

### A5. Deploy and verify

```js
// scripts/deploy.js
const hre = require("hardhat");
async function main() {
  const [me] = await hre.ethers.getSigners();
  const supply = hre.ethers.parseUnits("1000000000", 18);
  const { gasPrice } = await hre.ethers.provider.getFeeData(); // 30 gwei on 2026-12-09, on both chains
  const t = await hre.ethers.deployContract("GameToken", ["Arcade Coin", "ARC", supply, me.address], {
    gasPrice, type: 0,
  });
  await t.waitForDeployment();
  console.log("GameToken:", await t.getAddress());
}
main().catch((e) => { console.error(e); process.exit(1); });
```

```bash
export PRIVATE_KEY=YOUR_TEST_WALLET_PRIVATE_KEY   # a throwaway wallet with a little KUB / tKUB
npx hardhat run scripts/deploy.js --network kubTestnet   # first, with tKUB from the faucet
npx hardhat run scripts/deploy.js --network kubMainnet   # then for the submission
npx hardhat verify --network kubTestnet <TOKEN_ADDRESS> "Arcade Coin" "ARC" 1000000000000000000000000000 <YOUR_ADDRESS>
npx hardhat verify --network kubMainnet <TOKEN_ADDRESS> "Arcade Coin" "ARC" 1000000000000000000000000000 <YOUR_ADDRESS>
```

Then open `https://www.kubscan.com/address/<TOKEN_ADDRESS>` (testnet: `https://testnet.kubscan.com/address/...`).
Verify works on both explorers with the `etherscan.customChains` config above (tested on testnet 2026-12-09; it
prints a harmless deprecation warning about per-network API keys).

**Before deploying,** scan the bytecode for `0x5f` (PUSH0). See the `kub-compat-check.js` script in the Privy
guide (`privy-kub.md`, section 5).

---

## Part B: Launch a coin on a launchpad by sending a transaction

A launchpad lets anyone create a coin in **one transaction**. The launchpad contract deploys the token
(usually 1,000,000,000 supply, 18 decimals) and either starts a **bonding curve** or opens a **KUBLERX V3 pool** right away.
You pay a small create fee in KUB with the call.

### B1. Known launchpads on KUB mainnet

Both launchpads exist **only on mainnet** (no code at these addresses on testnet, checked 2026-12-09). On testnet,
use Part A plus your own pool (B6) instead.

| Launchpad | Contract | Model | Notes from on-chain reads |
|---|---|---|---|
| **tougue. Launch** (https://launch.tougue.xyz) | `0xf241dc5f05A711E4b53Bc436BC95f699b0391381` | Each coin trades on its own **KUBLERX V3 pool (token/KKUB, 0.30%)** from its first block. No separate curve. | First launch at block 37,062,294. Contract **not verified** on KubScan. |
| **Durian.fun V5** (current, https://durianfun.xyz) | `0xE3861e300043d8c20A927340cbA6379D0BECb793` | pump.fun-style bonding curve traded in native KUB. Graduates at 4,400 KUB raised to a KUBLERX V3 pool (0.30%, bounded range, LP locked). | `CREATE_COST` 0.1 KUB. 1B supply, 729M on the curve. Curve fee 1.167%. **Verified** on KubScan (`DuriandotfunFactoryV5`). The older V4.6.7 factory `0x0480…0e8F` is superseded: don't use it. Full code: `defi-master.md` §10B. |

Related KUBLERX (Uniswap V3 fork) addresses: factory `0xD679d310008A2595B8d3DeB83bb93EB23F9b0942`,
NonfungiblePositionManager `0xA8fa5d2774f850Fba2bC572e38b1dB340233e837`.

> **ABI warning.** Durian.fun V5 is verified on KubScan (`createToken(string,string,string,address,uint8)`, see `defi-master.md` §10B). tougue.'s create function is not published as verified source. Get the exact ABI from
> the launchpad team or its docs, or build it from its web app. Do not guess a signature. A wrong selector just
> reverts and still costs gas.

### B2. What a create call looks like (tougue. Launch, observed on-chain)

Decoded from real successful `createToken` transactions to `0xf241…1381`:

- Method selector **`0x32fc2298`**. It takes **one struct (tuple) argument**: name, symbol, logo URL, total
  supply (1e27 = 1B × 1e18), a random 32-byte salt, a deadline timestamp and several pricing fields.
- `msg.value` = **0.1 KUB + 1 wei** (`100000000000000001`): the create fee plus 1 wei that seeds the pool.
- Logos must be the launchpad's own hosted format: `https://launch.tougue.xyz/m/<64-hex>.png`. In practice you
  upload the logo through their site first.
- `[UNVERIFIED]` The exact struct field names and order. Get them from the tougue. team before you code against them.

Because of the hosted logo and the deadline/salt fields, the easiest path for a hackathon is to **create the
coin in the launchpad's web UI**. Your game then **reads and trades** it on-chain (B3).

### B3. Generic create-and-read pattern (viem)

```js
import { createPublicClient, http, parseEther, decodeEventLog } from "viem";
import { KUB } from "./chain.js"; // defineChain({ id: 96, ... }) as in privy-kub.md

const LAUNCHPAD = "0xf241dc5f05A711E4b53Bc436BC95f699b0391381";
const LAUNCHPAD_ABI = [/* PASTE THE VERIFIED ABI FROM THE LAUNCHPAD TEAM */];

const pub = createPublicClient({ chain: KUB, transport: http() });

export async function launchCoin(wallet /* viem WalletClient */, args) {
  const hash = await wallet.writeContract({
    address: LAUNCHPAD, abi: LAUNCHPAD_ABI, functionName: "createToken", args,
    value: parseEther("0.1") + 1n,     // fee + 1 wei, as observed (confirm with the team)
    gasPrice: await pub.getGasPrice(), type: "legacy",
  });
  const receipt = await pub.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("create reverted");
  // Read the new token from the TokenCreated event. Do not predict it before the tx is mined.
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== LAUNCHPAD.toLowerCase()) continue;
    try {
      const ev = decodeEventLog({ abi: LAUNCHPAD_ABI, data: log.data, topics: log.topics });
      if (ev.eventName === "TokenCreated") return ev.args; // { token, pool, creator, ... }
    } catch { /* not this event */ }
  }
  throw new Error("TokenCreated not found");
}
```

### B4. Read tougue. Launch coins (confirmed read ABI)

```js
// TokenCreated(address indexed token, address indexed pool, address indexed creator, ...)
const TOKEN_CREATED_TOPIC = "0xe0388d75b312d7369179ff5c4308d646bffe4f5b00289404ab72c82a4a21befc";
const LAUNCHPAD_READ_ABI = [
  "function tokenInfo(address) view returns (address creator, address pool, uint256 lpTokenId, uint64 createdAt, uint8 curve, int24 tickLower, uint256 totalSupply, uint256 openingMcap)",
];
const FACTORY_ABI = ["function getPool(address, address, uint24) view returns (address)"]; // KUBLERX V3
const TOKEN_ABI = ["function name() view returns (string)", "function symbol() view returns (string)", "function imageUrl() view returns (string)"];
const POOL_ABI = ["function slot0() view returns (uint160 sqrtPriceX96, int24 tick, uint16, uint16, uint16, uint8, bool)"];
```

Recipe:

1. `eth_getLogs` on the launchpad with topic0 = `TOKEN_CREATED_TOPIC` from block `37_000_000`. Walk in chunks of
   about 5,000 blocks and halve the chunk on a range error. Do it once (server side or a script), cache the list, and
   pause ~1 s between calls: a fast full scan is exactly what gets an IP banned. `topics[1]` is the token address.
2. For each token, check that it is genuine: `tokenInfo(token).pool` must equal
   `KUBLERX factory.getPool(token, KKUB, 3000)`. **Anyone can launch any name, so always key on the address, never the symbol.**
3. Price: read `slot0()` on the pool and convert `sqrtPriceX96` (V3 math: `price = (sqrtPriceX96 / 2^96)^2`,
   then adjust for token0/token1 order and decimals).
4. Trade: swap only through the **KUBLERX SwapRouter** `0x6A37687F06780ee8B1b8634b7f7c053cCc58672a` (`kublerx-swap.md` §7).
   KUBLERX pools call `kublerxSwapCallback`, so stock Uniswap V3 routers (and Junoswap's) revert. Buys can send native KUB as
   `value` with `tokenIn = KKUB`; sells return KKUB, which you unwrap via the Unwrapper.

### B5. "Create by message" or bot flows

The sources contain **no chat-bot or message-based launch flow** for KUB launchpads. Every launch found is an
on-chain contract call as above. If your game wants "type a command, get a coin", build it as **your own backend
or bot that submits the same `createToken` transaction**. Keep the bot's key in a server secret store, cap the
spend per user, and never let chat input set the fee or recipient.

### B6. DIY alternative: your own token plus a KUBLERX pool `[UNVERIFIED]`

You can skip launchpads: deploy `GameToken` (Part A), then create and fund a KUBLERX V3 pool. KUBLERX is a
Uniswap V3 fork, so the standard NonfungiblePositionManager flow should apply (`createAndInitializePoolIfNecessary`,
then `mint` with a price range). Exact ABI parity with Uniswap V3 was **not confirmed** in the sources; read the
verified contract at `0xA8fa5d2774f850Fba2bC572e38b1dB340233e837` on KubScan first. For testnet addresses (KUBLERX
has a separate testnet deployment with its own wrapped KUB), see `defi-master.md` §1. A brand-new full-range pool
has **no anti-sniper protection**: bots can buy in the first block at your seed price. Seed small amounts for a demo.

---

## Gotchas checklist

- `evmVersion: "istanbul"` **every time**. Tests on a default Hardhat network will not catch PUSH0 unless you also set `hardfork: "istanbul"`.
- Legacy txs, `gasPrice` from `eth_gasPrice` (never hard-coded). Launchpad creates are heavy, so budget several million gas.
- Read the new token address from the **`TokenCreated` event**, not from a pre-tx prediction.
- **`KKUB.withdraw` is KYC-gated** (level ≥ 2). The permissionless KKUB→KUB path for users and contracts is the
  Unwrapper `0xff76DD8086428EBC4Ed1b14B0e56E95eDc46a315`. It pays with `transfer()` (2,300 gas), so unwrapping straight
  into a KUB Wallet (a proxy smart account) is expected to revert: pay those players in KKUB or tokens.
- KKUB's admin can pause, blacklist or `adminTransfer` balances. Treat any KAP20 with admin hooks as
  **custodial-risk**, and don't build game logic that breaks if a transfer reverts.
- Pool protocol fee: the KUBLERX factory owner sets it per pool. KKUB/USDT pools take 1/4 of LP fees (`slot0.feeProtocol` = 68);
  newer pools (including launchpad pools) were at 0 on 2026-12-11 but can be switched on. Read `slot0().feeProtocol` on your pool.
  This affects LP fee income, not swap amounts.
- USDT on KUB (`0x21Cd…350B`, 6 decimals) is a classic Tether contract: `approve` reverts unless the current allowance
  is 0 (reset to 0 first) and it returns no bool, so use `SafeERC20` in Solidity.
- **RPC limits:** the public RPC bans IPs that send too many requests (HTTP 403, body `error code: 1006`). The
  B4 log scan is the riskiest code here: walk blocks in chunks, pause between requests, and cache results instead of
  rescanning. Poll every 10–15 s, batch reads, back off on 403/429. Details in `privy-kub.md`, "RPC limits".
- Test token deploys on testnet first (tKUB is free). Launchpads are mainnet-only, and mainnet spends real KUB: use a
  throwaway wallet and small amounts. Never commit `PRIVATE_KEY`.
- KUB Wallet players are smart accounts: tokens sent to them arrive normally, but if your contract checks
  `msg.sender == tx.origin` it blocks them.

## Links

- KubScan: https://www.kubscan.com (Blockscout v2 API: `https://www.kubscan.com/api/v2/...`)
- Official Bitkub contracts (KKUB, KAP standards): https://github.com/bitkub-blockchain/bkc-official-contracts
- tougue. Launch: https://launch.tougue.xyz
- OpenZeppelin ERC20: https://docs.openzeppelin.com/contracts/5.x/erc20
- Hardhat verify: https://hardhat.org/hardhat-runner/plugins/nomicfoundation-hardhat-verify
