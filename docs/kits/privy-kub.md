# Privy on KUB Chain: popup-free signing and the EVM version limit

> **For AI coding agents.** Follow this guide to add Privy login (email, Google, passkey, X) with an
> **embedded wallet that signs without a Privy popup** to a web3 game on **KUB Chain mainnet** (chain ID `96`),
> and to compile contracts that the chain will actually accept.

| Fact | KUB Mainnet | KUB Testnet |
|---|---|---|
| Chain ID | `96` (`0x60`) | `25925` (`0x6545`) |
| RPC | `https://rpc.bitkubchain.io` | `https://rpc-testnet.bitkubchain.io` |
| Explorer | `https://www.kubscan.com` | `https://testnet.kubscan.com` |
| Native coin | KUB (18 decimals) | tKUB, free from https://faucet.kubchain.com |
| Fee model | **No EIP-1559** (no `baseFeePerGas`). Send legacy (type 0) txs. | Has EIP-1559 (base fee 30 gwei). Legacy txs still work if `gasPrice` ≥ base fee. |
| Gas price | Read it with `getGasPrice()`. It was 30 gwei on 2026-12-09 (older txs used 25). | 30 gwei on 2026-12-09. **A 25 gwei tx is rejected** (below the base fee). |
| EVM level | **Pre-Shanghai: no `PUSH0`, `MCOPY`, `TLOAD`/`TSTORE`, `BASEFEE`.** Compile with `evmVersion: "istanbul"`. | Accepts PUSH0 and Cancun opcodes. **Still compile with `istanbul`**, or code that works on testnet fails on mainnet. |
| Block time | about 3 s | about 3 s |

The hackathon submission runs on **KUB Mainnet**. Build and test on testnet first, but write code that works on both:
never hard-code the gas price, and never use an opcode mainnet lacks.

> **KUB Wallet users cannot log in through Privy.** KUB Wallet accounts are smart accounts, and Privy's SIWE login
> rejects their ERC-1271 signatures on chain 96 (tested 2026-12-09). Use Privy for email/Google players, and connect
> KUB Wallet separately with `kub-wallet-connect.md` (if both run on one page, give the WalletConnect provider its own
> `customStoragePrefix`, see that kit).

## RPC limits (read before you poll)

The public KUB RPCs sit behind Cloudflare and **ban an IP that sends too many requests**. On 2026-12-09 a normal dev
machine (polling + Hardhat) got banned from both `rpc.bitkubchain.io` and `rpc-testnet.bitkubchain.io`.
At the hackathon many teams share one venue IP, so one noisy app can block everyone.

- **Symptom:** HTTP `403` with the body `error code: 1006` (an IP ban, not a bug in your code).
- **Poll no faster than every 10–15 s.** viem: `createPublicClient({ chain, transport: http(url, { batch: true }), pollingInterval: 12_000 })`.
  wagmi: `createConfig({ ..., pollingInterval: 12_000, transports: { [id]: http(url, { batch: true }) } })`.
  ethers v6: `provider.pollingInterval = 12_000`.
- **Batch reads:** Multicall3 (`0xcA11bde05977b3631167028862bE2a173976CA11`, on mainnet and testnet) or JSON-RPC batches (`http(url, { batch: true })`).
- **Wait for receipts sensibly:** `waitForTransactionReceipt({ hash, pollingInterval: 3_000 })` for the tx you just sent, not tight loops over many.
  Don't refresh balances every frame or every second: refresh after your own txs and on a slow timer.
- **Back off on 403/429:** stop, wait (for example 30 s, then 60 s, 120 s), and show "network busy" instead of retrying in a loop.
- **If you are banned:** mainnet also answered on `https://rpc.kubchain.io` while `rpc.bitkubchain.io` was banned (2026-12-09).
  For testnet there is no second public host; run your own tiny JSON-RPC relay as a serverless function on another
  IP (forward POST bodies to the KUB RPC, reject `admin_`/`debug_`/`personal_` methods, cap batch size). It is a
  stopgap for development, not a way to send more traffic.

---

## 1. Install

```bash
npm install @privy-io/react-auth viem
```

The reference app used `@privy-io/react-auth` **3.51.3** with viem 2.x and React. Pin a version; Privy's config
keys change between majors.

Set up the Privy dashboard (https://dashboard.privy.io):

1. Create an app and copy the **App ID** (it is public and safe in the browser bundle). Never put the
   **App Secret** in frontend code.
2. Turn on the login methods you want (email, Google, passkey, Twitter/X).
3. Add your site's domains (including `http://localhost:5173` or whatever your dev server uses) to the allowed origins.
   The port must match exactly. **If login does nothing and the console shows a `frame-ancestors` CSP error for
   `https://auth.privy.io`**, your origin (usually a drifted dev port, e.g. 5174) is not on the list. Run Vite with
   `--strictPort` so the port never changes, and add your deploy URL before the demo.

```bash
# .env.local
VITE_PRIVY_APP_ID=YOUR_PRIVY_APP_ID
```

---

## 2. Define KUB Chain and mount Privy

```jsx
// src/privy.jsx
import { PrivyProvider } from "@privy-io/react-auth";
import { defineChain } from "viem";

export const KUB_MAINNET = defineChain({
  id: 96,
  name: "KUB Chain",
  nativeCurrency: { name: "KUB", symbol: "KUB", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.bitkubchain.io"] } },
  blockExplorers: { default: { name: "KubScan", url: "https://www.kubscan.com" } },
});

export const KUB_TESTNET = defineChain({
  id: 25925,
  name: "KUB Testnet",
  nativeCurrency: { name: "tKUB", symbol: "tKUB", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc-testnet.bitkubchain.io"] } },
  blockExplorers: { default: { name: "KubScan Testnet", url: "https://testnet.kubscan.com" } },
  testnet: true,
});

// Switch with one env var: VITE_KUB_NETWORK=testnet while you build, mainnet for the submission.
export const KUB = import.meta.env.VITE_KUB_NETWORK === "testnet" ? KUB_TESTNET : KUB_MAINNET;

export function AppPrivy({ children }) {
  return (
    <PrivyProvider
      appId={import.meta.env.VITE_PRIVY_APP_ID}
      config={{
        loginMethods: ["email", "google", "passkey", "twitter"],
        appearance: { theme: "dark", walletChainType: "ethereum-only" },
        embeddedWallets: {
          // Make an embedded wallet on first sign-in.
          ethereum: { createOnLogin: "users-without-wallets" },
          // "Lazy signing": no Privy confirm popup for signatures or transactions.
          // Your game's own UI becomes the only confirmation.
          showWalletUIs: false,
        },
        defaultChain: KUB,
        supportedChains: [KUB],
      }}
    >
      {children}
    </PrivyProvider>
  );
}
```

This config shape (`embeddedWallets.ethereum.createOnLogin`, `embeddedWallets.showWalletUIs: false`,
`defaultChain`, `supportedChains`, `walletChainType: "ethereum-only"`) is taken from a working production
integration on KUB Chain.

---

## 3. Lazy signing: send transactions with no popup

"Lazy signing" here means **the player is never interrupted by a Privy modal**: with `showWalletUIs: false`, Privy's
embedded wallet signs and sends as soon as your code asks. Get its EIP-1193 provider and wrap it in viem.

```jsx
// src/useGameWallet.js
import { usePrivy, useWallets } from "@privy-io/react-auth";
import { createWalletClient, createPublicClient, custom, http } from "viem";
import { KUB } from "./privy.jsx";

export const publicClient = createPublicClient({
  chain: KUB,
  transport: http(undefined, { batch: true }), // batch reads: the public RPC bans noisy IPs
  pollingInterval: 12_000,                     // see "RPC limits"
});

export function useGameWallet() {
  const { ready, authenticated, login, logout } = usePrivy();
  const { wallets } = useWallets();
  const embedded = wallets.find(
    (w) => w.connectorType === "embedded" || String(w.walletClientType || "").startsWith("privy"),
  );

  async function getWalletClient() {
    if (!embedded) throw new Error("Not signed in");
    const provider = await embedded.getEthereumProvider();
    return createWalletClient({ account: embedded.address, chain: KUB, transport: custom(provider) });
  }

  // Every write on KUB: legacy (type 0) tx with the chain's current gas price.
  async function sendTx({ to, data = "0x", value = 0n }) {
    const wallet = await getWalletClient();
    const gas = await publicClient.estimateGas({ account: embedded.address, to, data, value });
    return wallet.sendTransaction({
      to, data, value,
      gas: (gas * 12n) / 10n,                     // +20% headroom
      gasPrice: await publicClient.getGasPrice(), // 30 gwei on 2026-12-09; never hard-code it
      type: "legacy",                             // mainnet has no EIP-1559
    });
  }

  return { ready, authenticated, login, logout, address: embedded?.address, getWalletClient, sendTx };
}
```

Contract calls work the same way, for example `wallet.writeContract({ address, abi, functionName, args, gasPrice: await publicClient.getGasPrice(), type: "legacy" })`.

### Your own confirmation UI is now mandatory

`tougue-wallet-kit.md` keeps `showWalletUIs: true` (a Privy prompt for every tx) because tougue. moves real money in
multisig vaults. For a game, `false` is fine **if** your own UI confirms every value-moving action. Pick one and be
consistent.

With popups off, **your app is the only thing between a click and a signed transaction**. Show what will be
signed (amount, recipient, game action) before calling `sendTx`, and never sign something the player did not
trigger. For tiny in-game actions (moves, score submits) a one-time "Allow this game to act for me" toggle in
your own UI is a reasonable pattern.

### Fund the player (gas money)

An embedded wallet starts empty. Give the player three ways to top it up:

1. Show the address with a copy button and a QR code (`npm install qrcode`, then `QRCode.toDataURL(address)`).
2. On testnet, link the faucet: https://faucet.kubchain.com.
3. "Fund from my browser wallet": one plain transfer from MetaMask or another injected wallet.

```js
// src/fundFromBrowserWallet.js
import { createWalletClient, custom, parseEther } from "viem";
import { KUB } from "./privy.jsx";
import { publicClient } from "./useGameWallet.js";

export async function fundFromBrowserWallet(injectedProvider, embeddedAddress, amount = "0.05") {
  // injectedProvider: an EIP-6963 provider (see kub-wallet-connect.md), or window.ethereum as a last resort
  const ext = createWalletClient({ chain: KUB, transport: custom(injectedProvider) });
  const [from] = await ext.requestAddresses();
  try { await ext.switchChain({ id: KUB.id }); } catch { await ext.addChain({ chain: KUB }); }
  return ext.sendTransaction({
    account: from, to: embeddedAddress, value: parseEther(amount),
    gasPrice: await publicClient.getGasPrice(), type: "legacy",
  });
}
```

`[UNVERIFIED]` Privy's own `useFundWallet` (card/exchange on-ramps) was not tested on chain 96 or 25925.

### Optional: load Privy lazily

The reference app also lazy-loads the whole Privy bundle with `React.lazy(() => import("./PrivyBridge.jsx"))`
and only mounts it when the player taps a login button (or returns from an OAuth redirect, detected by
`privy_oauth_` query params). That keeps first paint fast for players who never log in.

### Headless login (your own login screen)

Privy can run fully headless with these hooks from `@privy-io/react-auth`:

```js
const { sendCode, loginWithCode } = useLoginWithEmail();   // sendCode({ email }), then loginWithCode({ code })
const { initOAuth } = useLoginWithOAuth();                 // initOAuth({ provider: "google" | "twitter" })
const { loginWithPasskey } = useLoginWithPasskey();
const { signupWithPasskey } = useSignupWithPasskey();
const { createWallet } = useCreateWallet();                // fallback if createOnLogin did not make one
```

If `authenticated` is true but no embedded wallet appears after a couple of seconds, call `createWallet()` once.

---

## 4. Smart wallets (ERC-4337) on KUB

The reference integration **does not use Privy smart wallets** on KUB. It is "ethereum-only, no smart
wallets" and stubs out Privy's optional smart-wallet peer packages. In testing, Coinbase Smart Wallet logged
"The configured chains are not supported by Coinbase Smart Wallet: 96".

Privy smart wallets need ERC-4337 infrastructure on the chain: an EntryPoint contract, a bundler and usually
a paymaster. `[UNVERIFIED]` Whether any of these exist for chain 96, and whether Privy's smart-wallet providers
support chain 96, was not confirmed. Any 4337 contracts you deploy yourself must also follow the EVM version
rule below.

**Recommendation for a one-day hackathon:** use the embedded EOA wallet with `showWalletUIs: false`. It gives
popup-free signing without account-abstraction infrastructure. Players need a little KUB for gas (gas price × gas used,
about 0.00063 KUB for a plain transfer at 30 gwei). On testnet, send them tKUB from https://faucet.kubchain.com.

---

## 5. The EVM version limit (no PUSH0)

KUB Chain runs an older instruction set:

- **No `PUSH0`** (Shanghai), **no `MCOPY` / `TLOAD` / `TSTORE`** (Cancun), no `BLOBHASH`/`BLOBBASEFEE`.
- Chain analysis found genesis with `istanbulBlock: 0`, no `berlinBlock`/`londonBlock`, cold-access gas
  matching pre-Berlin, and no `baseFeePerGas` in headers. That is why the workshop calls it Istanbul-level.
  KUB Mainnet rejects `BASEFEE` (London) and `PUSH0` (Shanghai), so use `istanbul`: the compiler then
  refuses `block.basefee` / `block.prevrandao` instead of failing at deploy. **`shanghai` and later do not.**
- **solc ≥ 0.8.20 defaults to `shanghai` and emits `PUSH0`.** Compilation succeeds and CI passes, then the
  **deploy fails on mainnet** with `invalid opcode: opcode 0x5f not defined`.
- **KUB Testnet does not catch this.** Testnet already accepts `PUSH0`, `MCOPY`, `TSTORE` and `BASEFEE` (checked
  2026-12-09), so a Shanghai build deploys fine on testnet and then fails on mainnet. Use `istanbul` from the first compile.
- No `transient` storage variables, so contracts that use them (for example Morpho Vault V2) cannot deploy.
- EIP-170 (24,576-byte runtime limit) is enforced.

### Hardhat

This is a **Hardhat 2** config. `npm install hardhat` now installs Hardhat 3, which needs an ESM project and a
different config shape, so pin Hardhat 2 (tested 2026-12-09: compiles with `evm target: istanbul`):

```bash
npm install --save-dev hardhat@2 @nomicfoundation/hardhat-toolbox@5
```

```js
// hardhat.config.js
require("@nomicfoundation/hardhat-toolbox");

const accounts = process.env.PRIVATE_KEY ? [process.env.PRIVATE_KEY] : []; // env only, never commit

module.exports = {
  solidity: {
    version: "0.8.24",
    settings: {
      optimizer: { enabled: true, runs: 200 },
      evmVersion: "istanbul", // KUB: no PUSH0 / MCOPY / TSTORE. Do not raise it.
    },
  },
  networks: {
    hardhat: {
      hardfork: "istanbul", // match KUB Mainnet: local tests then reject PUSH0 and BASEFEE too
      chains: { 96: { hardforkHistory: { merge: 0 } } }, // needed when forking KUB mainnet
    },
    kubMainnet: { url: "https://rpc.bitkubchain.io", chainId: 96, accounts },
    kubTestnet: { url: "https://rpc-testnet.bitkubchain.io", chainId: 25925, accounts },
    // Hardhat reads eth_gasPrice (30 gwei on both chains on 2026-12-09). Do not pin gasPrice to 25 gwei: testnet rejects it.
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

Deploy and verify (verify on testnet tested 2026-12-09 with hardhat 2 + toolbox 5; mainnet works the same way):

```bash
npx hardhat run scripts/deploy.js --network kubTestnet
npx hardhat verify --network kubTestnet <CONTRACT_ADDRESS> <constructor args...>
```

If your contracts import OpenZeppelin, install `@openzeppelin/contracts@5.0.2`: newer versions use `mcopy`, which
fails to compile under `istanbul` (see `defi-kap20-launchpad.md`).

### Foundry `[UNVERIFIED]` (standard Foundry config, not from the sources)

```toml
# foundry.toml
[profile.default]
solc_version = "0.8.24"
evm_version = "istanbul"
optimizer = true
optimizer_runs = 200
```

### Remix

Open Solidity Compiler, then Advanced Configurations, then set **EVM Version** to `istanbul` before you deploy.

### Check the bytecode before you deploy

The sources use this scanner to find banned opcodes and check the size limit. Run it with `npx hardhat run scripts/kub-compat-check.js`:

```js
// scripts/kub-compat-check.js
const hre = require("hardhat");
const BANNED = { 0x5f: "PUSH0", 0x5c: "TLOAD", 0x5d: "TSTORE", 0x5e: "MCOPY", 0x49: "BLOBHASH", 0x4a: "BLOBBASEFEE" };
const CONTRACTS = ["MyGame"]; // your deployable contract names

function scan(hex) {
  let b = Buffer.from(hex.replace(/^0x/, ""), "hex");
  if (b.length > 2) { // cut the CBOR metadata tail
    const metaLen = b.readUInt16BE(b.length - 2);
    if (metaLen + 2 <= b.length) b = b.subarray(0, b.length - metaLen - 2);
  }
  const found = [];
  for (let i = 0; i < b.length; i++) {
    const op = b[i];
    if (BANNED[op]) found.push(`${BANNED[op]}@${i}`);
    if (op >= 0x60 && op <= 0x7f) i += op - 0x5f; // skip PUSH1..PUSH32 data
  }
  return found;
}

(async () => {
  await hre.run("compile", { quiet: true });
  let bad = false;
  for (const name of CONTRACTS) {
    const a = await hre.artifacts.readArtifact(name);
    const size = (a.deployedBytecode.length - 2) / 2;
    const banned = [...scan(a.deployedBytecode), ...scan(a.bytecode)];
    console.log(name, { size, eip170: size <= 24576, banned: banned.slice(0, 3) });
    if (size > 24576 || banned.length) bad = true;
  }
  process.exit(bad ? 1 : 0);
})();
```

---

## 6. Gotchas checklist

- **Legacy transactions only.** Send `type: "legacy"` with `gasPrice: await publicClient.getGasPrice()`. Do not send
  `maxFeePerGas` / `maxPriorityFeePerGas`. Do not hard-code 25 gwei: testnet's base fee is 30 gwei and rejects it.
- **Testnet first, mainnet for the demo.** Switch chains with one env var (section 2). Contract addresses from other
  kits (KKUB, KUBLERX, Durian Entropy) are **mainnet-only**; they have no code on testnet.
- **KUB Wallet + Privy:** Privy SIWE login fails for KUB Wallet (smart-account ERC-1271 signatures). Connect KUB Wallet
  through `kub-wallet-connect.md` instead, and keep its WalletConnect storage separate with `customStoragePrefix`.
- **Check the chain before every send.** viem's `sendTransaction` checks the wallet's `eth_chainId` against `chain.id`. Keep `chain: KUB` on the wallet client.
- **CSP:** if your site sets a Content-Security-Policy, add `https://auth.privy.io` to `frame-src`.
- **RPC 403s:** some server-side clients (Python `urllib`) are refused by Cloudflare outright, and heavy use gets
  your IP banned (`403` + `error code: 1006`). See "RPC limits" at the top: poll every 10–15 s, batch, back off.
  `https://rpc.kubchain.io` also serves mainnet; `rpc-testnet.kubchain.io` did not resolve.
- **Key export:** the only Privy screen you may want to keep is key export. The private key must never pass through your code.
- **KKUB → KUB unwrap is KYC-gated** (Bitkub KYC level ≥ 2). A contract's `WETH9.withdraw`-style unwrap of KKUB
  reverts. Design game payouts in KUB or in a token, not "unwrap KKUB in the contract".
- **Wallet errors:** turn Privy errors into one short sentence in your UI. Do not show raw stack traces.
- **Network name:** in public copy the chain is branded **"KUB Network (chain ID 96)"**. "Bitkub Chain" is the legacy name.

## Links

- Privy docs: https://docs.privy.io
- Privy dashboard: https://dashboard.privy.io
- KubScan: https://www.kubscan.com (Blockscout v2 API at `https://www.kubscan.com/api/v2/...`)
- Official Bitkub contracts: https://github.com/bitkub-blockchain/bkc-official-contracts
- viem `defineChain`: https://viem.sh/docs/chains/introduction
