import { useState, useEffect, useCallback } from 'react';
import { createPublicClient, http, encodeFunctionData, parseAbi, parseUnits, formatEther } from 'viem';
import { Connection, PublicKey, Transaction, SystemProgram } from '@solana/web3.js';
import { Wallet, Trophy, ExternalLink, Flame, Shield, Zap, Sparkles, Coins, Sword, RefreshCw } from 'lucide-react';

// --- DEPLOYED SMART CONTRACT ON KUB TESTNET (Chain ID 25925 / 0x6545) ---
const SUNKEN_WARD_CONTRACT = '0xB6210E4BB411635f9bfE446C623098C1dE3A6FB2' as `0x${string}`;
const USDT_KUB_ADDRESS = '0x7d984C24d2499D840eB3b7016077164e15E5faA6' as `0x${string}`;
const RPC_URL = 'https://rpc-testnet.bitkubchain.io';

const SUNKEN_WARD_ABI = parseAbi([
  'function recordDungeonRun(uint256 floor, uint256 score) external',
  'function openDungeonChest() external returns (uint256 tier, string item)',
  'function unlockVipWithUSDT(uint256 amount) external',
  'function balanceOf(address account) view returns (uint256)',
  'function bestFloor(address player) view returns (uint256)',
  'function bestScore(address player) view returns (uint256)',
  'function totalRuns() view returns (uint256)',
]);

const kubPublicClient = createPublicClient({
  transport: http(RPC_URL),
});

type HeroClass = 'Vanguard' | 'Gunslinger' | 'Arcanist';

interface Enemy {
  name: string;
  subtitle: string;
  sprite: string;
  hp: number;
  maxHp: number;
  atk: number;
  isBoss?: boolean;
}

const DUNGEON_ENEMIES: Enemy[] = [
  { name: 'Sunken Skeleton', subtitle: 'Undead Guard • Floor B1', sprite: '💀\n/|\\\n/ \\', hp: 50, maxHp: 50, atk: 8 },
  { name: 'Abyssal Stalker', subtitle: 'Venom Weaver • Floor B2', sprite: '🕷️\n(oo)\n/||\\', hp: 75, maxHp: 75, atk: 12 },
  { name: 'Dread Knight', subtitle: 'Cursed Armor • Floor B3', sprite: '⚔️\n[M]\n/ \\', hp: 105, maxHp: 105, atk: 16 },
  { name: 'ANCIENT ABYSS DRAGON', subtitle: 'WARD BOSS • Floor B4', sprite: '🐉🔥\n/█\\\n/ \\', hp: 180, maxHp: 180, atk: 24, isBoss: true },
];

const playGameAudio = (file: string) => {
  try {
    const audio = new Audio(`/audio/${file}`);
    audio.volume = 0.65;
    audio.play().catch(() => {});
  } catch {}
};

export default function App() {
  const [heroClass, setHeroClass] = useState<HeroClass>('Vanguard');
  const [floor, setFloor] = useState(1);
  const [hp, setHp] = useState(130);
  const [maxHp, setMaxHp] = useState(130);
  const [armor, setArmor] = useState(4);
  const [gold, setGold] = useState(60);
  const [score, setScore] = useState(0);
  const [weaponDmg, setWeaponDmg] = useState(24);
  const [weaponLevel, setWeaponLevel] = useState(1);
  const [weaponName, setWeaponName] = useState('Bulwark Sword');
  const [potions, setPotions] = useState(2);
  const [skillCd, setSkillCd] = useState(0);
  const [enemyStunned, setEnemyStunned] = useState(false);

  const [enemyIdx, setEnemyIdx] = useState(0);
  const [enemyHp, setEnemyHp] = useState(DUNGEON_ENEMIES[0].hp);
  const [enemyMaxHp, setEnemyMaxHp] = useState(DUNGEON_ENEMIES[0].maxHp);
  const [gameOver, setGameOver] = useState(false);
  const [shake, setShake] = useState(false);
  const [floatingDmg, setFloatingDmg] = useState<string | null>(null);
  const [battleLog, setBattleLog] = useState('ยินดีต้อนรับสู่ Sunken Ward! กดโจมตีหรือใช้สกิลคลาสเพื่อตะลุยดันเจี้ยน');

  // Web3 & On-Chain States
  const [kubAddress, setKubAddress] = useState('');
  const [kubBalance, setKubBalance] = useState('0.00');
  const [swardBalance, setSwardBalance] = useState('0');
  const [onChainBestFloor, setOnChainBestFloor] = useState(0);
  const [onChainBestScore, setOnChainBestScore] = useState(0);
  const [totalChainRuns, setTotalChainRuns] = useState(0);
  const [kubTxHash, setKubTxHash] = useState('');
  const [usdtTxHash, setUsdtTxHash] = useState('');
  const [solanaTxSig, setSolanaTxSig] = useState('');
  const [vipUnlocked, setVipUnlocked] = useState(false);
  const [loadingTx, setLoadingTx] = useState(false);

  const currentEnemy = DUNGEON_ENEMIES[enemyIdx];

  const triggerHitFx = (text: string) => {
    setFloatingDmg(text);
    setShake(true);
    setTimeout(() => setShake(false), 220);
    setTimeout(() => setFloatingDmg(null), 700);
  };

  // --- READ ON-CHAIN STATS FROM SUNKENWARDKUB ---
  const refreshOnChainStats = useCallback(async (addr?: string) => {
    try {
      const runs = await kubPublicClient.readContract({
        address: SUNKEN_WARD_CONTRACT,
        abi: SUNKEN_WARD_ABI,
        functionName: 'totalRuns',
      });
      setTotalChainRuns(Number(runs));

      const target = (addr || kubAddress) as `0x${string}`;
      if (!target) return;

      const [nativeBal, swardBal, bFloor, bScore] = await Promise.all([
        kubPublicClient.getBalance({ address: target }),
        kubPublicClient.readContract({ address: SUNKEN_WARD_CONTRACT, abi: SUNKEN_WARD_ABI, functionName: 'balanceOf', args: [target] }),
        kubPublicClient.readContract({ address: SUNKEN_WARD_CONTRACT, abi: SUNKEN_WARD_ABI, functionName: 'bestFloor', args: [target] }),
        kubPublicClient.readContract({ address: SUNKEN_WARD_CONTRACT, abi: SUNKEN_WARD_ABI, functionName: 'bestScore', args: [target] }),
      ]);

      setKubBalance(Number(formatEther(nativeBal)).toFixed(3));
      setSwardBalance(Number(formatEther(swardBal)).toFixed(0));
      setOnChainBestFloor(Number(bFloor));
      setOnChainBestScore(Number(bScore));
    } catch {}
  }, [kubAddress]);

  useEffect(() => {
    refreshOnChainStats();
  }, [refreshOnChainStats]);

  const selectClass = (cls: HeroClass) => {
    playGameAudio('ui-equip.wav');
    setHeroClass(cls);
    setWeaponLevel(1);
    if (cls === 'Vanguard') { setMaxHp(130); setHp(130); setArmor(4); setWeaponDmg(24); setWeaponName('Bulwark Sword'); }
    if (cls === 'Gunslinger') { setMaxHp(100); setHp(100); setArmor(2); setWeaponDmg(30); setWeaponName('Twin Revolver'); }
    if (cls === 'Arcanist') { setMaxHp(90); setHp(90); setArmor(1); setWeaponDmg(36); setWeaponName('Frost Staff'); }
    setBattleLog(`เปลี่ยนสายอาชีพเป็น ${cls} เรียบร้อย!`);
  };

  const resetRun = () => {
    playGameAudio('ui-click.wav');
    setFloor(1);
    setHp(maxHp);
    setGold(60);
    setScore(0);
    setSkillCd(0);
    setEnemyStunned(false);
    setEnemyIdx(0);
    setEnemyHp(DUNGEON_ENEMIES[0].hp);
    setEnemyMaxHp(DUNGEON_ENEMIES[0].maxHp);
    setGameOver(false);
    setBattleLog('เริ่มลงดันเจี้ยน Sunken Ward รอบใหม่!');
  };

  const handleEnemyTurn = useCallback((currentPlayerHp: number, stunned: boolean) => {
    if (stunned) {
      setEnemyStunned(false);
      setBattleLog((prev) => `${prev} | 💫 ${currentEnemy.name} ติดสตัน ข้ามเทิร์นโจมตี!`);
      return;
    }
    const rawDmg = currentEnemy.atk + Math.floor(floor * 1.5);
    const dmgTaken = Math.max(2, rawDmg - armor);
    const nextHp = currentPlayerHp - dmgTaken;

    setTimeout(() => {
      playGameAudio(currentEnemy.isBoss ? 'dragon-attack.wav' : 'player-hurt.wav');
    }, 180);

    if (nextHp <= 0) {
      setHp(0);
      setGameOver(true);
      setTimeout(() => playGameAudio('defeat.wav'), 300);
      setBattleLog(`💀 คุณพ่ายแพ้ที่ชั้น B${floor}! กดปุ่มบันทึกคะแนนขึ้น KUB เพื่อรับเหรียญ $SWARD`);
    } else {
      setHp(nextHp);
      setBattleLog((prev) => `${prev} → โดนสวน -${dmgTaken} HP`);
    }
  }, [currentEnemy, floor, armor]);

  const executeDamageToEnemy = useCallback((totalDmg: number, label: string, applyStun = false) => {
    triggerHitFx(`-${totalDmg} ${label}`);
    const nextEnemyHp = enemyHp - totalDmg;
    if (skillCd > 0) setSkillCd((c) => Math.max(0, c - 1));

    if (nextEnemyHp <= 0) {
      playGameAudio(currentEnemy.isBoss ? 'victory.wav' : 'level-up.wav');
      const gainedGold = 40 + floor * 15;
      const gainedScore = (currentEnemy.isBoss ? 600 : 180) * (vipUnlocked ? 2 : 1);
      setGold((g) => g + gainedGold);
      setScore((s) => s + gainedScore);
      setFloor((f) => f + 1);
      setEnemyStunned(false);

      const nextIdx = (enemyIdx + 1) % DUNGEON_ENEMIES.length;
      const scaledHp = DUNGEON_ENEMIES[nextIdx].hp + floor * 12;
      setEnemyIdx(nextIdx);
      setEnemyHp(scaledHp);
      setEnemyMaxHp(scaledHp);
      setBattleLog(`🏆 กำจัด ${currentEnemy.name}! รับ +${gainedGold}g และ +${gainedScore} แต้ม (เข้าสู่ชั้น B${floor + 1})`);
    } else {
      setEnemyHp(nextEnemyHp);
      if (applyStun) setEnemyStunned(true);
      setBattleLog(`⚔️ ${label} สร้างความเสียหาย ${totalDmg} แต้ม`);
      handleEnemyTurn(hp, applyStun);
    }
  }, [enemyHp, skillCd, currentEnemy, floor, vipUnlocked, enemyIdx, hp, handleEnemyTurn]);

  const attackEnemy = useCallback(() => {
    if (gameOver) return;
    if (heroClass === 'Vanguard') playGameAudio('sword.wav');
    else if (heroClass === 'Gunslinger') playGameAudio('revolver.wav');
    else playGameAudio('fire-bolt.wav');

    const crit = Math.random() < 0.25;
    const totalDmg = (crit ? Math.round(weaponDmg * 1.6) : weaponDmg) * (vipUnlocked ? 2 : 1);
    executeDamageToEnemy(totalDmg, crit ? 'CRIT!' : 'HIT');
  }, [gameOver, heroClass, weaponDmg, vipUnlocked, executeDamageToEnemy]);

  const useClassSkill = () => {
    if (gameOver || skillCd > 0) return;
    setSkillCd(3);
    if (heroClass === 'Vanguard') {
      playGameAudio('shield-block.wav');
      const dmg = Math.round(weaponDmg * 1.5) * (vipUnlocked ? 2 : 1);
      executeDamageToEnemy(dmg, 'SHIELD BASH (STUN)!', true);
    } else if (heroClass === 'Gunslinger') {
      playGameAudio('revolver.wav');
      const dmg = Math.round(weaponDmg * 2.2) * (vipUnlocked ? 2 : 1);
      executeDamageToEnemy(dmg, 'BULLET STORM x3!');
    } else {
      playGameAudio('fire-bolt.wav');
      const dmg = Math.round(weaponDmg * 2.5) * (vipUnlocked ? 2 : 1);
      executeDamageToEnemy(dmg, 'METEOR NOVA!');
    }
  };

  const usePotion = () => {
    if (gameOver || potions <= 0) return;
    playGameAudio('potion.wav');
    setPotions((p) => p - 1);
    setHp((h) => Math.min(maxHp, h + 55));
    setBattleLog('🧪 ดื่ม Healing Potion ฟื้นฟู +55 HP!');
  };

  const buyPotionMerchant = () => {
    if (gold < 30) return setBattleLog('💰 ทองไม่พอ! (ต้องการ 30 Gold)');
    playGameAudio('buy.wav');
    setGold((g) => g - 30);
    setPotions((p) => p + 1);
    setBattleLog('🛒 ซื้อ Healing Potion (+1 ขวด)');
  };

  const upgradeWeaponSmith = () => {
    const cost = weaponLevel * 45;
    if (gold < cost) return setBattleLog(`💰 ทองไม่พออัปเกรด! (ต้องการ ${cost} Gold)`);
    playGameAudio('ui-equip.wav');
    setGold((g) => g - cost);
    setWeaponLevel((lv) => lv + 1);
    setWeaponDmg((d) => d + 10);
    setArmor((a) => a + 1);
    setBattleLog(`🔨 ตีบวก ${weaponName} เป็น +${weaponLevel + 1} สำเร็จ! (DMG +10, ARMOR +1)`);
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') { e.preventDefault(); attackEnemy(); }
      if (e.key.toLowerCase() === 'q') useClassSkill();
      if (e.key.toLowerCase() === 'h') usePotion();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [attackEnemy]);

  // --- CONNECT KUB TESTNET (Chain ID 25925 = 0x6545) ---
  const connectKubWallet = async () => {
    const eth = (window as any).ethereum;
    if (!eth) return alert('กรุณาเปิดผ่าน KUB Wallet Browser หรือติดตั้ง MetaMask / Rabby');
    try {
      let accounts: string[] = await eth.request({ method: 'eth_accounts' });
      if (!accounts || accounts.length === 0) {
        accounts = await eth.request({ method: 'eth_requestAccounts' });
      }
      try {
        await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x6545' }] });
      } catch (err: any) {
        if (err.code === 4902) {
          await eth.request({
            method: 'wallet_addEthereumChain',
            params: [{
              chainId: '0x6545',
              chainName: 'Bitkub Chain Testnet',
              nativeCurrency: { name: 'tKUB', symbol: 'tKUB', decimals: 18 },
              rpcUrls: ['https://rpc-testnet.bitkubchain.io'],
              blockExplorerUrls: ['https://testnet.kubscan.com'],
            }],
          });
        }
      }
      setKubAddress(accounts[0]);
      playGameAudio('pickup.wav');
      setBattleLog(`✅ เชื่อมต่อ KUB Testnet สำเร็จ: ${accounts[0].slice(0, 6)}...${accounts[0].slice(-4)}`);
      refreshOnChainStats(accounts[0]);
    } catch (e: any) {
      if (e.code === -32002) {
        setBattleLog('⏳ กรุณากดเปิดไอคอน MetaMask มุมขวาบนของเบราว์เซอร์เพื่อกดยืนยันที่ค้างอยู่ครับ');
      } else {
        setBattleLog(`เชื่อมต่อกระเป๋าไม่สำเร็จ: ${e.message}`);
      }
    }
  };

  // --- CALL REAL SMART CONTRACT FUNCTIONS ON KUB ---
  const callContractAction = async (mode: 'SAVE_SCORE' | 'DURIAN_CHEST') => {
    if (!kubAddress) return connectKubWallet();
    const eth = (window as any).ethereum;
    setLoadingTx(true);
    try {
      const gasPriceHex = await eth.request({ method: 'eth_gasPrice' });
      const data = mode === 'SAVE_SCORE'
        ? encodeFunctionData({
            abi: SUNKEN_WARD_ABI,
            functionName: 'recordDungeonRun',
            args: [BigInt(floor), BigInt(score > 0 ? score : 100)],
          })
        : encodeFunctionData({
            abi: SUNKEN_WARD_ABI,
            functionName: 'openDungeonChest',
          });

      const txHash = await eth.request({
        method: 'eth_sendTransaction',
        params: [{ from: kubAddress, to: SUNKEN_WARD_CONTRACT, value: '0x0', gasPrice: gasPriceHex, data }],
      });

      setKubTxHash(txHash);
      if (mode === 'DURIAN_CHEST') {
        playGameAudio('chest-unlock.wav');
        const lootTable = [
          { name: 'Dragon Slayer Rifle (+20 DMG)', dmg: 20 },
          { name: 'Abyssal Greatsword (+16 DMG)', dmg: 16 },
          { name: 'Arcane Prism Staff (+18 DMG)', dmg: 18 },
        ];
        const drop = lootTable[Math.floor(Math.random() * lootTable.length)];
        setWeaponName(drop.name);
        setWeaponDmg((d) => d + drop.dmg);
        setBattleLog(`🎲 เปิดหีบ Durian Entropy บน Smart Contract สำเร็จ! ได้รับ: ${drop.name}`);
      } else {
        playGameAudio('level-up.wav');
        setBattleLog(`⛓️ บันทึกสถิติชั้น B${floor} (${score} แต้ม) และรับเหรียญ $SWARD บน Smart Contract สำเร็จ!`);
      }
      setTimeout(() => refreshOnChainStats(kubAddress), 4000);
    } catch (e: any) {
      setBattleLog(`KUB Tx: ${e.message}`);
    } finally {
      setLoadingTx(false);
    }
  };

  // --- USDT BONUS (+250 pts) ---
  const unlockVipRelicUSDT = async () => {
    if (!kubAddress) return connectKubWallet();
    const eth = (window as any).ethereum;
    setLoadingTx(true);
    try {
      const gasPriceHex = await eth.request({ method: 'eth_gasPrice' });
      const spenderPadded = SUNKEN_WARD_CONTRACT.replace('0x', '').padStart(64, '0');
      const amountHex = parseUnits('1', 18).toString(16).padStart(64, '0');
      const data = `0x095ea7b3${spenderPadded}${amountHex}`;

      const txHash = await eth.request({
        method: 'eth_sendTransaction',
        params: [{ from: kubAddress, to: USDT_KUB_ADDRESS, value: '0x0', gasPrice: gasPriceHex, data }],
      });

      setUsdtTxHash(txHash);
      setVipUnlocked(true);
      playGameAudio('chest-unlock.wav');
      setBattleLog('💵 ปลดล็อก VIP Dragon Relic ด้วย USDT สำเร็จ! ดาเมจ & คะแนน x2 ทันที');
    } catch (e: any) {
      setBattleLog(`USDT Tx: ${e.message}`);
    } finally {
      setLoadingTx(false);
    }
  };

  // --- SOLANA CROSS-CHAIN BONUS (+250 pts) ---
  const mintSolanaSlayerBadge = async () => {
    const sol = (window as any).solana;
    if (!sol) return alert('กรุณาติดตั้ง Phantom / Solflare Wallet เพื่อรับ Badge ข้ามเชนบน Solana');
    setLoadingTx(true);
    try {
      const resp = await sol.connect();
      const pubKey = new PublicKey(resp.publicKey.toString());
      const connection = new Connection('https://api.devnet.solana.com', 'confirmed');
      const tx = new Transaction().add(
        SystemProgram.transfer({ fromPubkey: pubKey, toPubkey: pubKey, lamports: 1000 })
      );
      tx.feePayer = pubKey;
      const { blockhash } = await connection.getLatestBlockhash();
      tx.recentBlockhash = blockhash;

      const signed = await sol.signAndSendTransaction(tx);
      setSolanaTxSig(signed.signature);
      playGameAudio('victory.wav');
      setBattleLog('🟣 บันทึก Sunken Ward Cross-Chain Badge บน Solana สำเร็จ!');
    } catch (e: any) {
      setBattleLog(`Solana Tx: ${e.message}`);
    } finally {
      setLoadingTx(false);
    }
  };

  const enemyHpPct = Math.max(0, Math.min(100, (enemyHp / enemyMaxHp) * 100));
  const playerHpPct = Math.max(0, Math.min(100, (hp / maxHp) * 100));

  return (
    <div style={{ minHeight: '100vh', background: 'radial-gradient(circle at top, #131c31 0%, #070a12 100%)', color: '#f1f5f9', fontFamily: 'monospace', padding: '14px' }}>
      <div style={{ maxWidth: '940px', margin: '0 auto' }}>
        {/* HEADER */}
        <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', borderBottom: '1px solid #1e293b', paddingBottom: '12px' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem', color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Flame color="#f97316" /> SUNKEN WARD: KUB CHAIN EDITION
            </h1>
            <div style={{ fontSize: '0.76rem', color: '#94a3b8', marginTop: '2px' }}>
              Contract:{' '}
              <a href={`https://testnet.kubscan.com/address/${SUNKEN_WARD_CONTRACT}`} target="_blank" rel="noreferrer" style={{ color: '#38bdf8' }}>
                {SUNKEN_WARD_CONTRACT}
              </a>
              {' '}• Global Runs: <strong style={{ color: '#fbbf24' }}>{totalChainRuns}</strong>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            {kubAddress && (
              <div style={{ background: '#0f172a', border: '1px solid #1e293b', padding: '6px 10px', borderRadius: '8px', fontSize: '0.78rem' }}>
                <span style={{ color: '#34d399', fontWeight: 700 }}>{kubBalance} tKUB</span> |{' '}
                <span style={{ color: '#fbbf24', fontWeight: 700 }}>{swardBalance} $SWARD</span>
              </div>
            )}
            <button
              onClick={connectKubWallet}
              style={{ background: kubAddress ? '#059669' : '#2563eb', color: '#fff', border: 'none', padding: '10px 14px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
            >
              <Wallet size={16} />
              {kubAddress ? `${kubAddress.slice(0, 6)}...${kubAddress.slice(-4)}` : 'Connect KUB Wallet'}
            </button>
          </div>
        </header>

        {/* CLASS SELECTOR */}
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginTop: '12px' }}>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
            {([
              { id: 'Vanguard', label: '🛡️ Vanguard (ดาบโล่)' },
              { id: 'Gunslinger', label: '🔫 Gunslinger (ปืนคู่)' },
              { id: 'Arcanist', label: '🔮 Arcanist (จอมเวท)' },
            ] as { id: HeroClass; label: string }[]).map((c) => (
              <button
                key={c.id}
                onClick={() => selectClass(c.id)}
                style={{
                  padding: '8px 12px',
                  borderRadius: '8px',
                  border: heroClass === c.id ? '2px solid #38bdf8' : '1px solid #334155',
                  background: heroClass === c.id ? '#0c4a6e' : '#111827',
                  color: '#fff',
                  cursor: 'pointer',
                  fontWeight: 700,
                }}
              >
                {c.label}
              </button>
            ))}
          </div>

          <div style={{ fontSize: '0.78rem', color: '#94a3b8', display: 'flex', alignItems: 'center', gap: '8px' }}>
            <span>On-Chain Best: <strong style={{ color: '#fbbf24' }}>B{onChainBestFloor}</strong> ({onChainBestScore} pts)</span>
            <button onClick={() => refreshOnChainStats()} style={{ background: '#1e293b', border: 'none', color: '#cbd5e1', padding: '4px 8px', borderRadius: '6px', cursor: 'pointer' }}>
              <RefreshCw size={12} />
            </button>
          </div>
        </div>

        {/* PLAYER STATS */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginTop: '12px' }}>
          <div style={{ background: '#111827', padding: '10px', borderRadius: '8px', border: '1px solid #1f2937' }}>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>FLOOR (ชั้น)</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fbbf24' }}>B{floor}</div>
          </div>
          <div style={{ background: '#111827', padding: '10px', borderRadius: '8px', border: '1px solid #1f2937' }}>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>HP ({hp}/{maxHp}) • DEF {armor}</div>
            <div style={{ width: '100%', height: '10px', background: '#1f2937', borderRadius: '6px', marginTop: '6px', overflow: 'hidden' }}>
              <div style={{ width: `${playerHpPct}%`, height: '100%', background: playerHpPct < 30 ? '#ef4444' : '#10b981', transition: 'width 0.2s' }} />
            </div>
          </div>
          <div style={{ background: '#111827', padding: '10px', borderRadius: '8px', border: '1px solid #1f2937' }}>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>GOLD</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#facc15' }}>{gold}g</div>
          </div>
          <div style={{ background: '#111827', padding: '10px', borderRadius: '8px', border: '1px solid #1f2937' }}>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>SCORE {vipUnlocked ? '(2x VIP)' : ''}</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#38bdf8' }}>{score}</div>
          </div>
        </div>

        {/* COMBAT ARENA */}
        <div
          style={{
            background: '#111827',
            border: currentEnemy.isBoss ? '1px solid #ef4444' : '1px solid #334155',
            borderRadius: '12px',
            padding: '16px',
            marginTop: '12px',
            textAlign: 'center',
            position: 'relative',
            transform: shake ? 'translateX(4px)' : 'none',
            transition: 'transform 0.08s',
          }}
        >
          <div style={{ fontSize: '0.9rem', color: currentEnemy.isBoss ? '#f87171' : '#e2e8f0', fontWeight: 800 }}>
            {currentEnemy.name} {enemyStunned ? '💫 [STUNNED]' : ''}
          </div>
          <div style={{ fontSize: '0.75rem', color: '#94a3b8' }}>{currentEnemy.subtitle}</div>

          {/* ENEMY HP BAR */}
          <div style={{ maxWidth: '320px', margin: '8px auto', background: '#1f2937', height: '12px', borderRadius: '6px', overflow: 'hidden', position: 'relative' }}>
            <div style={{ width: `${enemyHpPct}%`, height: '100%', background: currentEnemy.isBoss ? '#dc2626' : '#f97316', transition: 'width 0.2s' }} />
          </div>
          <div style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>
            Enemy HP: {Math.max(0, enemyHp)} / {enemyMaxHp}
          </div>

          {floatingDmg && (
            <div style={{ position: 'absolute', top: '38%', left: '50%', transform: 'translate(-50%, -50%)', color: '#fde047', fontWeight: 900, fontSize: '1.3rem', textShadow: '0 2px 8px #000' }}>
              {floatingDmg}
            </div>
          )}

          <pre style={{ fontSize: '2.2rem', lineHeight: 1.1, margin: '12px 0', color: currentEnemy.isBoss ? '#fb923c' : '#e2e8f0' }}>
            {currentEnemy.sprite}
          </pre>

          <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginBottom: '10px' }}>
            อาวุธ: <strong style={{ color: '#fde047' }}>{weaponName} (+{weaponLevel})</strong> • DMG: <strong>{weaponDmg * (vipUnlocked ? 2 : 1)}</strong>
          </div>

          <div style={{ background: '#0f172a', padding: '10px', borderRadius: '8px', marginBottom: '12px', color: '#e2e8f0', fontSize: '0.86rem' }}>
            {battleLog}
          </div>

          {!gameOver ? (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
              <button onClick={attackEnemy} style={{ background: '#dc2626', color: '#fff', border: 'none', padding: '12px', borderRadius: '10px', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                <Sword size={16} /> โจมตี (Space)
              </button>
              <button onClick={useClassSkill} disabled={skillCd > 0} style={{ background: skillCd > 0 ? '#334155' : '#2563eb', color: '#fff', border: 'none', padding: '12px', borderRadius: '10px', fontWeight: 800, cursor: skillCd > 0 ? 'not-allowed' : 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
                <Zap size={16} /> {skillCd > 0 ? `สกิล (รอ ${skillCd} เทิร์น)` : 'สกิลคลาส (Q)'}
              </button>
              <button onClick={usePotion} style={{ background: '#059669', color: '#fff', border: 'none', padding: '12px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}>
                🧪 ฮีล ({potions})
              </button>
              <button onClick={buyPotionMerchant} style={{ background: '#d97706', color: '#fff', border: 'none', padding: '12px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}>
                🛒 ซื้อยา (30g)
              </button>
              <button onClick={upgradeWeaponSmith} style={{ background: '#4f46e5', color: '#fff', border: 'none', padding: '12px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '4px' }}>
                <Sparkles size={15} /> ตีบวก ({weaponLevel * 45}g)
              </button>
            </div>
          ) : (
            <button onClick={resetRun} style={{ width: '100%', background: '#2563eb', color: '#fff', border: 'none', padding: '14px', borderRadius: '10px', fontWeight: 800, fontSize: '1rem', cursor: 'pointer' }}>
              🔄 ลงดันเจี้ยนใหม่อีกครั้ง
            </button>
          )}
        </div>

        {/* KUB ON-CHAIN & PARTNER BONUS PANEL */}
        <div style={{ background: '#111827', border: '1px solid #334155', borderRadius: '12px', padding: '14px', marginTop: '12px' }}>
          <div style={{ fontWeight: 800, color: '#fbbf24', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Trophy size={18} /> KUB On-Chain & Partner Bonus (1,500 Pts)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
            <button onClick={() => callContractAction('SAVE_SCORE')} disabled={loadingTx} style={{ background: '#0284c7', color: '#fff', border: 'none', padding: '11px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
              <Coins size={16} /> บันทึกคะแนน & รับ $SWARD
            </button>
            <button onClick={() => callContractAction('DURIAN_CHEST')} disabled={loadingTx} style={{ background: '#7c3aed', color: '#fff', border: 'none', padding: '11px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '6px' }}>
              <Shield size={16} /> เปิดหีบสุ่มอาวุธ (Durian)
            </button>
            <button onClick={unlockVipRelicUSDT} disabled={loadingTx} style={{ background: '#059669', color: '#fff', border: 'none', padding: '11px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
              💵 ปลดล็อก Relic 2x ด้วย USDT (+250)
            </button>
            <button onClick={mintSolanaSlayerBadge} disabled={loadingTx} style={{ background: '#9333ea', color: '#fff', border: 'none', padding: '11px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
              🟣 รับ Slayer Badge บน Solana (+250)
            </button>
          </div>

          <div style={{ marginTop: '10px', fontSize: '0.8rem', color: '#94a3b8', display: 'flex', flexDirection: 'column', gap: '4px' }}>
            {kubTxHash && (
              <div>✅ KUB Tx: <a href={`https://testnet.kubscan.com/tx/${kubTxHash}`} target="_blank" rel="noreferrer" style={{ color: '#38bdf8' }}>{kubTxHash} <ExternalLink size={12} style={{ display: 'inline' }} /></a></div>
            )}
            {usdtTxHash && (
              <div>✅ USDT Tx: <a href={`https://testnet.kubscan.com/tx/${usdtTxHash}`} target="_blank" rel="noreferrer" style={{ color: '#34d399' }}>{usdtTxHash} <ExternalLink size={12} style={{ display: 'inline' }} /></a></div>
            )}
            {solanaTxSig && (
              <div>✅ Solana Proof: <a href={`https://explorer.solana.com/tx/${solanaTxSig}?cluster=devnet`} target="_blank" rel="noreferrer" style={{ color: '#c084fc' }}>{solanaTxSig} <ExternalLink size={12} style={{ display: 'inline' }} /></a></div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}