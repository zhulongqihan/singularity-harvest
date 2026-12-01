export type CrystalType = 'cyan' | 'gold' | 'volatile' | 'comet'
export interface Point { x: number; y: number }
export interface Body extends Point { vx: number; vy: number }
export interface Crystal extends Body {
  id: number; type: CrystalType; hp: number; maxHp: number; radius: number
  angle: number; spin: number; flash: number; vulnerable: boolean; trail: Point[]
}
export interface Particle extends Body { angle: number; size: number; life: number; maxLife: number; color: string }
export interface Shockwave extends Point { radius: number; maxRadius: number; life: number; maxLife: number; color: string }
export interface Projectile extends Body { life: number; hit: Set<number> }
export interface LightningArc { from: Point; to: Point; life: number; maxLife: number; color: string; beam: boolean; beamCombo: number }
export interface Satellite extends Point { angle: number; cooldown: number }
export interface LootOrb extends Body { dust: number; cores: number; age: number; color: string }
export interface FloatingText extends Point { text: string; life: number; color: string }
export interface Well extends Point { life: number; maxLife: number }
export interface CometWarning extends Point { life: number; vx: number; vy: number }
export interface SimEvent { type: 'charge' | 'release' | 'collapse' | 'shatter' | 'comet' | 'collect' | 'end'; value: number }
