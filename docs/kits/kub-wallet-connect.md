# KUB Wallet: connect your dApp (WalletConnect v2 + EIP-6963)

> **For AI coding agents.** Follow this guide to let players connect the **KUB Wallet** mobile app to a web game on **KUB Chain mainnet (chain ID 96)**. Copy the code blocks as they are. Ask the human for anything marked `YOUR_...`.

KUB Wallet is the official wallet for KUB Chain, run by Bitkub Blockchain Technology. Players sign in with a phone number, email or social account, and there is no seed phrase. It runs on iOS and Android only. **Every KUB Wallet account is a smart account (account abstraction).** To your app it still looks like a normal EIP-1193 provider.

Your app can reach KUB Wallet in two ways. After the connection is made, both work the same way:

| Path | When | How |
|---|---|---|
| **EIP-6963 injected provider** | The page is open inside a KUB Wallet in-app browser, or a KUB Wallet provider is injected | Listen for `eip6963:announceProvider` and match `info.rdns === "com.kubwallet"` |
| **WalletConnect v2** | A normal desktop or mobile browser (the usual case at a hackathon) | Show a QR code on desktop or a deep link on mobile. The player approves in the KUB Wallet app |

Recommended logic: **try EIP-6963 first, then fall back to WalletConnect.**

> **Design your game around transactions, not message signatures.** Tested with a real KUB Wallet on 2026-12-09:
> - `eth_sendTransaction` works and is the safest path. Identify the player by the connected address and record
>   actions on-chain.
> - KUB Wallet does return `personal_sign` signatures, but they are **smart-account (ERC-1271) signatures**:
>   `ecrecover` gives a different, meaningless address every time. Only an on-chain `isValidSignature` check on
>   **chain 96** validates them (viem `publicClient.verifyMessage` does this).
> - **Privy's SIWE login rejects KUB Wallet signatures** ("Invalid SIWE message and/or signature"), and so will any
>   backend that only uses `ecrecover`. Do not build "Sign in with KUB Wallet" on Privy.
> - If a sign request is approved in the app but the dApp never gets a reply, another library (for example Privy)
>   is sharing the WalletConnect core. Give your provider its own `customStoragePrefix` (section 3).
> - **KUB Wallet does not offer KUB Testnet over WalletConnect.** The approved session listed `eip155:96`, `1`, `56`,
>   `42161` and `8453`, not `25925`. Test your game on testnet with MetaMask (or another EIP-6963 wallet), then test
>   the KUB Wallet path on mainnet with small amounts.

There is no separate "KUB Wallet SDK" npm package. You use the standard WalletConnect / Reown packages (`@walletconnect/ethereum-provider`, or `wagmi`'s `walletConnect` connector).

---

## 1. Network parameters

| | KUB Mainnet | KUB Testnet |
|---|---|---|
| Chain ID | `96` (`0x60`) | `25925` (`0x6545`) |
| RPC | `https://rpc.bitkubchain.io` (also `https://rpc.kubchain.io`) | `https://rpc-testnet.bitkubchain.io` |
| Currency | KUB (18 decimals) | tKUB (faucet: https://faucet.kubchain.com) |
| Gas | legacy only, `eth_gasPrice` 30 gwei on 2026-12-09 | EIP-1559 live, base fee 30 gwei: a legacy tx needs `gasPrice` ≥ 30 gwei |
| KUB Wallet over WalletConnect | yes | **no** (not in the approved session on 2026-12-09) |
| Explorer | `https://kubscan.com` | `https://testnet.kubscan.com` |
| WalletConnect CAIP-2 | `eip155:96` | `eip155:25925` |

Note: the official docs list the testnet RPC as `https://rpc-testnet.kubchain.io`, but that name did not resolve on 2026-12-02 or 2026-12-09. `rpc-testnet.bitkubchain.io` worked.

Recent `viem` versions include the chains as `bitkub` / `bitkubTestnet` in `viem/chains` (their explorer links point to the old `bkcscan.com` name). `defineChain` (shown below) works with every version.

## 2. Setup

1. Create a free project at **https://cloud.reown.com** (formerly WalletConnect Cloud) and copy its **Project ID**.
2. In the Reown dashboard, add every origin you serve from to the project's **allowed domains**, for example `http://localhost:3000` and `https://your-game.vercel.app`. A domain that is not on the list causes failed or untrusted pairings.
3. Put the ID in an env var. Never hard-code it in a committed file:
   ```bash
   # .env.local
   NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID=YOUR_PROJECT_ID
   ```
4. Install one of the following:
   ```bash
   # Option A: framework-free
   npm install @walletconnect/ethereum-provider ethers
   # Option B: React + wagmi
   npm install wagmi viem @tanstack/react-query
   ```

## 3. Minimal code, Option A: framework-free (vanilla TS / any game engine on the web)

```ts
// kub-wallet.ts
import { EthereumProvider } from "@walletconnect/ethereum-provider";
import { BrowserProvider } from "ethers";

// One network object, used everywhere below. Swap to KUB_TESTNET while you build with MetaMask
// (KUB Wallet itself only connects on mainnet).
const KUB_MAINNET = { id: 96, hex: "0x60", name: "KUB Mainnet", symbol: "KUB",
  rpc: "https://rpc.bitkubchain.io", explorer: "https://www.kubscan.com" };
const KUB_TESTNET = { id: 25925, hex: "0x6545", name: "KUB Testnet", symbol: "tKUB",
  rpc: "https://rpc-testnet.bitkubchain.io", explorer: "https://testnet.kubscan.com" };
export const NET = KUB_MAINNET;
const KUB_WALLET_RDNS = "com.kubwallet";

export interface EIP1193Provider {
  request(args: { method: string; params?: unknown[] }): Promise<unknown>;
  on(event: string, listener: (...args: any[]) => void): void;
  removeListener(event: string, listener: (...args: any[]) => void): void;
}

// 1) EIP-6963: is KUB Wallet injected in this page?
export function getInjectedKubWallet(timeoutMs = 1000): Promise<EIP1193Provider | null> {
  if (typeof window === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    const handler = (e: Event) => {
      const d = (e as CustomEvent).detail;
      if (d?.info?.rdns === KUB_WALLET_RDNS) {
        clearTimeout(timer);
        window.removeEventListener("eip6963:announceProvider", handler);
        resolve(d.provider);
      }
    };
    const timer = setTimeout(() => {
      window.removeEventListener("eip6963:announceProvider", handler);
      resolve(null);
    }, timeoutMs);
    window.addEventListener("eip6963:announceProvider", handler); // add the listener FIRST
    window.dispatchEvent(new Event("eip6963:requestProvider"));     // THEN ask wallets to announce
  });
}

// 2) WalletConnect v2 fallback (QR on desktop, deep link on mobile)
export async function connectWalletConnect(): Promise<EIP1193Provider> {
  const provider = await EthereumProvider.init({
    projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID!, // YOUR_PROJECT_ID
    chains: [NET.id],
    showQrModal: true,                       // built-in Reown QR modal
    rpcMap: { [NET.id]: NET.rpc },           // reads go to the public RPC, not the wallet
    customStoragePrefix: "kubwallet",        // own storage: required if Privy or another WalletConnect lib is on the page
    metadata: {
      name: "My KUB Game",
      description: "AI Arcade game on KUB Chain",
      url: window.location.origin,           // must be an allowed domain in Reown Cloud
      icons: [`${window.location.origin}/icon-512.png`],
    },
  });
  // init() restores a saved session. Only pair again when none exists or it has expired.
  const s = provider.session;
  if (!s || s.expiry * 1000 < Date.now()) await provider.connect();
  return provider as unknown as EIP1193Provider;
}

// 3) One entry point
export async function connectKubWallet() {
  const raw = (await getInjectedKubWallet()) ?? (await connectWalletConnect());
  const [address] = (await raw.request({ method: "eth_requestAccounts" })) as string[];

  // Make sure the wallet is on the right KUB network
  const chainId = (await raw.request({ method: "eth_chainId" })) as string;
  if (parseInt(chainId, 16) !== NET.id) {
    try {
      await raw.request({ method: "wallet_switchEthereumChain", params: [{ chainId: NET.hex }] });
    } catch (err: any) {
      if (err?.code === 4902) {
        await raw.request({
          method: "wallet_addEthereumChain",
          params: [{
            chainId: NET.hex, chainName: NET.name,
            nativeCurrency: { name: NET.symbol, symbol: NET.symbol, decimals: 18 },
            rpcUrls: [NET.rpc], blockExplorerUrls: [NET.explorer],
          }],
        });
      } else throw err;
    }
  }

  raw.on("accountsChanged", (a: string[]) => { if (a.length === 0) location.reload(); });
  raw.on("chainChanged", () => location.reload());
  raw.on("disconnect", () => location.reload());

  const signer = await new BrowserProvider(raw as any).getSigner();
  return { raw, signer, address };
}
```

A contract call made with ethers v6:

```ts
import { Contract } from "ethers";
const { signer } = await connectKubWallet();
const game = new Contract(GAME_ADDRESS, GAME_ABI, signer);
const { gasPrice } = await signer.provider.getFeeData();
const tx = await game.play({ type: 0, gasPrice });   // legacy tx with the current gas price, see Gotchas
await tx.wait();                           // the player confirms in KUB Wallet; code 4001 = player declined
```

## 4. Minimal code, Option B: React + wagmi

```ts
// wagmi.ts
import { http, createConfig } from "wagmi";
import { walletConnect } from "wagmi/connectors";
import { defineChain } from "viem";

export const kubMainnet = defineChain({
  id: 96,
  name: "KUB Mainnet",
  nativeCurrency: { name: "KUB", symbol: "KUB", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.bitkubchain.io"] } },
  blockExplorers: { default: { name: "KubScan", url: "https://kubscan.com" } },
});

export const config = createConfig({
  chains: [kubMainnet],
  // multiInjectedProviderDiscovery is true by default, so an injected KUB Wallet appears as connector id "com.kubwallet"
  connectors: [
    walletConnect({
      projectId: process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID!, // YOUR_PROJECT_ID
      metadata: {
        name: "My KUB Game",
        description: "AI Arcade game on KUB Chain",
        url: "https://your-game.example",
        icons: ["https://your-game.example/icon-512.png"],
      },
      showQrModal: true,
    }),
  ],
  transports: { [kubMainnet.id]: http(undefined, { batch: true }) },
  pollingInterval: 12_000, // the public RPC bans IPs that poll too fast
});
```

```tsx
// ConnectButton.tsx (wrap the app in <WagmiProvider config={config}><QueryClientProvider client={qc}>)
import { useConnect } from "wagmi";

export function ConnectKubWallet() {
  const { connectors, connect } = useConnect();
  const injected = connectors.find((c) => c.id === "com.kubwallet");
  const wc = connectors.find((c) => c.id === "walletConnect");
  return (
    <button onClick={() => connect({ connector: injected ?? wc!, chainId: 96 })}>
      Connect KUB Wallet
    </button>
  );
}
```

Write call (legacy tx):

```ts
import { usePublicClient, useWriteContract } from "wagmi";
const publicClient = usePublicClient();
const { writeContractAsync } = useWriteContract();
// inside a click handler:
const gasPrice = await publicClient!.getGasPrice(); // never hard-code it
await writeContractAsync({ address: GAME_ADDRESS, abi: gameAbi, functionName: "play", type: "legacy", gasPrice });
```

For testnet, add a second `defineChain` with id `25925` and RPC `https://rpc-testnet.bitkubchain.io` to `chains` and `transports`.
The KUB Wallet button only works on mainnet; on testnet use an injected wallet such as MetaMask.

## 5. Fewer approvals (every KUB Wallet tx is a trip to the phone)

With an external wallet, each transaction means: switch to the app, approve, switch back. Design for few of them:

- **Batch results.** Let the player play several rounds off-chain and submit them in one call
  (for example `settleRuns(runs, wins)` every 5 runs) instead of one tx per round. Validate the batch in the contract.
- **Skip approve + transferFrom for your own token.** If your game contract mints the reward token, give it a
  game-only `burnFrom` (see `defi-kap20-launchpad.md`, A3b), so spending tokens in the game is one tx, not two.
- **One tx in flight at a time.** Keep a small queue: send the next tx only after the previous one is mined (avoids
  nonce clashes), update the UI optimistically, and roll it back if the tx fails or the player declines (`4001`).
- **Value-moving actions get their own clear button** ("Post score (0.01 KUB)"), so the wallet prompt never surprises the player.
- Players who sign in with Privy (`privy-kub.md`) can use the same queue with no popups at all.

## 6. Gotchas (read these before you debug)

1. **Use legacy (type-0) transactions on KUB mainnet.** Mainnet blocks have **no `baseFeePerGas`** (checked 2026-12-09), but the RPC still answers `eth_maxPriorityFeePerGas`, which can lead a library or wallet to build EIP-1559 (type-2) transactions that get rejected. Pass `type: 0` (ethers) or `type: "legacy"` (viem/wagmi) with `gasPrice` read from the chain. **Do not hard-code 25 gwei:** `eth_gasPrice` was 30 gwei on both chains on 2026-12-09, and testnet (which already has the "Zurich" fork with EIP-1559, base fee 30 gwei) rejects a 25 gwei tx.
2. **Compile contracts with `evmVersion: "istanbul"`.** KUB mainnet rejects `PUSH0`, `MCOPY`, `TSTORE` and `BASEFEE` (checked 2026-12-09), so the default solc ≥0.8.20 output fails with `invalid opcode: opcode 0x5f not defined`. **Testnet accepts all of them**, so a testnet deploy does not prove the mainnet deploy will work.
3. **Smart accounts mean signatures are ERC-1271.** KUB Wallet returns a 65-byte smart-account signature; `ecrecover` gives a random address. Verify with viem's `publicClient.verifyMessage({ address, message, signature })` on a **chain-96** client, which calls the account's `isValidSignature`. Privy SIWE login rejects these signatures. Prefer a design that needs only `eth_sendTransaction` (see the box at the top).
4. **The player's address is a contract (AA account).** `msg.sender` is the smart-account address. Do not add `require(tx.origin == msg.sender)` "no contracts" checks, because they block KUB Wallet users.
5. **Using Privy (or any other WalletConnect library) on the same page? Add `customStoragePrefix`** to `EthereumProvider.init`. Without it the provider silently reuses the other library's WalletConnect core: KUB Wallet shows and approves the request, but the reply never reaches your dApp. Also always set `rpcMap` (vanilla) or `transports` (wagmi): without them, reads before connecting fail or get routed through the wallet or Reown's RPC.
5b. **Public RPC rate limits.** Heavy polling gets your IP banned: HTTP `403` with body `error code: 1006`. At the venue everyone shares one IP. Poll every 10–15 s (`pollingInterval: 12_000` in wagmi/viem), batch reads (Multicall3 or `http(url, { batch: true })`), and back off on 403/429. Mainnet fallback: `https://rpc.kubchain.io`. Full list in `privy-kub.md`, "RPC limits".
6. **Stale pairing ("QR scans but nothing happens" / "QR Code Already Used").** Call `provider.disconnect()`, clear the `wc@2*` keys from storage, re-init, and show a fresh QR. A WalletConnect URI can be used only once.
7. **Mobile return trip.** Phone flow: tap Connect, the KUB Wallet app opens, the player approves, then switches back to the browser manually. iOS suspends the relay socket while the browser is in the background, so wait a few seconds after the page becomes visible before showing a new QR. Every transaction needs another switch to the app. Keep the number of required transactions low (batch actions, or use a server for non-value moves).
8. **Deep links (custom QR UI only, for `showQrModal: false`).** Native `kubwallet://wc?uri=<encodeURIComponent(wcUri)>`, universal `https://applink.kubwallet.com/wc?uri=<...>`. Only put a validated `wc:...@2?...` URI into these links. The KUB Wallet WalletConnect explorer listing ID is `014d1c4aaa277b04791ac27433485d1440a6aabbcb6b8228719ed1574eac4472` and lists `eip155:1`, `eip155:25925` and `eip155:96`. Both come from a working integration (2026-10-09), not from the official docs.
9. **In-app browser `[UNVERIFIED]`.** Use WalletConnect as the primary connection. Per the official docs, KUB Wallet's in-app browser also injects an EIP-6963 provider, so support both paths.
10. **Identify KUB Wallet by `rdns === "com.kubwallet"`.** Never match by name or `window.ethereum`, because some wallets set `isMetaMask` too.
11. **Error code `4001` means the player declined.** Show a friendly message, not a crash screen.
12. **CSP.** If you set a Content-Security-Policy, allow `connect-src wss://relay.walletconnect.org` and `frame-src https://verify.walletconnect.org`. With the built-in modal (`showQrModal: true`) Reown also loads extra assets, so test the deployed build.
13. **Players need KUB for gas.** The KUB Wallet in-app gas fee schedule (https://kubwallet.com/gas-fee) covers in-wallet transfers only. Your dApp's transactions cost normal KUB gas (a plain transfer is about 0.00063 KUB at 30 gwei). On testnet, use free tKUB from https://faucet.kubchain.com.
14. **Unity games:** use **Reown AppKit for Unity** (https://docs.reown.com/appkit/unity, https://github.com/reown-com/reown-dotnet) with the same Project ID and chain `eip155:96`. `[UNVERIFIED]`: not tested against KUB Wallet.

## 7. Checklist

- [ ] `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` set, and the deploy origin plus localhost added to allowed domains in Reown Cloud
- [ ] Chain 96 in `chains` and in `rpcMap` / `transports`
- [ ] EIP-6963 listener for `com.kubwallet`, with WalletConnect as the fallback
- [ ] Switch-chain flow (`4902` → `wallet_addEthereumChain`)
- [ ] `accountsChanged` / `chainChanged` / `disconnect` handled
- [ ] All writes sent as legacy tx, contracts built with `evmVersion: istanbul`
- [ ] Signature checks use ERC-1271-aware verification (or, better, no message signing at all)
- [ ] `customStoragePrefix` set if Privy or another WalletConnect library is on the same page
- [ ] Tested on testnet with MetaMask, then the KUB Wallet path on mainnet (KUB Wallet has no testnet over WalletConnect)

## 8. Links

- KUB Wallet integration docs (official): https://bitkub-blockchain.gitbook.io/kub-wallet/kub-wallet-integration/integrating-kub-wallet
  - WalletConnect v2: `.../integrating-kub-wallet/walletconnect-v2`
  - EIP-6963: `.../integrating-kub-wallet/eip-6963-injected-provider`
  - Using the provider / troubleshooting: `.../integrating-kub-wallet/using-the-provider`
  - Machine-readable index: https://bitkub-blockchain.gitbook.io/kub-wallet/llms.txt
  - Docs MCP server: https://bitkub-blockchain.gitbook.io/kub-wallet/~gitbook/mcp
- KUB Chain docs: https://docs.kubchain.com (MCP: `https://docs.kubchain.com/~gitbook/mcp`)
- Reown Cloud (Project ID): https://cloud.reown.com
- WalletConnect docs: https://docs.walletconnect.network/
- Testnet faucet: https://faucet.kubchain.com
- App: https://kubwallet.com · iOS https://apps.apple.com/th/app/kub-wallet/id6444399387 · Android https://play.google.com/store/apps/details?id=com.bbt.bitkubnext
