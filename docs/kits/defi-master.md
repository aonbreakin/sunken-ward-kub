# DeFi Master: Wrap, Swap, Liquidity และการเปิดเหรียญบน KUB Chain

> **สำหรับ AI coding agent และผู้เข้าร่วม Hackathon** คู่มือรวม DeFi บน KUB Mainnet (chainId 96) ในไฟล์เดียว:
> แปลง KUB ↔ KKUB, swap บน **KUBLERX** และ **Junoswap**, เพิ่มสภาพคล่อง, และ **เปิดเหรียญ** (token ของเกม + pool, **Durian.fun**, **Junoswap Launchpad**, tougue. Launch)
> โค้ดตัวอย่างใช้ ethers v6 · ตรวจกับ mainnet ผ่าน `eth_getCode` / `eth_call` เมื่อ 11 ธ.ค. 2026 (ไม่ได้ส่ง tx จริง) สิ่งที่ยังยืนยันไม่ได้ติดป้าย `[UNVERIFIED]`
> คู่มือเดิม `kublerx-swap.md` และ `defi-kap20-launchpad.md` ยังเปิดได้ (ส่วน Hardhat / สร้าง token / NFT อยู่ใน `defi-kap20-launchpad.md`)

**อยากกดใช้เองก่อนเขียนโค้ด?** KUBLERX https://www.kublerx.com · Junoswap https://junoswap.trade · Durian.fun https://durianfun.xyz · tougue. Launch https://launch.tougue.xyz

## สารบัญ: อยากทำอะไร ไปหัวข้อไหน

| อยากทำ | หัวข้อ |
| --- | --- |
| แปลง KUB → KKUB / KKUB → KUB | 2, 3, 4 |
| ตั้งค่า tx ให้ผ่านบน KUB (gas, legacy) | 5 |
| เช็คราคาและ swap บน KUBLERX | 6, 7 |
| swap บน Junoswap | 8 |
| เพิ่มสภาพคล่อง (LP) | 9 |
| เปิดเหรียญของเกม (เลือกทาง) | 10 |
| ใช้ USDT ในเกม | 7B, 12 |
| ข้อผิดพลาดที่เจอบ่อย | 13 |

---

## 1. เครือข่ายและ Contract

| | Mainnet | Testnet |
| --- | --- | --- |
| Chain ID | `96` | `25925` |
| RPC | `https://rpc.bitkubchain.io` | `https://rpc-testnet.bitkubchain.io` |
| Explorer | https://www.kubscan.com | https://testnet.kubscan.com |
| Native coin | KUB (18 decimals) | tKUB ฟรีที่ https://faucet.kubchain.com |

งานที่ส่งต้องอยู่บน **Mainnet** ทุก address ในหัวข้อนี้ **ใช้ได้เฉพาะ mainnet** (บน testnet ไม่มี code) ยกเว้น Multicall3 และชุด testnet ท้ายหัวข้อ

### Token หลัก

| Token | Address | Decimals | หมายเหตุ |
| --- | --- | --- | --- |
| KKUB (Wrapped KUB) | `0x67eBD850304c70d983B2d1b93ea79c7CD6c3F6b5` | 18 | ทุก pool ใช้ KKUB แทน KUB |
| USDT (Bridged Tether USD) | `0x21CdC3706B8C7B1836Df0E533Dd884069521350B` | **6** | ดูกับดัก approve ในหัวข้อ 7B มี token อื่นชื่อ USDT บน KubScan ด้วย ให้ใช้ address นี้ (ตัวที่มีสภาพคล่อง) |
| kUSDT (Bitkub peg) | `0x7d984C24d2499D840eB3b7016077164e15E5faA6` | 18 | คนละตัวกับ USDT |

### KKUB

| Contract | Address | ใช้ทำอะไร |
| --- | --- | --- |
| KKUB | `0x67eBD850304c70d983B2d1b93ea79c7CD6c3F6b5` | Wrap ด้วย `deposit()` |
| KKUB Unwrapper | `0xff76DD8086428EBC4Ed1b14B0e56E95eDc46a315` | Unwrap KKUB → KUB (ใครก็ใช้ได้, verified บน KubScan) |

### KUBLERX (fork ของ Uniswap V3, callback ชื่อ `kublerxSwapCallback`)

| Contract | Address |
| --- | --- |
| V3 Factory | `0xD679d310008A2595B8d3DeB83bb93EB23F9b0942` |
| SwapRouter (มี `deadline` ใน struct) | `0x6A37687F06780ee8B1b8634b7f7c053cCc58672a` |
| QuoterV2 | `0x63661462C66f13eD121f394Dc57726c1c33672de` |
| Position Manager (NFT) | `0xA8fa5d2774f850Fba2bC572e38b1dB340233e837` |
| Pool KKUB/USDT 0.05% | `0x7b7c3eF4dD11B2C994E5d93468F1E9586713bF0B` |

หน้าเว็บ kublerx.com เองใช้ SwapRouter อีกตัว `0xA6E95481dF6bf7FE8a75EC7A886CC287dD9DB569` (ABI เดียวกัน, `factory()` / `WETH9()` ชี้ KUBLERX Factory / KKUB) ใช้ตัวไหนก็ได้ โค้ดในคู่มือนี้ทดสอบกับ `0x6A37…`

### Junoswap

Junoswap เป็น Uniswap V3 แบบมาตรฐาน (callback `uniswapV3SwapCallback`) แต่ router เป็น **SwapRouter02** (ไม่มี `deadline` ใน struct) ต่างจาก KUBLERX address มาจากหน้าเว็บ junoswap.trade และ verified บน KubScan

| Contract | Address |
| --- | --- |
| V3 Factory | `0x090C6E5fF29251B1eF9EC31605Bdd13351eA316C` |
| SwapRouter02 (ไม่มี `deadline` ใน struct) | `0x3F7582E36843FF79F173c7DC19f517832496f2D8` |
| QuoterV2 | `0xCB0c6E78519f6B4c1b9623e602E831dEf0f5ff7f` |
| Position Manager (NFT) | `0xb6b76870549893c6b59e7e979f254d0f9cca4cc9` |
| Launchpad (`BondingCurveJunoswap`) | `0x65F6EC30A9E70822721585f6Bba15c40c2F8ab4e` |

### Launchpad (เปิดเหรียญ)

| Launchpad | Contract | สถานะ |
| --- | --- | --- |
| Durian.fun V5 Factory | `0xE3861e300043d8c20A927340cbA6379D0BECb793` | ตัวปัจจุบัน, verified บน KubScan |
| Durian.fun V4.6.7 Factory (รุ่นเก่า) | `0x0480017E51dC813a0fad8aA73EAb2f8476ac0e8F` | ยังทำงาน แต่หน้าเว็บใช้ V5 แล้ว อย่าใช้ตัวนี้ |
| tougue. Launch | `0xf241dc5f05A711E4b53Bc436BC95f699b0391381` | ยังทำงาน, **ไม่ verified** |
| Junoswap Launchpad | `0x65F6EC30A9E70822721585f6Bba15c40c2F8ab4e` | ยังทำงาน, verified บน KubScan (คนใช้น้อย tx ล่าสุด ต.ค. 2026) |

### อื่น ๆ

| Contract | Address |
| --- | --- |
| Multicall3 (มีทั้ง mainnet และ testnet) | `0xcA11bde05977b3631167028862bE2a173976CA11` |

### KUB Testnet: KUBLERX ชุดแยก

ชุดที่หน้าเว็บ kublerx.com ใช้กับ chain 25925 (อ่านจาก config ในหน้าเว็บ และเช็ค `factory()` / `WETH9()` แล้ว 11 ธ.ค. 2026):

| Contract (testnet) | Address |
| --- | --- |
| KublerxV3Factory | `0xBeF5727a0B7e1F4EA92b876A7b053E11105A8e2f` |
| SwapRouter (มี `deadline` ใน struct) | `0xC40D6c0655bb11187B5791d26D3A2a38428322cb` |
| KKUB testnet (wrapped token ที่ Router นี้ใช้) | `0x1de8A5c87d421f53eE4ae398cc766e62E88e9518` |
| Position Manager (NFT) | `0x7e29a3a4c23D1E321793DCa643533384ac8a713E` |
| QuoterV2 | `0xED05F8a96c7d35f2Ff64761905Fe816d2bCd247d` |

- **testnet มี wrapped KUB 2 ตัว:** Router `0xC40D…` wrap KUB เป็น **KKUB testnet `0x1de8…`** ส่วน Position Manager `0x7e29…` และ QuoterV2 `0xED05…` ใช้ **WKUB `0x1458609c960aeaba1f41e4a34d4240da19a5a36b`** สร้าง pool ด้วย token ตัวไหน ก็ต้อง swap/quote ด้วยตัวนั้น ถ้าไม่แน่ใจให้ทดสอบเป็นคู่ token ERC-20 ของเกมเอง
- QuoterV2 `0xED05…` ไม่อยู่ใน config ของหน้าเว็บ แต่มี code และชี้ Factory เดียวกัน
- KKUB testnet `0x1de8…` มี `kycsLevel()` = 1 เหมือน mainnet จึงคาดว่า unwrap ตรง ๆ ต้องผ่าน KYC เช่นกัน `[UNVERIFIED]` (ยังไม่ได้จำลอง `withdraw`) ส่วน WKUB `0x1458…` เป็น WETH9 ธรรมดา (unwrap ได้)
- **ไม่มี pool WKUB/USDT บน testnet** ถ้าจะทดสอบ swap ให้ deploy token ของเกมเอง แล้วสร้าง pool WKUB/token ผ่าน Position Manager (หัวข้อ 9)
- ไม่มี Unwrapper, Durian.fun และ tougue. บน testnet ส่วน **Junoswap และ Junoswap Launchpad มีชุด testnet** (หัวข้อ 8)
- **กับดัก testnet → mainnet:** WKUB `0x1458…` และ tKKUB (Junoswap) บน testnet เป็น wrapped token ธรรมดา (`withdraw()` ไม่ติด KYC) ดังนั้น `unwrapWETH9` และ `withdraw()` ตรง ๆ **ใช้ได้บนชุดนั้นบน testnet แต่ revert บน mainnet** ให้เขียน flow แบบ mainnet (หัวข้อ 4 และ 7C) ตั้งแต่แรก

## 2. KUB กับ KKUB ต่างกันยังไง

KUB เป็น native coin (เหมือน ETH) ส่วน KKUB คือ KUB ที่ห่อเป็น token (เหมือน WETH) อัตรา 1:1 เสมอ Pool บน KUBLERX และ Junoswap เทรดด้วย **KKUB** ไม่ใช่ KUB โดยตรง

```
KUB   --KKUB.deposit()-->  KKUB  --swap-->  Token
Token --swap-->            KKUB  --Unwrapper.withdraw()-->  KUB
```

> **ห้ามเรียก `KKUB.withdraw()` ตรง ๆ** KKUB ยอมให้ withdraw เฉพาะ address ที่มี Bitkub KYC level มากกว่า `KKUB.kycsLevel()` (ตอนนี้ = 1 จึงต้อง ≥ 2) wallet และ contract ทั่วไปเป็น level 0 จะ revert ด้วย `"only kyc address registered with phone number can withdraw"`
> ให้ใช้ **Unwrapper** แทน Unwrapper เป็น contract ที่ลงทะเบียน KYC level 2 ไว้แล้ว **ใครก็ใช้ได้ ทั้ง EOA และ contract** (router ของ aggregator บน KUB ก็ใช้ตัวนี้)

## 3. Wrap KUB → KKUB

เรียก `deposit()` พร้อมส่ง KUB เป็น `value` จะได้ KKUB จำนวนเท่ากันทันที ไม่ติด KYC

```js
const kkub = new Contract(KKUB, ["function deposit() payable"], signer);
await (await kkub.deposit({ value: parseEther("1"), ...(await legacy()) })).wait(); // 1 KUB → 1 KKUB, legacy() อยู่ในหัวข้อ 5
```

- จาก wallet ปกติ โอน KUB เข้า address ของ KKUB ตรง ๆ ก็ได้ผลเหมือนกัน (`receive()` เรียก `deposit()`)
- **จาก smart contract ให้เรียก `KKUB.deposit{value: x}()` ตรง ๆ** อย่าใช้ `transfer()` / `send()` เพราะให้ gas แค่ 2,300 ไม่พอให้ `deposit()` เขียน storage
- ถ้าจะ swap KUB → token เลย ไม่ต้อง wrap เอง ส่ง KUB เข้า Router ได้ (หัวข้อ 7A)

## 4. Unwrap KKUB → KUB

1. `KKUB.approve(UNWRAPPER, amount)` อนุญาตให้ Unwrapper ดึง KKUB
2. `UNWRAPPER.withdraw(amount)` Unwrapper แปลงแล้วส่ง KUB กลับให้ผู้เรียก

```js
const kkub = new Contract(KKUB, ["function approve(address,uint256) returns (bool)"], signer);
const unwrapper = new Contract(UNWRAPPER, ["function withdraw(uint256 amount)"], signer);
const amount = parseEther("1");
const gas = await legacy();
await (await kkub.approve(UNWRAPPER, amount, gas)).wait();
await unwrapper.withdraw.staticCall(amount); // จำลองก่อน ถ้า revert จะรู้ตรงนี้ ไม่เสีย gas
await (await unwrapper.withdraw(amount, gas)).wait(); // 1 KKUB → 1 KUB
```

โค้ด Unwrapper (verified บน KubScan, ไม่มี owner, ไม่มีค่าธรรมเนียม):

```solidity
function withdraw(uint256 _amount) external {
    kkub.transferFrom(msg.sender, address(this), _amount);
    kkub.withdraw(_amount);
    payable(msg.sender).transfer(address(this).balance); // ส่งด้วย transfer() = gas 2,300
}
```

- **ถ้าผู้เรียกเป็น smart contract** `receive()` ของ contract ต้องว่าง (ทำงานเกิน 2,300 gas ไม่ได้) และให้นับยอดจากส่วนต่าง balance ก่อน/หลัง เพราะ Unwrapper ส่ง `address(this).balance` ทั้งหมด ไม่ใช่ `_amount`
- **KUB Wallet เป็น smart account (proxy)** ยืนยันด้วย `eth_call` จาก address KUB Wallet จริง (11 ธ.ค. 2026): `Unwrapper.withdraw` และ `sell` ของ Junoswap Launchpad **revert** (ส่ง KUB ด้วย `transfer()` 2,300 gas) ส่วน `swapExactTokensForKub` ของ Durian.fun V5 ผ่าน (ส่งด้วย gas 50,000) ให้เกมจ่ายผู้เล่น KUB Wallet เป็น KKUB หรือ token แทน KUB และ `staticCall` จาก address ผู้เล่นเสมอ
- Unwrapper เป็นทางเดียวที่ unwrap ได้โดยไม่ต้อง KYC ถ้าวันหนึ่งใช้ไม่ได้ ผู้เล่นยังถือ KKUB ได้ ออกแบบเกมให้รับ/จ่าย KKUB เป็นทางสำรองเสมอ

## 5. ตั้งค่า tx ให้ผ่านบน KUB Mainnet

- mainnet **ไม่รองรับ EIP-1559** (block ไม่มี `baseFeePerGas`) ส่ง tx แบบ legacy `type: 0` และอ่าน `gasPrice` จาก chain ทุกครั้ง (11 ธ.ค. 2026 = 30 gwei) อย่า hard-code
- บาง wallet (เช่น Privy, OKX) เห็นว่า `eth_maxPriorityFeePerGas` ตอบกลับมา แล้วสร้าง tx type 2 เอง ใส่ `type: 0` และ `gasPrice` ให้ชัดทุก write
- compile contract ด้วย `evmVersion: "istanbul"`, solc 0.8.24, OpenZeppelin 5.0.2 (ห้าม PUSH0 / MCOPY / TSTORE / BASEFEE)

```js
import { JsonRpcProvider, BrowserProvider, Wallet, Contract, parseEther, parseUnits, formatUnits, solidityPacked, ZeroAddress } from "ethers";
const provider = new JsonRpcProvider("https://rpc.bitkubchain.io", 96, { staticNetwork: true });
// frontend: const signer = await new BrowserProvider(window.ethereum).getSigner();
// backend:  const signer = new Wallet(process.env.PRIVATE_KEY, provider); // key จาก env เท่านั้น ห้าม commit
const me = await signer.getAddress();
const KKUB = "0x67eBD850304c70d983B2d1b93ea79c7CD6c3F6b5", USDT = "0x21CdC3706B8C7B1836Df0E533Dd884069521350B";
const UNWRAPPER = "0xff76DD8086428EBC4Ed1b14B0e56E95eDc46a315";
const FACTORY = "0xD679d310008A2595B8d3DeB83bb93EB23F9b0942", ROUTER = "0x6A37687F06780ee8B1b8634b7f7c053cCc58672a", QUOTER = "0x63661462C66f13eD121f394Dc57726c1c33672de";
// ใช้กับทุก write: { ...(await legacy()) }
async function legacy() {
  const { gasPrice } = await provider.getFeeData(); // ตรวจ 11 ธ.ค.: ได้ 30 gwei, maxFeePerGas = null
  return { type: 0, gasPrice };
}
```

> ตัวแปร `provider`, `signer`, `me`, address ข้างบน, `legacy()`, `quoter` (หัวข้อ 6) และ `router` (หัวข้อ 7) ใช้ร่วมกันทุกหัวข้อ โค้ดแต่ละกล่องประกาศ `const` ชื่อซ้ำกัน (`amountIn`, `deadline`, `quotedOut`, `args`, `rc`, `token` ...) ถ้ารวมไว้ไฟล์เดียวให้ครอบแต่ละกล่องด้วย `{ ... }` หรือเปลี่ยนชื่อ

## 6. เช็คราคาบน KUBLERX

### หา Pool

fee tier: `100` (0.01%), `500` (0.05%), `3000` (0.3%), `10000` (1%) ได้ `0x000…0` แปลว่าไม่มี pool ที่ fee นั้น มี pool ไม่ได้แปลว่ามีสภาพคล่อง ให้ quote ทุก tier (ตอนตรวจ KKUB/USDT มี pool ครบ 4 tier แต่มีแค่ **500** ที่ quote ได้ อีก 3 tier revert ด้วย `Unexpected error`)

```js
const factory = new Contract(FACTORY, ["function getPool(address,address,uint24) view returns (address)"], provider);
for (const fee of [100, 500, 3000, 10000]) console.log(fee, await factory.getPool(KKUB, USDT, fee));
```

### Quote ด้วย QuoterV2

QuoterV2 จำลองการ swap เรียกด้วย `staticCall` (ไม่เสีย gas) และใช้ address ของ KKUB แทน KUB เสมอ

```js
const quoter = new Contract(QUOTER, [
  "function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160,uint32,uint256)",
  "function quoteExactInput(bytes path,uint256 amountIn) returns (uint256 amountOut,uint160[],uint32[],uint256)",
], provider);
const [quotedOut] = await quoter.quoteExactInputSingle.staticCall({
  tokenIn: KKUB, tokenOut: USDT, amountIn: parseEther("1"), fee: 500, sqrtPriceLimitX96: 0,
});
console.log(formatUnits(quotedOut, 6), "USDT"); // 11 ธ.ค. 2026: 1 KUB ≈ 0.443 USDT
```

## 7. Swap บน KUBLERX

SwapRouter ของ KUBLERX เป็นรุ่น **SwapRouter ตัวแรก** (`deadline` อยู่ใน struct, selector `0x414bf389`) ไม่ใช่ SwapRouter02 และ pool ของ KUBLERX ใช้ callback `kublerxSwapCallback` **router ของ Uniswap / Junoswap ทั่วไปจึงเทรด pool KUBLERX ไม่ได้** ต้องใช้ Router ของ KUBLERX ตั้ง `amountOutMinimum` จาก quote ลบ slippage เสมอ อย่าใส่ 0 บน mainnet

```js
const router = new Contract(ROUTER, [
  "function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 deadline,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns (uint256)",
  "function exactInput((bytes path,address recipient,uint256 deadline,uint256 amountIn,uint256 amountOutMinimum)) payable returns (uint256)",
], signer);
const deadline = Math.floor(Date.now() / 1000) + 600; // 10 นาที
```

### A. KUB → Token (ส่ง KUB ไปได้เลย)

ใส่ `tokenIn: KKUB` แล้วส่ง KUB เป็น `value` Router wrap ให้เอง ไม่ต้อง approve

```js
const amountIn = parseEther("1");
const [quotedOut] = await quoter.quoteExactInputSingle.staticCall({ tokenIn: KKUB, tokenOut: USDT, amountIn, fee: 500, sqrtPriceLimitX96: 0 });
const params = { tokenIn: KKUB, tokenOut: USDT, fee: 500, recipient: me, deadline,
  amountIn, amountOutMinimum: quotedOut * 995n / 1000n, sqrtPriceLimitX96: 0 }; // slippage 0.5%
await router.exactInputSingle.staticCall(params, { value: amountIn });
await (await router.exactInputSingle(params, { value: amountIn, ...(await legacy()) })).wait();
```

### B. Token → Token (เช่น USDT → KKUB)

approve ให้ Router ก่อน แล้วเรียกแบบเดียวกันโดยไม่ส่ง `value`

> **กับดัก USDT:** USDT บน KUB เป็น contract แบบ Tether รุ่นเก่า
> 1. `approve` จะ **revert ถ้า allowance เดิมไม่ใช่ 0** และจะ approve ค่าใหม่ที่ไม่ใช่ 0 ให้ `approve(spender, 0)` ก่อน แล้วค่อย approve จำนวนจริง
> 2. `approve` / `transfer` / `transferFrom` **ไม่คืนค่า bool** ใน ethers ให้ใช้ ABI ที่ไม่มี `returns (bool)` ใน Solidity ให้ใช้ `SafeERC20` (`forceApprove`, `safeTransfer`, `safeTransferFrom`)

```js
const usdt = new Contract(USDT, [
  "function allowance(address,address) view returns (uint256)",
  "function approve(address,uint256)", // ไม่มี returns: USDT ไม่คืนค่า
], signer);
const amountIn = parseUnits("1", 6); // USDT มี 6 decimals
const gas = await legacy();
const current = await usdt.allowance(me, ROUTER);
if (current < amountIn) {
  if (current > 0n) await (await usdt.approve(ROUTER, 0, gas)).wait(); // reset เป็น 0 ก่อน
  await (await usdt.approve(ROUTER, amountIn, gas)).wait();
}
const [quotedOut] = await quoter.quoteExactInputSingle.staticCall({ tokenIn: USDT, tokenOut: KKUB, amountIn, fee: 500, sqrtPriceLimitX96: 0 });
await (await router.exactInputSingle({ tokenIn: USDT, tokenOut: KKUB, fee: 500, recipient: me, deadline,
  amountIn, amountOutMinimum: quotedOut * 995n / 1000n, sqrtPriceLimitX96: 0 }, gas)).wait();
```

KKUB ไม่มีกับดักนี้ (approve ทับได้ปกติ)

### C. Token → KUB

swap เป็น KKUB โดยตั้ง `recipient` เป็น wallet ตัวเอง แล้ว unwrap ผ่าน Unwrapper (หัวข้อ 4) รวม 2 tx (+ approve)

> **อย่าใช้ `unwrapWETH9` ของ Router** แบบ Uniswap ปกติ (`multicall([exactInputSingle(recipient = router), unwrapWETH9])`) บน mainnet จะ revert เพราะ Router ไม่ได้ KYC กับ KKUB (บน testnet ผ่าน ซึ่งหลอกให้คิดว่าใช้ได้)

### D. Multi-hop (เช่น USDT → KKUB → token ของเกม)

เข้ารหัส path เป็น `token, fee, token, fee, token` แล้วใช้ `exactInput` (quote ด้วย `quoteExactInput` path เดียวกัน) เช็คก่อนว่ามี pool `KKUB/GAME_TOKEN` ที่ fee นั้นจริง

```js
const path = solidityPacked(["address", "uint24", "address", "uint24", "address"], [USDT, 500, KKUB, 3000, GAME_TOKEN]); // GAME_TOKEN = address ของเหรียญเกม (ตัวอย่างที่มี pool 0.3% จริง: PUDDING 0x4805EdB26a5358F8fDE3801bEDd76286759171E8)
const amountIn = parseUnits("1", 6);
const [quoted] = await quoter.quoteExactInput.staticCall(path, amountIn);
await (await router.exactInput({ path, recipient: me, deadline, amountIn, amountOutMinimum: quoted * 99n / 100n }, await legacy())).wait();
```

## 8. Swap บน Junoswap

Junoswap ใช้ **SwapRouter02**: struct ของ `exactInputSingle` **ไม่มี `deadline`** (selector `0x04e45aaf`) ใส่ deadline ผ่าน `multicall(uint256 deadline, bytes[] data)` แทน fee tier ครบ 4 tier (100/500/3000/10000) เหรียญที่ graduate จาก Junoswap Launchpad จะอยู่ใน pool `token/KKUB` fee **10000 (1%)** และ **ไม่มี pool KKUB/USDT บน Junoswap** (มีแต่ KKUB/kUSDT) ใช้ KUBLERX สำหรับ USDT

```js
const TOKEN = "0x3Bc50F3A9F9C6a74830Da1567DC7FeaE5d53A80E"; // HEE (ตัวอย่าง) เปลี่ยนเป็นเหรียญที่ต้องการ
const J_ROUTER = "0x3F7582E36843FF79F173c7DC19f517832496f2D8";
const J_QUOTER = "0xCB0c6E78519f6B4c1b9623e602E831dEf0f5ff7f";
const jQuoter = new Contract(J_QUOTER, [
  "function quoteExactInputSingle((address tokenIn,address tokenOut,uint256 amountIn,uint24 fee,uint160 sqrtPriceLimitX96)) returns (uint256 amountOut,uint160,uint32,uint256)",
], provider);
const jRouter = new Contract(J_ROUTER, [
  "function exactInputSingle((address tokenIn,address tokenOut,uint24 fee,address recipient,uint256 amountIn,uint256 amountOutMinimum,uint160 sqrtPriceLimitX96)) payable returns (uint256)",
  "function multicall(uint256 deadline,bytes[] data) payable returns (bytes[])",
], signer);

// KUB → token (ส่ง KUB เป็น value, router wrap เป็น KKUB ให้)
const amountIn = parseEther("1");
const [out] = await jQuoter.quoteExactInputSingle.staticCall({ tokenIn: KKUB, tokenOut: TOKEN, amountIn, fee: 10000, sqrtPriceLimitX96: 0 });
const call = jRouter.interface.encodeFunctionData("exactInputSingle", [{
  tokenIn: KKUB, tokenOut: TOKEN, fee: 10000, recipient: me, amountIn, amountOutMinimum: out * 99n / 100n, sqrtPriceLimitX96: 0,
}]);
const deadline = Math.floor(Date.now() / 1000) + 600;
await jRouter.multicall.staticCall(deadline, [call], { value: amountIn });
await (await jRouter.multicall(deadline, [call], { value: amountIn, ...(await legacy()) })).wait();
```

- ตรวจแล้ว: quote 1 KUB → HEE (`0x3Bc50F3A9F9C6a74830Da1567DC7FeaE5d53A80E`, pool 1%) และ `multicall.staticCall` ผ่านจริงด้วย `eth_call` (11 ธ.ค. 2026) ยังไม่ได้ส่ง tx จริง ให้ `staticCall` ก่อนเสมอ
- **Token → token:** approve token ให้ `J_ROUTER` ก่อน แล้วเรียกแบบเดียวกันโดยไม่ส่ง `value`
- **Token → KUB:** swap เป็น KKUB โดยตั้ง `recipient: me` แล้ว unwrap ผ่าน **Unwrapper** (หัวข้อ 4) **อย่าใช้ `unwrapWETH9` ของ Junoswap Router** เพราะ router มี KYC level 0 (ตรวจแล้ว) `KKUB.withdraw` จะ revert บน mainnet เหมือน KUBLERX
- router ของ Junoswap ใช้กับ pool KUBLERX ไม่ได้ และกลับกัน ใช้ router ให้ตรงกับ DEX ของ pool เสมอ
- **Junoswap testnet** มีชุดแยก (มี code จริง): Factory `0xCBd41F872FD46964bD4Be4d72a8bEBA9D656565b`, SwapRouter02 `0x3C5514335dc4E2B0D9e1cc98ddE219c50173c5Be`, QuoterV2 `0x3F64C4Dfd224a102A4d705193a7c40899Cf21fFe`, Position Manager `0x690f45C21744eCC4ac0D897ACAC920889c3cFa4b`, wrapped native (tKKUB) `0x700D3ba307E1256e509eD3E45D6f9dff441d6907`, Launchpad `0x22Cf23cd7799C3A24D53191C8514Dd7E42fEF790` (จาก config ในหน้าเว็บ junoswap.trade สำหรับ chain 25925 ตรวจ 11 ธ.ค. 2026)

## 9. เพิ่มสภาพคล่อง (Liquidity)

**ง่ายที่สุด: ใช้แอป** KUBLERX https://www.kublerx.com → Pool หรือ Junoswap https://junoswap.trade → เชื่อม wallet → เลือกคู่ (เช่น KKUB กับ token ของเกม), fee tier และช่วงราคา → approve แล้วยืนยัน จะได้ NFT ของตำแหน่งสภาพคล่อง

**ผ่านโค้ด** ใช้ Position Manager ของ DEX นั้น (KUBLERX `0xA8fa5d2774f850Fba2bC572e38b1dB340233e837`, Junoswap `0xb6b76870549893c6b59e7e979f254d0f9cca4cc9`) ตาม flow ของ Uniswap V3 `NonfungiblePositionManager`:

```js
const npm = new Contract(NPM, [
  "function createAndInitializePoolIfNecessary(address token0,address token1,uint24 fee,uint160 sqrtPriceX96) payable returns (address pool)",
  "function mint((address token0,address token1,uint24 fee,int24 tickLower,int24 tickUpper,uint256 amount0Desired,uint256 amount1Desired,uint256 amount0Min,uint256 amount1Min,address recipient,uint256 deadline)) payable returns (uint256 tokenId,uint128 liquidity,uint256 amount0,uint256 amount1)",
], signer);
// token0 ต้องเป็น address ที่น้อยกว่า (เรียงตามตัวเลข) ของสองตัว
// 1) approve token ทั้งสองฝั่งให้ NPM  2) createAndInitializePoolIfNecessary (ถ้ายังไม่มี pool)  3) mint
// ทุก call: staticCall ก่อน แล้วค่อยส่งจริงพร้อม await legacy()
```

ยืนยันแล้วว่า `WETH9()` = KKUB และ `factory()` ของ Position Manager ชี้ถูกตัว (ทั้ง KUBLERX และ Junoswap) และ `createAndInitializePoolIfNecessary` / `mint` ผ่านด้วย `eth_call` (11 ธ.ค. 2026, ถ้า token0/token1 สลับกันจะ revert) แต่ยังไม่ได้ส่ง tx จริง ให้ `staticCall` ก่อนเสมอ

- tick ต้องหารด้วย tick spacing ลงตัว: 1 / 10 / 60 / 200 สำหรับ fee 100 / 500 / 3000 / 10000
- `sqrtPriceX96 = sqrt(price) * 2^96` โดย price = จำนวน token1 ต่อ 1 token0 (หน่วยเล็กสุด รวม decimals แล้ว)
- **protocol fee ของ KUBLERX ตั้งแยกทีละ pool** โดยเจ้าของ factory: pool KKUB/USDT ตั้งไว้ `feeProtocol` = 68 (เก็บ 1/4 ของค่าธรรมเนียม LP) ส่วน pool ใหม่ (รวม pool จาก launchpad) ตอนตรวจเป็น 0 แต่เปิดได้ทุกเมื่อ อ่าน `slot0().feeProtocol` ของ pool ตัวเองก่อนคำนวณรายได้ LP
- pool ใหม่ที่สภาพคล่องน้อย ราคาขยับแรง และ bot ซื้อได้ทันทีที่เปิด ใส่เงินน้อย ๆ สำหรับเดโม
- **อย่าใช้ full range ถ้าอยากให้ถอนฝั่ง KKUB ได้หมด:** pool เล็กแบบ full range ขายเหรียญทั้งหมดกลับยังได้ KKUB คืนแค่ราว 50% (บทเรียนจาก Durian.fun) ใช้ช่วงราคาที่มีพื้นล่าง (bounded floor) แทน

## 10. เปิดเหรียญของเกม: เลือกทางไหนดี

| ทาง | ค่าใช้จ่าย (นอกจาก gas) | ได้อะไร | เหมาะกับ |
| --- | --- | --- | --- |
| **A. Deploy token เอง** (+ pool ถ้าอยากให้เทรด) | 0 | คุม supply / mint / burn ได้เต็มที่ ใช้เป็นเหรียญรางวัลในเกมได้ | เกมส่วนใหญ่ (แนะนำ) |
| **B. Durian.fun V5** | 0.1 KUB | เหรียญ 1B + bonding curve เทรดด้วย KUB ได้ทันที ครบ 4,400 KUB แล้วย้ายไป pool KUBLERX อัตโนมัติ | อยากได้ meme coin ที่คนซื้อขายได้ใน 1 tx |
| **C. Junoswap Launchpad** | 0.1 KUB | เหรียญ 1B + bonding curve เทรดด้วย KUB เมื่อถึงเกณฑ์ต้องมีคนเรียก `graduate()` แล้วย้ายไป pool Junoswap 1% (LP ถูกเผา) | อยากอยู่บน Junoswap / ระบบนิเวศ Junoswap |
| **D. tougue. Launch** | 1 wei + เงินซื้อแรก (ถ้ามี) | เหรียญ + pool KUBLERX 0.3% ทันที LP ล็อกถาวร ค่า fee ของ pool ไปที่ผู้รับที่ตั้งไว้ (ตัวอย่างจริง: เหรียญ Pudding) | อยากได้ pool บน KUBLERX ทันที ไม่ผ่าน curve |

ข้อควรรู้ร่วมกันทุกทาง:
- Durian.fun และ tougue. อยู่บน **mainnet เท่านั้น** ฝึกบน testnet ด้วยทาง A หรือ Junoswap Launchpad ชุด testnet
- ใครก็ตั้งชื่อ/symbol ซ้ำได้ **ให้อ้างเหรียญด้วย address เสมอ** ห้ามใช้ symbol
- อ่าน address ของเหรียญใหม่จาก **event ใน receipt** หลัง tx สำเร็จ อย่าเดาล่วงหน้า
- create tx ใช้ gas หลายล้าน (Durian.fun ราว 4M, tougue. ราว 6.6M) ตั้ง gasLimit ให้พอ
- เหรียญจาก launchpad เป็น ERC-20 ธรรมดา 18 decimals เกมรับ/จ่ายได้เหมือน token ทั่วไป แต่ **เกม mint เพิ่มไม่ได้** ถ้าเกมต้อง mint รางวัล ใช้ทาง A

### A. Deploy token ของเกมเอง

ใช้ OpenZeppelin `ERC20` (5.0.2) แบบ supply คงที่ หรือแบบให้ contract เกม mint ได้ตัวเดียว ตัวอย่างเต็ม (Hardhat config, `GameToken`, `RewardToken`, NFT, deploy + verify) อยู่ใน **`defi-kap20-launchpad.md` Part A**

- ห้ามใส่ภาษี (fee-on-transfer) หรือ rebasing: DEX และ aggregator จะคำนวณผิด
- อยากให้เทรดได้: สร้าง pool `KKUB/token` บน KUBLERX หรือ Junoswap ตามหัวข้อ 9

### B. Durian.fun V5 (bonding curve → KUBLERX)

ตรวจ on-chain แล้ว: `CREATE_COST()` = 0.1 KUB, `graduationKub()` = 4,400 KUB, ค่าธรรมเนียม curve 1.167% ต่อการซื้อ/ขาย (treasury 1% + creator 0.067% + referral 0.1%), supply 1B (729M อยู่บน curve), `paused()` = false Contract verified บน KubScan (`DuriandotfunFactoryV5`)

**สร้างเหรียญ** `createToken(name, symbol, imageUrl, referrer, graduationTarget)` (selector `0x3dcc2a1d`)
- `name` ≤ 50 bytes, `symbol` ≤ 10 bytes, `imageUrl` เป็น string ≤ 512 bytes (contract เช็คแค่ความยาว หน้าเว็บใช้ `ipfs://` ส่วน https ก็ใช้ได้)
- `graduationTarget`: `1` = KUBLERX V3, `0` = Durian V3 pool
- ส่ง `value` = `CREATE_COST()` ส่วนเกินคืนให้ การสร้าง**ไม่รวม**การซื้อครั้งแรก
- ผลลัพธ์: `token` และ `market` (1 market ต่อ 1 เหรียญ)

```js
const DURIAN_FACTORY = "0xE3861e300043d8c20A927340cbA6379D0BECb793";
const f = new Contract(DURIAN_FACTORY, [
  "function CREATE_COST() view returns (uint256)",
  "function createToken(string tokenName,string tokenSymbol,string imageUrl,address referrer,uint8 graduationTarget) payable returns (address token,address market)",
  "event TokenCreated(address indexed token,address indexed market,address indexed creator,string name,string symbol,uint256 totalSupply,uint256 timestamp,uint8 graduationTarget)",
], signer);
const args = ["Arcade Coin", "ARC", "https://your-game.vercel.app/coin.png", ZeroAddress, 1];
const value = await f.CREATE_COST();
await f.createToken.staticCall(...args, { value });
const rc = await (await f.createToken(...args, { value, gasLimit: 6_000_000n, ...(await legacy()) })).wait();
const ev = rc.logs.map((l) => { try { return f.interface.parseLog(l); } catch { return null; } }).find((e) => e?.name === "TokenCreated");
const { token, market } = ev.args;
```

**ซื้อ/ขายบน curve** (เทรดด้วย KUB native ไม่ต้องใช้ KKUB)

```js
const m = new Contract(market, [
  "function quoteBuy(uint256 kubIn) view returns (uint256 tokensOut,uint256 actualKubUsed,uint256 feeKub,uint256 refundKub,bool willGraduate)",
  "function quoteSell(uint256 tokenIn) view returns (uint256 kubOut,uint256 feeKub,bool executable,string reason)",
  "function swapExactKubForTokens(uint256 minTokensOut,address recipient,address referrer,uint256 deadline) payable returns (uint256)",
  "function swapExactTokensForKub(uint256 tokenAmountIn,uint256 minKubOut,address recipient,address referrer,uint256 deadline) returns (uint256)",
], signer);
const kubIn = parseEther("1");
const q = await m.quoteBuy(kubIn);
const deadline = Math.floor(Date.now() / 1000) + 600;
await m.swapExactKubForTokens.staticCall(q.tokensOut * 99n / 100n, me, ZeroAddress, deadline, { value: kubIn });
await (await m.swapExactKubForTokens(q.tokensOut * 99n / 100n, me, ZeroAddress, deadline, { value: kubIn, ...(await legacy()) })).wait();
// ขาย: token.approve(market, amt) ก่อน แล้ว m.swapExactTokensForKub(amt, minKubOut, me, ZeroAddress, deadline)
```

**Graduation:** เมื่อ KUB สุทธิบน curve ครบ 4,400 KUB จะหัก 50 KUB เข้า treasury และ 10 KUB ให้ผู้สร้าง (`graduationTreasuryFee` / `graduationCreatorReward`) แล้วการซื้อครั้งนั้นย้ายสภาพคล่องราว 4,340 KUB ไป pool fee 0.3% (token ที่เหลือถูกเผา) (KUBLERX ถ้า target = 1, ถ้าล้มเหลวจะย้ายไป Durian V3 แทน) LP NFT ถูกล็อกใน Locker และใช้ช่วงราคาแบบมีพื้น (ไม่ใช่ full range) หลังจากนั้น market จะ revert (`BCM__TradeOnKublerx(pool)` / `BCM__MarketGraduated`) ให้เทรดผ่าน KUBLERX Router (หัวข้อ 7) แทน ถ้า curve ปิดแล้วแต่ยังไม่ graduate market จะ revert `BCM__BondingCapReached` ใครก็เรียก `market.graduate()` ได้ การซื้อที่ทำให้ graduate ใช้ gas ราว 5.9M (`estimateGas` ได้ 5,902,137 บน market จริง 11 ธ.ค. 2026) ตั้ง `gasLimit` ≥ 7,000,000 หรือ `estimateGas` × 1.2

ABI มาจาก source ที่ verified และ tx จริง `createToken`, `quoteBuy`, `swapExactKubForTokens` และ `swapExactTokensForKub` (ได้ตรงกับ `quoteSell` ทั้งจาก EOA และ KUB Wallet) ผ่านด้วย `staticCall` (11 ธ.ค. 2026) ยังไม่ได้ส่ง tx จริง ให้ `staticCall` ก่อนเสมอ

### C. Junoswap Launchpad (bonding curve → Junoswap V3)

Contract เดียวทำทุกอย่าง (`BondingCurveJunoswap`, verified บน KubScan): สร้างเหรียญ และเป็นตลาดของทุกเหรียญ เทรดด้วย KUB native ตรวจ on-chain แล้ว: `createFee()` = 0.1 KUB, `initialNative()` = 0, `pumpFee()` = 100 (1%), `virtualAmount()` = 3,400 KUB, `graduationAmount()` = 4,000e18, supply 1B ค่าเหล่านี้เจ้าของเปลี่ยนได้ ให้อ่านสดทุกครั้ง

- ค่าธรรมเนียมจริงราว **2% ต่อการซื้อ/ขาย**: 1% ไปที่ fee collector (ตอนซื้อหักเป็น KUB ตอนขายหักเป็น token) และสูตร `getAmountOut` หักอีก 1% ทิ้งไว้ใน curve
- `graduationAmount` เป็นเกณฑ์ **ราคา** (KUB จริงบน curve / token ที่เหลือ ≥ 4e-6) ไม่ใช่จำนวน KUB ซื้อครั้งเดียวจาก curve ใหม่ต้องใช้ **≈ 2,392 KUB** (สุทธิ ≈ 2,368 KUB เข้า curve) ถ้าซื้อทีละน้อยหลายครั้งจะถึงเกณฑ์ที่ราว 2,165–2,200 KUB (คำนวณจาก source และยืนยัน `buy` / `graduate` ด้วย `eth_call` + state override 11 ธ.ค. 2026)
- **`sell` จ่าย KUB ด้วย `transfer()` (gas 2,300)** ผู้ขายที่เป็น KUB Wallet จะ revert (ยืนยันด้วย `eth_call`) รวมถึง contract ที่ `receive()` ทำงาน ให้ `staticCall` จาก address ผู้เล่นก่อน
- `createToken` ต้องส่ง `value` **เท่ากับ** `createFee + initialNative` พอดี (ไม่ใช่มากกว่า) และไม่รวมการซื้อครั้งแรก
- **Graduation ไม่อัตโนมัติ:** เมื่อราคาบน curve ถึงเกณฑ์ ใครก็ได้ต้องเรียก `graduate(token)` จากนั้นสภาพคล่องย้ายไป pool Junoswap `token/KKUB` fee 1% แบบ full range, LP NFT ถูกส่งไป `0x…dEaD` (ล็อกถาวร) และ token ที่เหลือไปที่ fee collector หลัง graduate แล้ว `buy`/`sell` จะ revert `"token already graduated"` ให้เทรดผ่าน Junoswap Router (หัวข้อ 8)

```js
const J_LAUNCH = "0x65F6EC30A9E70822721585f6Bba15c40c2F8ab4e";
const lp = new Contract(J_LAUNCH, [
  "function createToken(string _name,string _symbol,string _logo,string _description,string _link1,string _link2,string _link3) payable returns (address)",
  "function buy(address _tokenAddr,uint256 _minToken) payable returns (uint256)",
  "function sell(address _tokenAddr,uint256 _tokenSold,uint256 _minToken) returns (uint256)",
  "function createFee() view returns (uint256)", "function initialNative() view returns (uint256)",
  "function pumpFee() view returns (uint256)", "function virtualAmount() view returns (uint256)",
  "function pumpReserve(address) view returns (uint256 native,uint256 token)",
  "function isGraduate(address) view returns (bool)",
  "function getAmountOut(uint256,uint256,uint256) pure returns (uint256)",
  "event Creation(address indexed creator,address tokenAddr,string logo,string description,string link1,string link2,string link3,uint256 createdTime)",
], signer);

// สร้างเหรียญ: (name, symbol, logo URL, description, link1, link2, link3)
const cost = (await lp.createFee()) + (await lp.initialNative()); // 0.1 KUB ตอนตรวจ
const args = ["Arcade Coin", "ARC", "https://your-game.vercel.app/coin.png", "Coin of my game", "https://your-game.vercel.app", "", ""];
await lp.createToken.staticCall(...args, { value: cost });
const rc = await (await lp.createToken(...args, { value: cost, ...(await legacy()) })).wait();
const token = rc.logs.map((l) => { try { return lp.interface.parseLog(l); } catch { return null; } })
  .find((e) => e?.name === "Creation").args.tokenAddr;

// ซื้อด้วย KUB: quote = getAmountOut(kubIn - fee, virtualAmount + reserve.native, reserve.token)
const kubIn = parseEther("1");
const fee = kubIn * (await lp.pumpFee()) / 10000n;
const r = await lp.pumpReserve(token);
const q = await lp.getAmountOut(kubIn - fee, (await lp.virtualAmount()) + r.native, r.token);
await lp.buy.staticCall(token, q * 98n / 100n, { value: kubIn });
await (await lp.buy(token, q * 98n / 100n, { value: kubIn, ...(await legacy()) })).wait();
// ขาย: token.approve(J_LAUNCH, amt) ก่อน แล้ว lp.sell(token, amt, minKubOut) ได้ KUB native กลับ
```

ตรวจแล้ว: signature ตรงกับ source ที่ verified และ tx สร้างเหรียญจริง (selector `0xbc95ef4a`, value 0.1 KUB), สูตร quote ตรงกับ `eth_call` บนเหรียญจริง `createToken` (value ต้องพอดี ไม่งั้น revert `insufficient creation cost`), `buy` และ `sell` ผ่านด้วย `staticCall` (state override) ผลตรงกับสูตร (11 ธ.ค. 2026) ยังไม่ได้ส่ง tx จริง

### D. tougue. Launch (เหรียญ + pool KUBLERX ใน tx เดียว)

ตรวจ on-chain: `CREATE_COST()` = 1 wei, `quoteToken()` = KKUB, มีการ launch จริงบน mainnet (พ.ย. 2026) Contract **ไม่ verified** บน KubScan
- Create function (selector `0x32fc2298`) รับ struct เดียว: name, symbol, imageUrl, totalSupply, openingMcap, curve, tickLower, feeRecipient, userSalt, buyAmount, minTokensOut, deadline และ `value` = `CREATE_COST + buyAmount` ลำดับ field ตรงกับ ABI ใน bundle ของหน้าเว็บ, decode/encode tx สร้างจริง 2 รายการ (รวมเหรียญ Pudding) ได้ตรงทุก byte และ `createToken` ผ่าน `eth_call` (value = 1 wei + buyAmount) เมื่อ 11 ธ.ค. 2026 (contract ยังไม่ verified) ผลลัพธ์คืน `(token, pool, lpTokenId, tokensOut)`
- หน้าเว็บกำหนด: supply 1M–1T, opening mcap 500–50,000 KUB, curve 0/1/2 = เข้า pool 97% / 75% / 50% และรูปโลโก้ต้องอัปโหลดผ่านเว็บของ tougue.
- **ทางที่ง่ายที่สุด: สร้างเหรียญในหน้าเว็บ https://launch.tougue.xyz** แล้วให้เกมอ่าน/เทรดเหรียญนั้นผ่าน KUBLERX (หัวข้อ 6–7) อ่านข้อมูลด้วย `tokenInfo(token)` ดู `defi-kap20-launchpad.md` B4

### Pudding: ตัวอย่างเหรียญจริงที่เปิดผ่านทาง D

เหรียญ **Pudding (PUDDING)** `0x4805EdB26a5358F8fDE3801bEDd76286759171E8` (18 decimals, supply 1B) เปิดผ่าน tougue. Launch (`imageUrl()` ชี้ไปที่ launch.tougue.xyz) และเทรดบน pool KUBLERX PUDDING/KKUB 0.3% `0xe5dcfd2f5265b367381a4f2000e4f936489dfe34` (ตรวจ `getPool` และ quote ผ่าน `eth_call` 11 ธ.ค. 2026) ใช้เป็นเหรียญตัวอย่างสำหรับทดสอบ swap / multi-hop บน KUBLERX ได้ (หัวข้อ 7D)

แอป Pudding (wallet / swap / earn) ยังไม่มี contract หรือ API สาธารณะสำหรับเปิดเหรียญที่ตรวจได้ `[UNVERIFIED]` ถ้าทีม Pudding ประกาศอะไรเพิ่มในวันงาน ให้ใช้ตามประกาศนั้น และตรวจ `eth_getCode` ก่อนใช้

## 11. Aggregator: swap ข้ามหลาย DEX

| | Address | หมายเหตุ |
| --- | --- | --- |
| Durian Aggregator Router (ค่าธรรมเนียม 0.20% หักจาก amountIn, หน้าเว็บอาจลดเป็น 0% ให้ผู้ถือบางกลุ่ม) | `0xB2B3d1cf3249E4762F32d65441B546f9088A69F7` | route ผ่าน KUBLERX, Junoswap V3, Udonswap ฯลฯ และ unwrap ผ่าน Unwrapper ให้ |
| PurrFlow Router (contract แบบเดียวกัน ค่าธรรมเนียม 0.60%) | `0x6cbBBef3783CA0EfF752A1855206Fa4A69453b8c` | ใช้ใน https://purrflow.xyz |

ABI (ทั้งสองตัว): `swapExactIn(uint256 amountIn, uint256 minOut, (uint8 kind, uint16 feeBps, address venue, address tokenIn, address tokenOut)[] route, uint256 deadline, address recipient, address referrer) payable` (selector `0x9296968e`) kind: 0 = V2, 1 = V3, 2 = WRAP, 3 = UNWRAP; `feeBps` = fee ของ pool / 100; route ≤ 4 hop; `minOut` ต้อง > 0 ใช้ KUB native ให้เริ่ม route ด้วย `{kind: 2, feeBps: 0, venue: ZeroAddress, tokenIn: ZeroAddress, tokenOut: KKUB}` อ่านจาก bundle durianfun.xyz และ tx จริง จำลองผ่าน `eth_call` แล้ว (ค่าธรรมเนียมวัดจากผลต่างกับ QuoterV2) แต่ contract ไม่ verified สำหรับเกมใน 1 วัน **ใช้ KUBLERX Router ตรง ๆ (หัวข้อ 7) ง่ายและแน่นอนกว่า** ถ้าอยากให้ผู้เล่นได้ราคาดีสุด ให้ลิงก์ไปหน้าเว็บ aggregator แทน

DEX อื่นบน KUB (มี code จริง): Udonswap V2 factory `0x18c7a4ca020a0c648976208df2e3ae1baa32e8d1` (มีคู่ KKUB/kUSDT `0xA7906787409c60e165Bf2E5Bd819F7A15c8ae265`), Diamond Finance V2 router `0xAb30a29168D792c5e6a54E4bcF1Aec926a3b20FA`

## 12. ใช้ USDT ในเกม (สรุป)

- address `0x21CdC3706B8C7B1836Df0E533Dd884069521350B`, **6 decimals** (`parseUnits(x, 6)`)
- ลำดับ: เช็คยอด → approve (reset เป็น 0 ก่อนถ้า allowance ค้าง) → จ่าย → รอยืนยัน → ค่อยปลดล็อกของในเกม
- contract เกมรับ USDT: ใช้ `SafeERC20.safeTransferFrom` เพราะ USDT ไม่คืนค่า bool
- ผู้เล่นมีแต่ KUB: swap KUB → USDT ได้ใน tx เดียว (หัวข้อ 7A)

## 13. ข้อผิดพลาดที่เจอบ่อย

| อาการ | สาเหตุ / วิธีแก้ |
| --- | --- |
| `only kyc address registered with phone number can withdraw` | เรียก `KKUB.withdraw` ตรง ๆ ให้ใช้ Unwrapper (หัวข้อ 4) |
| unwrap ผ่าน Unwrapper revert ("missing revert data") | ยังไม่ได้ `KKUB.approve(UNWRAPPER, amount)` หรือผู้รับเป็น contract ที่ `receive()` ใช้ gas เกิน 2,300 (รวม KUB Wallet) จ่ายเป็น KKUB แทน |
| Token → KUB ผ่าน `unwrapWETH9` revert บน mainnet (ผ่านบน testnet) | Router ไม่ได้ KYC ให้ swap เป็น KKUB เข้า wallet แล้ว unwrap เอง |
| USDT `approve` revert แบบไม่มีเหตุผล ("missing revert data") | allowance เดิมไม่ใช่ 0 ให้ `approve(spender, 0)` ก่อน |
| `staticCall` ของ USDT `approve` decode ไม่ได้ | ABI มี `returns (bool)` แต่ USDT ไม่คืนค่า ตัดออก |
| ส่ง tx ไป KUBLERX Router แล้ว revert ทันที | ใช้ ABI ของ SwapRouter02 (ไม่มี `deadline`) ต้องใช้ ABI ที่มี `deadline` ใน struct |
| ใช้ router ของ Uniswap/Junoswap กับ pool KUBLERX แล้ว revert | KUBLERX ใช้ `kublerxSwapCallback` ต้องใช้ KUBLERX Router |
| `STF` (safeTransferFrom failed) | ยังไม่ได้ approve หรือ approve น้อยกว่า `amountIn` |
| `Too little received` | ราคาขยับเกิน slippage ให้ quote ใหม่ |
| ตัวเลข USDT เพี้ยนล้านเท่า | USDT มี 6 decimals (kUSDT มี 18) |
| Quote revert `Unexpected error` | tier นั้นไม่มีสภาพคล่อง ลอง fee tier อื่น |
| tx error เรื่อง fee / gas | ส่งแบบ legacy `type: 0` + `gasPrice` จาก `getFeeData()` (หัวข้อ 5) |
| Durian.fun market revert `BCM__TradeOnKublerx` / `BCM__MarketGraduated` | เหรียญ graduate แล้ว ให้เทรดบน KUBLERX |
| HTTP 403 body `error code: 1006` | IP โดน RPC แบนเพราะยิงถี่ (ทุกทีมในงานใช้ IP เดียวกัน) poll ไม่ถี่กว่า 10–15 วินาที รวม read ด้วย Multicall3 ถ้าโดน 403/429 ให้หยุดรอ ดู `privy-kub.md` หัวข้อ "RPC limits" |
| KubScan API ตอบ 429 | จำกัดราว 1 request ต่อ 2–3 วินาทีต่อ IP ให้ cache ผล |
| `call revert exception` / ไม่มี code บน testnet | ใช้ address ของ mainnet บน testnet ใช้ชุด testnet ในหัวข้อ 1 |

> **ทดสอบก่อนส่งจริงเสมอ** ทุก write call ใน ethers v6 มี `.staticCall(...)` ให้จำลองฟรี ถ้า staticCall ผ่าน tx จริงก็จะผ่าน (ถ้าราคาไม่ขยับ)

## ลิงก์

- KUBLERX: https://www.kublerx.com
- Junoswap: https://junoswap.trade
- Durian.fun: https://durianfun.xyz
- tougue. Launch: https://launch.tougue.xyz
- KUB Scan: https://www.kubscan.com (API Blockscout v2: `https://www.kubscan.com/api/v2/...`)
- KUB Docs: https://docs.kubchain.com
- Bitkub contracts (KKUB, KAP): https://github.com/bitkub-blockchain/bkc-official-contracts
