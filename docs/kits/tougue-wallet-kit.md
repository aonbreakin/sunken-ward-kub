# Multi-wallet Connect (wagmi + WalletConnect + Privy) on KUB Chain

_Pattern from the Tougue app._

> **Status: not a public package.** There is no npm package, public repo or hosted SDK for this kit.
> What exists is the private wallet module (`apps/web/src/wallet`) inside the tougue. app (https://tougue.xyz,
> multisig Vaults on KUB Chain), plus a private UI kit. **You cannot `npm install` it.** This guide describes the
> pattern it uses, so you can rebuild the same thing in your own dApp with public packages (wagmi + viem +
> WalletConnect). Code below is copied or trimmed from that module; anything not checked is marked `[UNVERIFIED]`.

## For the AI agent: what to build

A React/Next.js "Connect wallet" flow for **KUB Chain mainnet (chain ID 96)** that:

1. Lists browser-extension wallets found through **EIP-6963** (MetaMask, OKX Wallet, Rabby, plus any other wallet that announces itself).
2. Optionally adds **WalletConnect v2** rows (KUB Wallet mobile app, generic WalletConnect QR).
3. Detects being opened **inside KUB Wallet's in-app dApp browser** on a phone and connects to its injected provider.
4. Sends **legacy (type 0) transactions only** with an explicit `gasPrice` (KUB Chain has no EIP-1559).

## Install

Versions are the ones pinned in the tougue. app (the pins are known to work together; newer versions may also work).

```sh
npm install wagmi@3.7.7 viem@2.57.3 @tanstack/react-query@5.104.1
# Optional, only if you want WalletConnect rows (KUB Wallet app, QR):
npm install @walletconnect/ethereum-provider@2.25.0 qrcode.react@4.2.0
```

tougue. does **not** use RainbowKit, Reown AppKit or wagmi's built-in `walletConnect()` connector (see Gotchas).

## 1. KUB Chain definition (copied from source)

```ts
// chains.ts
import { defineChain, type Chain } from "viem";

export const kubMainnet: Chain = defineChain({
  id: 96,
  name: "KUB Mainnet",
  nativeCurrency: { name: "KUB Coin", symbol: "KUB", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc.bitkubchain.io"] } },
  blockExplorers: { default: { name: "KUB Scan", url: "https://www.kubscan.com" } },
  contracts: { multicall3: { address: "0xcA11bde05977b3631167028862bE2a173976CA11" } },
  fees: { baseFeeMultiplier: 1 },
});

// Testnet, if you need it:
export const kubTestnet: Chain = defineChain({
  id: 25925,
  name: "KUB Testnet",
  nativeCurrency: { name: "KUB Coin", symbol: "tKUB", decimals: 18 },
  rpcUrls: { default: { http: ["https://rpc-testnet.bitkubchain.io"] } },
  blockExplorers: { default: { name: "KUB Scan Testnet", url: "https://testnet.kubscan.com" } },
  testnet: true,
  fees: { baseFeeMultiplier: 1 },
});
```

A second mainnet RPC, `https://rpc.kubchain.io`, answered with chain id 96 on 2026-12-09.

**Testnet first:** add `kubTestnet` to `chains` and `transports` in section 2 while you build, and switch the hard-coded
`96` in sections 4–5 to a constant. On 2026-12-09 testnet already had EIP-1559 with a 30 gwei base fee: legacy txs still
work, but only with `gasPrice` ≥ 30 gwei, which is why section 5 reads the gas price instead of hard-coding it.
Testnet also accepts `PUSH0`, so it will not catch a contract compiled for the wrong EVM version (use `istanbul`).

## 2. wagmi config (trimmed from source)

The real file adds custom connectors with impostor checks; this minimal version keeps the same settings.

```ts
// wagmi-config.ts
import { createConfig, createStorage, http, injected } from "wagmi";
import { kubMainnet } from "./chains";

export const wagmiConfig = createConfig({
  chains: [kubMainnet],
  connectors: [injected({ shimDisconnect: true })],
  transports: { [kubMainnet.id]: http("https://rpc.bitkubchain.io", { batch: true }) },
  pollingInterval: 12_000,              // the public RPC bans IPs that poll too fast (403 "error code: 1006")
  storage: createStorage({ storage: typeof window !== "undefined" ? window.localStorage : undefined, key: "my-app.wagmi" }),
  ssr: true,                            // Next.js: defer localStorage + EIP-6963 setup to mount
  multiInjectedProviderDiscovery: true, // one connector per EIP-6963 wallet (id = rdns)
});
```

tougue. wraps `localStorage` in try/catch (private mode can throw). Do the same.

## 3. Provider (trimmed from source)

```tsx
"use client";
import { type ReactNode, useState } from "react";
import { WagmiProvider } from "wagmi";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { wagmiConfig } from "./wagmi-config";

export function WalletProvider({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={wagmiConfig} reconnectOnMount>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </WagmiProvider>
  );
}
```

## 4. Connect button (minimal sketch) `[UNVERIFIED]`

tougue.'s own picker (`wallet-picker.tsx`) is app-specific. This sketch uses standard wagmi v3 hooks and has not
been run against wagmi 3.7.7 for this guide.

```tsx
"use client";
import { useConnect, useConnection, useConnectors, useDisconnect, useSwitchChain } from "wagmi";

export function ConnectWallet() {
  const { address, chainId, status } = useConnection(); // chainId = the wallet's REAL chain
  const connectors = useConnectors();
  const { connect } = useConnect();
  const { disconnect } = useDisconnect();
  const { switchChain } = useSwitchChain();

  if (status === "connected") {
    return (
      <div>
        {address}
        {chainId !== 96 && <button onClick={() => switchChain({ chainId: 96 })}>Switch to KUB Chain</button>}
        <button onClick={() => disconnect()}>Disconnect</button>
      </div>
    );
  }
  return (
    <ul>
      {connectors.map((c) => (
        <li key={c.uid}>
          <button onClick={() => connect({ connector: c, chainId: 96 })}>{c.name}</button>
        </li>
      ))}
    </ul>
  );
}
```

## 5. Sending a transaction on KUB (rule from source)

Always send a legacy transaction with explicit `gas` and `gasPrice`:

```ts
// [UNVERIFIED] sketch; tougue. uses its own sendLegacyTx wrapper around viem
import { getGasPrice, sendTransaction } from "wagmi/actions";
const gasPrice = await getGasPrice(wagmiConfig, { chainId: 96 });
await sendTransaction(wagmiConfig, { chainId: 96, to, data, value, gas, gasPrice, type: "legacy" });
```

tougue. re-reads `connector.getChainId()` right before every send and refuses if it is not 96.

## 6. Optional: WalletConnect v2 (KUB Wallet app, QR)

Init options copied from tougue.'s `walletconnect/load.ts` (the only file that imports the SDK, loaded lazily on click):

```ts
import { EthereumProvider } from "@walletconnect/ethereum-provider";

const provider = await EthereumProvider.init({
  projectId: "YOUR_PROJECT_ID",          // from WalletConnect/Reown Cloud; build-time env var
  optionalChains: [96],                  // KUB first; enforce eip155:96 on the approved session yourself
  optionalMethods: ["eth_sendTransaction", "eth_signTypedData_v4", "wallet_switchEthereumChain"],
  optionalEvents: ["chainChanged", "accountsChanged"],
  rpcMap: { 96: "https://rpc.bitkubchain.io" }, // so no reads go to rpc.walletconnect.org
  customStoragePrefix: "kubwallet",      // keep WalletConnect storage apart from Privy's (see Gotchas)
  metadata: { name: "My Game", description: "…", url: "https://YOUR_DOMAIN", icons: ["https://YOUR_DOMAIN/icon.png"] },
  showQrModal: false,      // you draw the QR yourself (qrcode.react); Reown AppKit is never loaded
  disableProviderPing: true,
  telemetryEnabled: false,
});
provider.on("display_uri", (uri: string) => { /* show QR or open a wallet link */ });
await provider.connect();
```

You then wrap this provider in a wagmi `createConnector` (tougue. writes its own; `[UNVERIFIED]` whether wagmi's
`walletConnect()` connector with `showQrModal: false` behaves the same — tougue. avoided it because it initialises
the SDK on every page load).

Wallet links built from a validated `wc:` v2 URI (always `encodeURIComponent(uri)`):

| Wallet | How tougue. opens it |
|---|---|
| KUB Wallet (mobile) | `kubwallet://wc?uri=<uri>`, then after 1.5 s if still in front `https://applink.kubwallet.com/wc?uri=<uri>` |
| Any other WC wallet | QR code of the `wc:` URI |

KUB Wallet store pages: App Store `https://apps.apple.com/th/app/kub-wallet/id6444399387`, Google Play
`https://play.google.com/store/apps/details?id=com.bbt.bitkubnext`.

## Supported wallets (in the tougue. app)

| Wallet | How | Notes |
|---|---|---|
| OKX Wallet | EIP-6963 rdns `com.okex.wallet`, legacy global fallback | Picker order: OKX → Rabby → MetaMask |
| Rabby Wallet | EIP-6963 rdns `io.rabby` | |
| MetaMask | EIP-6963 rdns `io.metamask`, `io.metamask.flask` | |
| Any other EIP-6963 wallet | wagmi's per-rdns connector | Shown as "Detected · <rdns>", name sanitized |
| Unknown `window.ethereum` (no EIP-6963) | injected | Shown as "Browser wallet" (e.g. Trust, TokenPocket in-app) |
| KUB Wallet (in-app browser on phone) | injected, detected by UA token / rdns / flags | Only row shown when detected |
| KUB Wallet (mobile app) | WalletConnect v2 | Needs a WalletConnect project ID. Mainnet only: the session had no `eip155:25925` on 2026-12-09 |
| Generic WalletConnect | WalletConnect v2 QR | |
| Google / email | Privy embedded wallet (`@privy-io/react-auth` 3.47.0) | Needs a Privy app ID; optional |

The public tougue.xyz pages currently advertise "MetaMask, OKX Wallet, Rabby, or Google / email sign-in (Privy
embedded wallet)". WalletConnect and KUB Wallet rows appear only in builds with a WalletConnect
project ID `[UNVERIFIED whether enabled in production]`.

## Gotchas

- **Legacy transactions only.** KUB Chain has no EIP-1559. Send `type: "legacy"` (`'0x0'`) with explicit `gas` and `gasPrice`; never `maxFeePerGas`/`maxPriorityFeePerGas` or an accessList.
- **Privy embedded wallet defaults a missing `type` to EIP-1559 and drops `gasPrice`.** Always pass the legacy type through Privy. tougue. keeps Privy `embeddedWallets.showWalletUIs: true` so every transaction gets a Privy confirmation, because it moves real money in vaults. **For a game, `privy-kub.md`'s `showWalletUIs: false` is fine if your own UI confirms every value-moving action.**
- **KUB Wallet accounts are smart accounts.** Over WalletConnect, `eth_sendTransaction` works. Message signatures are ERC-1271 (`ecrecover` gives a random address) and Privy SIWE login rejects them (tested 2026-12-09). Don't route KUB Wallet through Privy login; build the game so it needs only transactions. Details in `kub-wallet-connect.md`.
- **Privy and WalletConnect on one page:** Privy runs its own WalletConnect core. Without a separate `customStoragePrefix` on your `EthereumProvider`, KUB Wallet approves a request but the reply never reaches your dApp.
- **Use the wallet's real chain.** In wagmi v3 read `useConnection().chainId`; do not use `useChainId()` (that is the config's chain, not the wallet's).
- **Call `switchChain` only from a click handler.** Add-chain failures come back wrapped; show a generic "rejected or failed".
- **Many wallets impersonate MetaMask** (`isMetaMask: true`, including KUB Wallet's in-app provider and Rabby's "MetaMask mode"). Identify wallets by EIP-6963 `rdns`, not by flags. Wallet identity is a UX hint, never a security check.
- **Do not render wallet-announced names/icons blindly.** tougue. only shows `data:image/*` icons ≤ 100 kB and rejects names that contain "metamask", "okx", "rabby", "kub", "walletconnect", "privy" (including look-alike characters).
- **WalletConnect pairing URIs are single-use on phones.** Hand a URI to the KUB Wallet app at most once; after the user returns, wait ~8 s for the approval (iOS suspends the relay socket), then start a fresh pairing. Otherwise users see "QR Code Already Used".
- **KUB Wallet on mobile:** use WalletConnect as the primary connection. Per the official docs, KUB Wallet's in-app browser also injects an EIP-6963 provider (`rdns === "com.kubwallet"`), so support both paths.
- **Public RPC rate limits:** too many requests get your IP banned (HTTP 403, body `error code: 1006`), and at the venue everyone shares one IP. Poll every 10–15 s, batch reads with Multicall3, and back off on 403/429. Details in `privy-kub.md`, "RPC limits".
- **CSP**: WalletConnect needs `connect-src wss://relay.walletconnect.org` and `frame-src https://verify.walletconnect.org`.
- **Lazy-load WalletConnect** (dynamic import on click) so it does not ship in the first bundle or reconnect on every page load.
- **Never ask users for private keys or seed phrases.** Every transaction is signed in the user's wallet.
- The WalletConnect project ID and Privy app ID are public build-time values, but use your **own** (`YOUR_PROJECT_ID`, `YOUR_PRIVY_APP_ID`).

## Links

- tougue. app: https://tougue.xyz
- tougue. integration guide (Markdown, for agents; Vault/multisig, not wallet kit): https://tougue.xyz/tougue-integration.md
- tougue. developer docs: https://tougue.xyz/docs/
- KUB Scan explorer: https://www.kubscan.com
- KUB RPC: https://rpc.bitkubchain.io
- wagmi docs: https://wagmi.sh — EIP-6963: https://eips.ethereum.org/EIPS/eip-6963
