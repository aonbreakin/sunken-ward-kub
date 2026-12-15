# Durian Entropy: provably-fair randomness on KUB Chain

> **For AI coding agents.** Follow this guide to add on-chain randomness (loot drops, gacha pulls, dice, crits, coin flips) to a game on **KUB Chain mainnet (chain ID 96)** with **Durian Entropy** (https://entropy.durianfun.xyz). Ask the human for anything marked `YOUR_...`.

Durian Entropy is randomness-as-a-service on KUB. Your contract asks for a random number. A Durian keeper (or anyone, including the next player or the current player) settles the request a few seconds later, and your contract gets a callback with a 256-bit random number. The player signs **once**. Your contract pays a small fee that scales with gas.

**How it works:** it is **blockhash commit-reveal**, not a VRF. The result is `keccak256(future blockhash, id, requester, seed)`, where the blockhash comes from a block that did not exist when the request was made. Anyone can recompute it from chain data, so it is provably fair. A block producer can still bias a single block, so it is **not cryptographically unbiasable**. That is fine for game loot. For anything that pays out real money, read Rule 2 under Gotchas.

---

## 1. Addresses and config (KUB mainnet)

| | Value |
|---|---|
| Chain | KUB Mainnet, chain ID `96` (`0x60`), RPC `https://rpc.bitkubchain.io` (or `https://rpc.kubchain.io`) |
| `DurianEntropyV21` | `0xa32236611eC11980B1F15760eB3432f7e25EFdC8` ([KubScan, verified source](https://www.kubscan.com/address/0xa32236611eC11980B1F15760eB3432f7e25EFdC8?tab=contract)) |
| Keeper API | `POST https://keeper-v21.durianfun.xyz/reveal` (public, CORS open) |
| Live version | V2.1 (all files are `*V21`). "V2" in the guide's file name is the product line |
| Testnet deployment | **None.** No code at this address on KUB Testnet (25925), checked 2026-12-09, and the license forbids redeploying it |

> **Testing plan:** the rest of your game can run on testnet, but the entropy part cannot. Make the randomness
> call swappable: on testnet (and in Hardhat tests) use a local stand-in that calls your `_onRandomness` logic with a
> test value (section 7), and run the real Durian flow on **mainnet** with tiny amounts before the demo (a roll costs
> about 0.016 KUB).

**License:** the SDK is **proprietary** ("Proprietary - (c) 2026 Durian (durianfun). All rights reserved. Not open source"). You may use it only to integrate with the canonical deployment above. **Download** the files from the site. Do not copy them into a public repo you publish, and do not fork or redeploy the entropy contract. Ask the human whether their repo is public. `[UNVERIFIED]`: the exact license terms for hackathon repos (see https://entropy.durianfun.xyz/LICENSE).

## 2. Setup

Download these files from the site into `contracts/entropy/` (keep the names):

```bash
mkdir -p contracts/entropy/examples && cd contracts/entropy
for f in EntropyConsumerV21.sol IEntropyConsumer.sol DurianEntropyV21.sol EntropyLib.sol durian-entropy.js; do
  curl -fsSLO "https://entropy.durianfun.xyz/sdk/$f"
done
for f in CoinFlipHouseV21.sol RandomTierNFTV21.sol RouletteConsumerV21.sol; do
  curl -fsSL -o "examples/$f" "https://entropy.durianfun.xyz/sdk/examples/$f"
done
```

- `EntropyConsumerV21.sol`: the base contract you inherit. You write **one** function.
- `IEntropyConsumer.sol` and `DurianEntropyV21.sol`: needed to compile. **Never edit them.**
- `EntropyLib.sol`: optional helpers (`pick`, `digits`, `expand`).
- `durian-entropy.js`: frontend SDK (ethers v6). **There is no npm package.** Copy the file into your frontend.
- The examples import the base with `../`, so keep them in an `examples/` sub-folder.

Compiler settings (**required**): **solc `0.8.24`, optimizer 200 runs, `evmVersion: "istanbul"`**. KUB mainnet rejects `PUSH0` (checked 2026-12-09). KUB Testnet accepts it, so a testnet deploy does not prove the mainnet one works.

This is a **Hardhat 2** config: `npm install hardhat` now installs Hardhat 3 (ESM only, different config), so pin it:

```bash
npm install --save-dev hardhat@2 @nomicfoundation/hardhat-toolbox@5
```

```js
// hardhat.config.js (excerpt)
require("@nomicfoundation/hardhat-toolbox");
const accounts = process.env.DEPLOYER_KEY ? [process.env.DEPLOYER_KEY] : []; // never commit the key
module.exports = {
  solidity: { version: "0.8.24", settings: { optimizer: { enabled: true, runs: 200 }, evmVersion: "istanbul" } },
  networks: {
    hardhat: { hardfork: "istanbul" },                                          // local tests behave like mainnet
    kub: { url: "https://rpc.bitkubchain.io", chainId: 96, accounts },          // gas price read from the chain
  },
};
```

## 3. Minimal contract (Solidity)

Inherit `EntropyConsumerV21`, call `_roll(seed, cbGas)` to request, and implement `_onRandomness(id, rng)`. Adapted from the official guide:

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

import "./entropy/EntropyConsumerV21.sol";
import "./entropy/EntropyLib.sol";

contract LootBox is EntropyConsumerV21 {
    using EntropyLib for uint256;

    uint32 constant CB_GAS = 150_000;              // gas forwarded to _onRandomness
    mapping(uint256 => address) public player;     // request id -> player
    mapping(uint256 => uint256) public lootOf;     // request id -> rolled item (0 = pending)
    event Rolled(uint256 indexed id, address indexed player);
    event Looted(uint256 indexed id, address indexed player, uint256 item);

    constructor(address entropy_) EntropyConsumerV21(entropy_) {}

    // The player signs ONCE here. The frontend over-funds with feeAndGas(); refund the surplus.
    function openBox() external payable returns (uint256 id) {
        uint256 f = entropy.fee(CB_GAS);
        require(msg.value >= f, "fee");
        id = _roll(keccak256(abi.encodePacked(msg.sender, block.number)), CB_GAS);
        player[id] = msg.sender;
        emit Rolled(id, msg.sender);
        if (msg.value > f) {
            (bool ok,) = msg.sender.call{value: msg.value - f}("");
            require(ok, "refund");
        }
    }

    // Called exactly once, later, when the request is revealed (keeper / next player / anyone).
    function _onRandomness(uint256 id, uint256 rng) internal override {
        uint256 roll = rng.pick(0, 100);            // 0..99, domain-separated draw #0
        uint256 item = roll < 1 ? 4 : roll < 10 ? 3 : roll < 40 ? 2 : 1; // 1% / 9% / 30% / 60%
        lootOf[id] = item;
        emit Looted(id, player[id], item);
        // keep this cheap: store state, emit events. No external .call payouts here.
    }
}
```

Deploy with the entropy address as the constructor argument:
`0xa32236611eC11980B1F15760eB3432f7e25EFdC8`.

**What the base gives you:** `_roll` pays `entropy.fee(cbGas)` and records `known[id]`. `onRandomness` accepts only `msg.sender == entropy`, and only ids you created, and delivers each id once. `settle(id)` is a public recovery function if the callback failed. `_tryReveal(id)` / `_trySeal(id)` are self-crank helpers. `claimEntropyBounty()` lets you reclaim bounties your contract earned by self-cranking.

**EntropyLib** (one reveal can produce many values):
- `rng.pick(salt, max)` gives a value in `[0, max)`. Use a different `salt` for each independent draw.
- `rng.digits(m)` gives `m` decimal digits (lottery number, m ≤ 77).
- `rng.expand(n)` gives `n` independent `uint256` values (n ≤ 256).

### Picking `cbGas`
| Your callback does | cbGas |
|---|---|
| Record a value (roulette pocket, loot id) | 80k–120k |
| Coin-flip payout via a pull ledger | 120k–180k |
| NFT `_safeMint` + storage | 180k–250k |

If it is too low, the callback fails (the failure is caught) and `settle(id)` recovers it in one extra transaction. If it is too high, you pay more, because the fee scales with cbGas. The maximum is 8,000,000.

## 4. Minimal frontend (ethers v6 + `durian-entropy.js`)

```js
import { BrowserProvider, Contract } from "ethers";
import { DurianEntropy } from "./durian-entropy.js";

const ENTROPY = "0xa32236611eC11980B1F15760eB3432f7e25EFdC8";
const CB_GAS = 150000;

const provider = new BrowserProvider(eip1193Provider); // from KUB Wallet / MetaMask / WalletConnect
const signer = await provider.getSigner();
const entropy = new DurianEntropy({
  address: ENTROPY,
  workerUrl: "https://keeper-v21.durianfun.xyz/reveal",
  provider,
});
const lootBox = new Contract(LOOTBOX_ADDRESS, LOOTBOX_ABI, signer);

// 1) Player signs ONE tx. Fund it with feeAndGas() (2x headroom, gasPrice NOT pinned), never the exact fee().
const receipt = await (await lootBox.openBox({ ...(await entropy.feeAndGas(CB_GAS)) })).wait();
const id = entropy.idFromReceipt(receipt); // parses the entropy `Requested` event

// Show a cosmetic "rolling" animation now. It must NOT decide the result.

// 2) Settle: pings the keeper (~6-9 s). If the keeper is silent, falls back to a player-signed seal+reveal.
await entropy.settle(id, { signer, onState: (s) => console.log("entropy:", s) });
// states: 'settling' -> ('fallback' -> 'sealing' -> 'revealing' ->) 'done'

// 3) Read the OUTCOME from YOUR contract, not from the raw rng that settle() returns.
const item = await lootBox.lootOf(id);
```

Frontend SDK methods: `fee(cb)` (display only), `feeAndGas(cb)` (use this to fund requests), `status(id)`, `results(id)`, `idFromReceipt(r)`, `pingWorker(id)`, `settle(id, {signer, onState, timeoutMs=45000, pollMs=4000})`, `userSettle(id, signer)`, `requestCallback(signer, {seed, consumer, cbGas})`, `withdrawable(addr)`, `reclaim(signer)`, and the `Status` enum.

## 5. Core contract functions (`DurianEntropyV21`)

| Function | Purpose |
|---|---|
| `request(bytes32 seed) → id` | Free request with no callback. You seal and reveal it yourself |
| `requestCallback(bytes32 seed, address consumer, uint32 cbGas) payable → id` | Pay the fee and get a callback (what `_roll` calls) |
| `fee(uint32 cbGas) → uint256` | bounty + protocol at the **current tx gas price** |
| `bounty(cbGas)` / `protocol(cbGas)` | Fee split |
| `seal(id)` / `sealBatch(ids)` | Store the blockhash. Must happen **within 256 blocks** of the request |
| `reveal(id) → rng` / `revealBatch(ids)` | Compute the result and fire the callback (any time after sealing) |
| `status(id)` | `0 NONE · 1 WAITING · 2 READY · 3 EXPIRED · 4 FULFILLED` |
| `results(id)` | Stored randomness (0 until revealed) |
| `withdraw()` | Withdraw credited bounties or surplus |

Lifecycle: `request → (next block mined) → WAITING → READY → seal within 256 blocks → reveal → FULFILLED`. If nobody seals within 256 blocks (about 13 minutes at 3 s blocks), the request becomes **EXPIRED** and the stake is forfeited.

Reverts: `too early`, `expired`, `no request`, `fee` (underpaid), `cbGas too high`.

## 6. Fees

`bounty = (bountyGas + cbGas) × max(tx.gasprice, minGasPrice)`, `protocol = bounty × protocolBps / 10000`, `fee = bounty + protocol`.
Live parameters: `bountyGas = 120000` and `protocolBps = 10000`, so **fee = 2 × bounty**.

| cbGas | Fee at 25 gwei (≈ KUB) | Fee at 30 gwei (≈ KUB, `eth_gasPrice` on 2026-12-09) |
|---|---|---|
| 150,000 | ≈ 0.0135 | ≈ 0.0162 |
| 200,000 | ≈ 0.016 (the figure on the site) | ≈ 0.0192 |

The bounty pays whoever reveals. The protocol share goes to the Durian treasury. The free path (`request` + `seal` + `reveal`, no callback) costs only gas, about 0.003 KUB. Measured gas: `requestCallback` ≈136k, `seal` ≈48k, `reveal` ≈83k (at cbGas 0). The fee numbers are computed from the formula. `minGasPrice` is 25 gwei (read on-chain 2026-12-09), so the fee follows the wallet's gas price above that: use `feeAndGas()`.

## 7. Testing locally (Hardhat)

You cannot request and reveal in the same block. In tests: deploy `DurianEntropyV21` (or a mock) and your consumer, call `openBox`, then mine at least 2 blocks with `await network.provider.send("hardhat_mine", ["0x2"])`, then `reveal(id)`. Assert on **your own** state or events. To test expiry, mine more than 256 blocks before sealing. `[UNVERIFIED]`: whether redeploying `DurianEntropyV21` locally for tests is allowed under the license.

### Testnet stand-in (testnet only, never on mainnet)

Durian Entropy has no testnet deployment. To test the rest of your game on KUB Testnet, use this honest stand-in
with the same rules (stake taken at request, result from a future blockhash, expiry gives the worst outcome, no
re-roll), then switch to `EntropyConsumerV21` for mainnet. Keep your game logic in one `_onRandomness(id, rng)` so the
switch is one line.

```solidity
// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;

/// TESTNET ONLY. Not Durian, not audited. Replace with EntropyConsumerV21 before deploying to mainnet.
abstract contract TestnetRandomness {
    struct Req { address player; uint64 atBlock; bool done; }
    mapping(uint256 => Req) public reqs;
    uint256 public lastId;

    function _request(address player) internal returns (uint256 id) {
        id = ++lastId;
        reqs[id] = Req(player, uint64(block.number), false);
    }

    /// Anyone can settle (the player's next tx, or a "Reveal" button) from 2 blocks after the request.
    function settle(uint256 id) public {
        Req storage r = reqs[id];
        require(r.player != address(0) && !r.done, "bad id");
        require(block.number > r.atBlock + 1, "too early");
        r.done = true;
        bytes32 h = blockhash(r.atBlock + 1);  // zero after 256 blocks
        uint256 rng = h == bytes32(0) ? 0 : uint256(keccak256(abi.encodePacked(h, id, r.player)));
        _onRandomness(id, rng);                 // map rng == 0 to your lowest tier: expiry never helps the player
    }

    function _onRandomness(uint256 id, uint256 rng) internal virtual;
}
```

## 8. Gotchas

1. **Inherit `EntropyConsumerV21`. Never implement `IEntropyConsumer.onRandomness` yourself.** Anyone can call `requestCallback(seed, yourContract, cb)`. A hand-written callback would then run your mint or payout for an id you never created. The base contract blocks this.
2. **Money games: cap the total value per reveal block.** A block producer can bias one blockhash, which skews every bet that settles on that block. Track `committedAtBlock[block.number + 1] += stake` and require it to stay ≤ a small `perBlockCap`. In `CoinFlipHouseV21` this is an immutable constructor parameter. Choose a real value; do not copy a placeholder.
3. **Fund with `feeAndGas()`, never the exact `fee()`.** The fee is computed from `tx.gasprice` at execution. When a wallet raises the gas price, an exact fee reverts with `"fee"`. Over-fund, and refund the surplus in your consumer.
4. **Take the stake in the same transaction as `_roll`.** A losing player who refuses to settle then gains nothing.
5. **On expiry, forfeit. Never refund and re-roll** (that would let players grind for results).
6. **Never pay out with `.call` inside `_onRandomness`.** Credit `winnings[player]` and add a `claim()` (pull pattern).
7. **The animation is cosmetic.** The only source of truth is the callback / `results(id)`. Read the outcome from your contract's state or event.
8. **Always keep the user fallback.** `entropy.settle()` already includes it. Never rely on the keeper alone.
9. **Self-crank for a smoother experience:** in `openBox()`, call `_tryReveal(lastId)` before starting a new roll, so the next player settles the previous one for free. Reclaim bounties with `claimEntropyBounty()`. See `RandomTierNFTV21.sol`.
10. **Server-sponsored rolls:** if your backend calls `openBox()` for the player (so the player needs no KUB), the backend wallet is `msg.sender`. Store the real player address as a function argument.
11. **KUB Wallet players are smart accounts.** `msg.sender` is the account contract, so refunds with `.call` should work, but `[UNVERIFIED]` this was not tested. Use legacy (type-0) transactions on KUB mainnet. `entropy.settle()`'s fallback asks the player to send seal/reveal transactions, which KUB Wallet can do (only `eth_sendTransaction` is needed). See `kub-wallet-connect.md`.
12. **Don't hammer the RPC while waiting.** `settle()` polls every `pollMs` (default 4 s, up to 45 s). Settle one roll at a time and don't run other fast loops alongside; the public RPC bans IPs that poll too fast (HTTP 403, `error code: 1006`). See `privy-kub.md`, "RPC limits".
13. **Blocks are about 3 s.** Expect about 6–9 s from request to result through the keeper.

## 9. Links

- Site: https://entropy.durianfun.xyz
- Full SDK guide (Markdown): https://entropy.durianfun.xyz/DURIAN-ENTROPY-V2-SDK.md
- SDK files: https://entropy.durianfun.xyz/sdk/EntropyConsumerV21.sol · `/sdk/IEntropyConsumer.sol` · `/sdk/DurianEntropyV21.sol` · `/sdk/EntropyLib.sol` · `/sdk/durian-entropy.js`
- Examples: `/sdk/examples/CoinFlipHouseV21.sol` · `/sdk/examples/RandomTierNFTV21.sol` · `/sdk/examples/RouletteConsumerV21.sol`
- Contract on KubScan: https://www.kubscan.com/address/0xa32236611eC11980B1F15760eB3432f7e25EFdC8?tab=contract
- License: https://entropy.durianfun.xyz/LICENSE
