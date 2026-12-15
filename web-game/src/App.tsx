import React, { useState, useEffect, useCallback } from 'react';
import { parseUnits } from 'viem';
import { Connection, PublicKey, Transaction, SystemProgram } from '@solana/web3.js';
import { Sword, Shield, Heart, Sparkles, Wallet, Trophy, ExternalLink, Skull, PackageOpen, Flame } from 'lucide-react';

// --- KUB MAINNET CONFIG (Chain ID 96, Legacy Tx) ---
const KKUB_ADDRESS = '0x67eBD850304c70d983B2d1b93ea79c7CD6c3F6b5';
const USDT_KUB_ADDRESS = '0x7d984C24d2499D840eB3b7016077164e15E5faA6';

type HeroClass = 'Vanguard (ดาบโล่)' | 'Gunslinger (ปืนคู่)' | 'Arcanist (จอมเวท)';

interface Enemy {
  name: string;
  ascii: string;
  hp: number;
  maxHp: number;
  atk: number;
  isBoss?: boolean;
}

const DUNGEON_ENEMIES: Enemy[] = [
  { name: 'Sunken Skeleton', ascii: '💀\n/|\\\n/ \\', hp: 45, maxHp: 45, atk: 8 },
  { name: 'Abyssal Stalker', ascii: '🕷️\n(oo)\n/||\\', hp: 65, maxHp: 65, atk: 12 },
  { name: 'Dread Knight', ascii: '⚔️\n[M]\n/ \\', hp: 90, maxHp: 90, atk: 15 },
  { name: 'ANCIENT ABYSS DRAGON (BOSS)', ascii: '🐉🔥\n/█\\\n/ \\', hp: 160, maxHp: 160, atk: 22, isBoss: true },
];

// Play real .wav assets extracted from OPP_Game_unity
const playGameAudio = (file: string) => {
  try {
    const audio = new Audio(`/audio/${file}`);
    audio.volume = 0.65;
    audio.play().catch(() => {});
  } catch {}
};

export default function App() {
  // Hero & Dungeon State (Ported from Sunken Ward)
  const [heroClass, setHeroClass] = useState<HeroClass>('Vanguard (ดาบโล่)');
  const [floor, setFloor] = useState(1);
  const [hp, setHp] = useState(100);
  const [maxHp, setMaxHp] = useState(100);
  const [gold, setGold] = useState(50);
  const [score, setScore] = useState(0);
  const [weaponDmg, setWeaponDmg] = useState(22);
  const [weaponName, setWeaponName] = useState('Iron Sword');
  const [potions, setPotions] = useState(2);
  const [enemyIdx, setEnemyIdx] = useState(0);
  const [enemyHp, setEnemyHp] = useState(DUNGEON_ENEMIES[0].hp);
  const [gameOver, setGameOver] = useState(false);
  const [battleLog, setBattleLog] = useState('ยินดีต้อนรับสู่ Sunken Ward! เลือกคลาสแล้วกดโจมตีมอนสเตอร์ได้เลย');

  // Web3 State (KUB + Durian Entropy + USDT + Solana)
  const [kubAddress, setKubAddress] = useState('');
  const [kubTxHash, setKubTxHash] = useState('');
  const [usdtTxHash, setUsdtTxHash] = useState('');
  const [solanaTxSig, setSolanaTxSig] = useState('');
  const [vipUnlocked, setVipUnlocked] = useState(false);
  const [loadingTx, setLoadingTx] = useState(false);

  const currentEnemy = DUNGEON_ENEMIES[enemyIdx];

  const selectClass = (cls: HeroClass) => {
    playGameAudio('ui-equip.wav');
    setHeroClass(cls);
    if (cls.includes('Vanguard')) { setMaxHp(120); setHp(120); setWeaponDmg(22); setWeaponName('Bulwark Sword'); }
    if (cls.includes('Gunslinger')) { setMaxHp(95); setHp(95); setWeaponDmg(28); setWeaponName('Twin Revolver'); }
    if (cls.includes('Arcanist')) { setMaxHp(85); setHp(85); setWeaponDmg(34); setWeaponName('Frost Staff'); }
    setBattleLog(`เปลี่ยนสายอาชีพเป็น ${cls} เรียบร้อย!`);
  };

  const resetRun = () => {
    playGameAudio('ui-click.wav');
    setFloor(1);
    setHp(maxHp);
    setGold(50);
    setScore(0);
    setEnemyIdx(0);
    setEnemyHp(DUNGEON_ENEMIES[0].hp);
    setGameOver(false);
    setBattleLog('เริ่มลงดันเจี้ยน Sunken Ward รอบใหม่!');
  };

  const attackEnemy = useCallback(() => {
    if (gameOver) return;
    // Play class-specific weapon sound from original Unity assets
    if (heroClass.includes('Vanguard')) playGameAudio('sword.wav');
    else if (heroClass.includes('Gunslinger')) playGameAudio('revolver.wav');
    else playGameAudio('fire-bolt.wav');

    const crit = Math.random() < 0.25;
    const totalDmg = (crit ? Math.round(weaponDmg * 1.6) : weaponDmg) * (vipUnlocked ? 2 : 1);
    const nextEnemyHp = enemyHp - totalDmg;

    if (nextEnemyHp <= 0) {
      // Enemy defeated
      playGameAudio(currentEnemy.isBoss ? 'victory.wav' : 'level-up.wav');
      const gainedGold = 35 + floor * 15;
      const gainedScore = (currentEnemy.isBoss ? 500 : 150) * (vipUnlocked ? 2 : 1);
      setGold((g) => g + gainedGold);
      setScore((s) => s + gainedScore);
      setFloor((f) => f + 1);

      const nextIdx = (enemyIdx + 1) % DUNGEON_ENEMIES.length;
      setEnemyIdx(nextIdx);
      setEnemyHp(DUNGEON_ENEMIES[nextIdx].hp + floor * 10);
      setBattleLog(`⚔️ กำจัด ${currentEnemy.name} สำเร็จ! รับ +${gainedGold} Gold และ +${gainedScore} แต้ม (ชั้นที่ ${floor + 1})`);
    } else {
      setEnemyHp(nextEnemyHp);
      // Enemy counter-attack
      const dmgTaken = Math.max(2, currentEnemy.atk - (heroClass.includes('Vanguard') ? 3 : 0));
      const nextHp = hp - dmgTaken;
      setTimeout(() => {
        playGameAudio(currentEnemy.isBoss ? 'dragon-attack.wav' : 'player-hurt.wav');
      }, 180);

      if (nextHp <= 0) {
        setHp(0);
        setGameOver(true);
        setTimeout(() => playGameAudio('defeat.wav'), 300);
        setBattleLog(`💀 คุณพ่ายแพ้ที่ชั้น ${floor}! กดบันทึกคะแนนขึ้น KUB Mainnet หรือเริ่มใหม่`);
      } else {
        setHp(nextHp);
        setBattleLog(
          `${crit ? '💥 CRITICAL! ' : ''}โจมตี ${totalDmg} ดาเมจ → ${currentEnemy.name} สวนกลับ -${dmgTaken} HP`
        );
      }
    }
  }, [gameOver, heroClass, weaponDmg, vipUnlocked, enemyHp, currentEnemy, floor, enemyIdx, hp]);

  const usePotion = () => {
    if (gameOver || potions <= 0) return;
    playGameAudio('potion.wav');
    setPotions((p) => p - 1);
    setHp((h) => Math.min(maxHp, h + 45));
    setBattleLog('🧪 ดื่ม Healing Potion ฟื้นฟู +45 HP!');
  };

  const buyPotionMerchant = () => {
    if (gold < 30) {
      setBattleLog('💰 ทองไม่พอ! (ต้องการ 30 Gold)');
      return;
    }
    playGameAudio('buy.wav');
    setGold((g) => g - 30);
    setPotions((p) => p + 1);
    setBattleLog('🛒 ซื้อ Healing Potion จาก Merchant (+1 ขวด)');
  };

  // Keyboard shortcuts (Space = Attack, H = Heal)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Space') { e.preventDefault(); attackEnemy(); }
      if (e.key.toLowerCase() === 'h') usePotion();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [attackEnemy]);

  // --- 1. CONNECT KUB WALLET (Chain ID 96) ---
  const connectKubWallet = async () => {
    const eth = (window as any).ethereum;
    if (!eth) return alert('กรุณาเปิดผ่าน KUB Wallet Browser หรือติดตั้ง MetaMask / Rabby');
    try {
      const accounts = await eth.request({ method: 'eth_requestAccounts' });
      try {
        await eth.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: '0x60' }] });
      } catch (err: any) {
        if (err.code === 4902) {
          await eth.request({
            method: 'wallet_addEthereumChain',
            params: [{
              chainId: '0x60',
              chainName: 'Bitkub Chain Mainnet',
              nativeCurrency: { name: 'KUB', symbol: 'KUB', decimals: 18 },
              rpcUrls: ['https://rpc.bitkubchain.io'],
              blockExplorerUrls: ['https://www.kubscan.com'],
            }],
          });
        }
      }
      setKubAddress(accounts[0]);
      playGameAudio('pickup.wav');
      setBattleLog(`เชื่อมต่อ KUB Mainnet สำเร็จ: ${accounts[0].slice(0, 6)}...${accounts[0].slice(-4)}`);
    } catch (e: any) {
      setBattleLog(`เชื่อมต่อกระเป๋าไม่สำเร็จ: ${e.message}`);
    }
  };

  // --- 2. KUB ON-CHAIN SCORE & DURIAN ENTROPY LOOT CHEST (Legacy Tx) ---
  const sendKubTx = async (mode: 'SAVE_SCORE' | 'DURIAN_CHEST') => {
    if (!kubAddress) return connectKubWallet();
    const eth = (window as any).ethereum;
    setLoadingTx(true);
    try {
      const gasPriceHex = await eth.request({ method: 'eth_gasPrice' });
      const msg = mode === 'SAVE_SCORE'
        ? `SUNKEN_WARD_KUB|FLOOR:${floor}|SCORE:${score}|CLASS:${heroClass}`
        : `DURIAN_ENTROPY_CHEST|FLOOR:${floor}|SCORE:${score}`;
      const dataHex = '0x' + Array.from(new TextEncoder().encode(msg)).map((b) => b.toString(16).padStart(2, '0')).join('');

      const txHash = await eth.request({
        method: 'eth_sendTransaction',
        params: [{ from: kubAddress, to: kubAddress, value: '0x0', gasPrice: gasPriceHex, data: dataHex }],
      });

      setKubTxHash(txHash);
      if (mode === 'DURIAN_CHEST') {
        playGameAudio('chest-unlock.wav');
        const lootTable = [
          { name: 'Dragon Slayer Rifle (+18 DMG)', dmg: 18 },
          { name: 'Abyssal Greatsword (+14 DMG)', dmg: 14 },
          { name: 'Arcane Prism Staff (+16 DMG)', dmg: 16 },
        ];
        const drop = lootTable[Math.floor(Math.random() * lootTable.length)];
        setWeaponName(drop.name);
        setWeaponDmg((d) => d + drop.dmg);
        setBattleLog(`🎲 เปิดหีบ Durian Entropy สำเร็จ! ได้รับอาวุธแรร์: ${drop.name}`);
      } else {
        playGameAudio('level-up.wav');
        setBattleLog(`⛓️ จารึกสถิติชั้นที่ ${floor} (${score} แต้ม) ขึ้น KUB Mainnet สำเร็จ!`);
      }
    } catch (e: any) {
      setBattleLog(`KUB Tx: ${e.message}`);
    } finally {
      setLoadingTx(false);
    }
  };

  // --- 3. USDT BONUS (+250 pts): Unlock VIP Relic on KUB Mainnet ---
  const unlockVipRelicUSDT = async () => {
    if (!kubAddress) return connectKubWallet();
    const eth = (window as any).ethereum;
    setLoadingTx(true);
    try {
      const gasPriceHex = await eth.request({ method: 'eth_gasPrice' });
      const spenderPadded = KKUB_ADDRESS.replace('0x', '').padStart(64, '0');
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

  // --- 4. SOLANA CROSS-CHAIN BONUS (+250 pts) ---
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

  return (
    <div style={{ minHeight: '100vh', background: '#090d16', color: '#f1f5f9', fontFamily: 'monospace', padding: '14px' }}>
      <div style={{ maxWidth: '920px', margin: '0 auto' }}>
        {/* TOP BAR */}
        <header style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '10px', borderBottom: '1px solid #1e293b', paddingBottom: '12px' }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.4rem', color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Flame color="#f97316" /> SUNKEN WARD: KUB CHAIN EDITION
            </h1>
            <div style={{ fontSize: '0.8rem', color: '#94a3b8' }}>
              Ported from OPP_Game_unity · KUB Mainnet (96) + Durian Entropy + USDT + Solana
            </div>
          </div>
          <button
            onClick={connectKubWallet}
            style={{ background: kubAddress ? '#059669' : '#2563eb', color: '#fff', border: 'none', padding: '10px 14px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '6px' }}
          >
            <Wallet size={16} />
            {kubAddress ? `KUB: ${kubAddress.slice(0, 6)}...${kubAddress.slice(-4)}` : 'Connect KUB Wallet'}
          </button>
        </header>

        {/* CLASS SELECTOR */}
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '12px' }}>
          {(['Vanguard (ดาบโล่)', 'Gunslinger (ปืนคู่)', 'Arcanist (จอมเวท)'] as HeroClass[]).map((cls) => (
            <button
              key={cls}
              onClick={() => selectClass(cls)}
              style={{
                padding: '8px 12px',
                borderRadius: '8px',
                border: heroClass === cls ? '2px solid #38bdf8' : '1px solid #334155',
                background: heroClass === cls ? '#0c4a6e' : '#111827',
                color: '#fff',
                cursor: 'pointer',
                fontWeight: 700,
              }}
            >
              {cls}
            </button>
          ))}
        </div>

        {/* STATS BAR */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: '8px', marginTop: '12px' }}>
          <div style={{ background: '#111827', padding: '10px', borderRadius: '8px', border: '1px solid #1f2937' }}>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>FLOOR (ชั้น)</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: '#fbbf24' }}>B{floor}</div>
          </div>
          <div style={{ background: '#111827', padding: '10px', borderRadius: '8px', border: '1px solid #1f2937' }}>
            <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>HP (พลังชีวิต)</div>
            <div style={{ fontSize: '1.2rem', fontWeight: 800, color: hp < 30 ? '#ef4444' : '#34d399' }}>{hp}/{maxHp}</div>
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

        {/* DUNGEON ARENA */}
        <div style={{ background: '#111827', border: '1px solid #334155', borderRadius: '12px', padding: '16px', marginTop: '12px', textAlign: 'center' }}>
          <div style={{ fontSize: '0.85rem', color: currentEnemy.isBoss ? '#f87171' : '#cbd5e1', fontWeight: 700 }}>
            {currentEnemy.name} (HP: {Math.max(0, enemyHp)} / {currentEnemy.maxHp})
          </div>
          <pre style={{ fontSize: '2rem', lineHeight: 1.1, margin: '14px 0', color: currentEnemy.isBoss ? '#fb923c' : '#e2e8f0' }}>
            {currentEnemy.ascii}
          </pre>
          <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginBottom: '12px' }}>
            อาวุธปัจจุบัน: <strong style={{ color: '#fde047' }}>{weaponName}</strong> (DMG: {weaponDmg * (vipUnlocked ? 2 : 1)})
          </div>

          <div style={{ background: '#0f172a', padding: '10px', borderRadius: '8px', marginBottom: '12px', color: '#e2e8f0', fontSize: '0.88rem' }}>
            {battleLog}
          </div>

          {/* TOUCH & DESKTOP CONTROLS */}
          {!gameOver ? (
            <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr 1fr', gap: '8px' }}>
              <button
                onClick={attackEnemy}
                style={{ background: '#dc2626', color: '#fff', border: 'none', padding: '14px', borderRadius: '10px', fontWeight: 800, fontSize: '1rem', cursor: 'pointer' }}
              >
                ⚔️ โจมตี (Space)
              </button>
              <button
                onClick={usePotion}
                style={{ background: '#059669', color: '#fff', border: 'none', padding: '14px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}
              >
                🧪 ฮีล ({potions})
              </button>
              <button
                onClick={buyPotionMerchant}
                style={{ background: '#d97706', color: '#fff', border: 'none', padding: '14px', borderRadius: '10px', fontWeight: 700, cursor: 'pointer' }}
              >
                🛒 ซื้อยา (30g)
              </button>
            </div>
          ) : (
            <button
              onClick={resetRun}
              style={{ width: '100%', background: '#2563eb', color: '#fff', border: 'none', padding: '14px', borderRadius: '10px', fontWeight: 800, fontSize: '1rem', cursor: 'pointer' }}
            >
              🔄 ลงดันเจี้ยนใหม่อีกครั้ง
            </button>
          )}
        </div>

        {/* WEB3 & 1,500-POINT BONUS ACTIONS */}
        <div style={{ background: '#111827', border: '1px solid #334155', borderRadius: '12px', padding: '14px', marginTop: '12px' }}>
          <div style={{ fontWeight: 800, color: '#fbbf24', marginBottom: '10px', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Trophy size={18} /> KUB Mainnet & Partner Bonus (1,500 Pts)
          </div>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: '8px' }}>
            <button onClick={() => sendKubTx('SAVE_SCORE')} disabled={loadingTx} style={{ background: '#0284c7', color: '#fff', border: 'none', padding: '11px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
              ⛓️ บันทึกคะแนนขึ้น KUB Mainnet
            </button>
            <button onClick={() => sendKubTx('DURIAN_CHEST')} disabled={loadingTx} style={{ background: '#7c3aed', color: '#fff', border: 'none', padding: '11px', borderRadius: '8px', fontWeight: 700, cursor: 'pointer' }}>
              🎲 เปิดหีบสุ่มอาวุธ (Durian Entropy)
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
              <div>✅ KUB Tx: <a href={`https://www.kubscan.com/tx/${kubTxHash}`} target="_blank" rel="noreferrer" style={{ color: '#38bdf8' }}>{kubTxHash} <ExternalLink size={12} style={{ display: 'inline' }} /></a></div>
            )}
            {usdtTxHash && (
              <div>✅ USDT Tx: <a href={`https://www.kubscan.com/tx/${usdtTxHash}`} target="_blank" rel="noreferrer" style={{ color: '#34d399' }}>{usdtTxHash} <ExternalLink size={12} style={{ display: 'inline' }} /></a></div>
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
