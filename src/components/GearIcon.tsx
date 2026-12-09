import { weaponKind, type Rarity, type Slot, type WeaponKind } from '../../shared/game'

/** 部位ごとの形 (兜 / 鎧 / 靴 / 剣)。色はレア度 (CSS の --rc) で塗る */
const PATHS: Record<Slot, string> = {
  head: 'M4 15a8 8 0 0116 0v3H4zM12 7V4M9 18v-4h6v4M2.5 18h19',
  body: 'M8 3l4 2 4-2 4 3-2 4v10H6V10L4 6zM12 5v15M8 11h8',
  feet: 'M7 3h5v9l7 3.5V20H5V3M5 16h14M9 7h3',
  weapon: 'M14.5 3H21v6.5L10.5 20 4 13.5zM6.5 16.5L3 20M5 12l7 7M14 10l-3 3',
}
/** 武器の種類ごとの形 (名前で決まる) */
const WEAPON_PATHS: Record<WeaponKind, string> = {
  sword: PATHS.weapon,
  spear: 'M3 21L15.5 8.5M13 6.5L21 3l-3.5 8zM5.5 16l2.5 2.5',
  bow: 'M8 3c7 3 7 15 0 18M8 3v18M3 12h17M17 9.5l3 2.5-3 2.5M3 12l-1-2M3 12l-1 2',
  axe: 'M4 21L16 9M12 5c3-2 7-1 8 2s0 6-2 7zM14 7l3 3',
  staff: 'M5 21L15 11M19 8a3 3 0 11-4-4 3 3 0 014 4zM12 3.5l.5-1.5M21.5 11l1.5.5',
  dagger: 'M12 6l6-3-3 6-5 5-3-3zM6 12l6 6M4.5 17.5l2 2M5 19l-2 2',
  hammer: 'M4 21l9-9M9 5l4-3 9 9-3 4-4-1-5-5z',
}

export function GearIcon({ slot, rarity, name, size = 28 }: { slot: Slot; rarity?: Rarity; name?: string; size?: number }) {
  const d = slot === 'weapon' && name ? WEAPON_PATHS[weaponKind(name)] : PATHS[slot]
  return (
    <svg
      className={`gear-icon ${rarity ? `r-${rarity}` : 'vacant'}`}
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  )
}
