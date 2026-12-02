import type { Crystal, Point } from '../game/entities'
import type { Simulation } from '../game/simulation'
import { makeAccretionPlate } from './accretion'
import { deepSpace, supernovaRemnant } from './deepSpace'
import { anomalyField } from './anomaly'
import { anticipation, chargeProgress, comboPreview, floatingLabels, lightning, shockwave } from './combatFeedback'
import { spacetimeGrid } from './spacetimeGrid'

const TAU = Math.PI * 2
const hues = { cyan: '#4df0ff', gold: '#ffd15c', volatile: '#ff4668', comet: '#c86bff' }
const spriteRadius = { cyan: 9, gold: 14, volatile: 11, comet: 16 }
let accretionPlate: HTMLCanvasElement | undefined
let remnantPlate: HTMLCanvasElement | undefined

function disk(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string) {
  ctx.fillStyle=fill
  ctx.beginPath();ctx.arc(x,y,r,0,TAU);ctx.fill()
}
function ellipse(ctx: CanvasRenderingContext2D, x: number,y: number,rx: number,ry: number, angle: number, start: number,end: number, color: string, width: number) {
  ctx.beginPath()
  ctx.ellipse(x,y,rx,ry,angle,start,end)
  ctx.strokeStyle=color;ctx.lineWidth=width;ctx.stroke()
}
function path(ctx: CanvasRenderingContext2D, points: readonly Point[], close = false) {
  if(!points.length) return
  ctx.beginPath();ctx.moveTo(points[0].x,points[0].y)
  for(let i=1;i<points.length;i++)ctx.lineTo(points[i].x,points[i].y)
  if(close)ctx.closePath()
}
function glowSprite(color: string) {
  const canvas = document.createElement('canvas')
  canvas.width=canvas.height=128
  const ctx=canvas.getContext('2d')!
  const glow=ctx.createRadialGradient(64,64,0,64,64,64)
  glow.addColorStop(0,color+'ee'); glow.addColorStop(.08,color+'b0')
  glow.addColorStop(.26,color+'45');glow.addColorStop(.55,color+'16');glow.addColorStop(1,color+'00')
  ctx.fillStyle=glow;ctx.fillRect(0,0,128,128)
  return canvas
}

export class Renderer {
  private readonly ctx: CanvasRenderingContext2D
  private readonly crystalAtlas=new Map<string,HTMLCanvasElement>()
  private readonly halo = new Map<string,HTMLCanvasElement>()
  private readonly plate: HTMLCanvasElement
  private readonly bloom: HTMLCanvasElement
  private sky!: HTMLCanvasElement
  private parallax={x:0,y:0,targetX:0,targetY:0,last:0}
  private readonly reducedMotion=window.matchMedia('(prefers-reduced-motion: reduce)')
  private w=1
  private h=1
  private dpr=0
  constructor(private canvas: HTMLCanvasElement,private fixedSize?:{width:number;height:number}) {
    this.ctx=canvas.getContext('2d',{alpha:false})!
    this.plate=accretionPlate??=makeAccretionPlate()
    this.bloom=document.createElement('canvas')
    this.bloom.width=490;this.bloom.height=325
    const b=this.bloom.getContext('2d')!
    b.filter='blur(5px)'; b.drawImage(this.plate,0,0,490,325)
    this.resize()
  }
  resize() {
    const w=this.fixedSize?.width??(this.canvas.clientWidth||window.innerWidth)
    const h=this.fixedSize?.height??(this.canvas.clientHeight||window.innerHeight)
    const dpr=this.fixedSize?1:Math.min(2.5,window.devicePixelRatio||1)
    if(w===this.w&&h===this.h&&dpr===this.dpr)return
    this.w=w;this.h=h;this.dpr=dpr
    this.canvas.width=Math.round(w*dpr);this.canvas.height=Math.round(h*dpr)
    this.ctx.setTransform(dpr,0,0,dpr,0,0)
    this.sky=deepSpace(w,h)
  }
  private glow(x:number,y:number,r:number,color:string,alpha=1) {
    let sprite=this.halo.get(color)
    if(!sprite){sprite=glowSprite(color);this.halo.set(color,sprite)}
    const c=this.ctx,prev=c.globalAlpha
    c.globalAlpha=prev*alpha
    c.drawImage(sprite,x-r,y-r,r*2,r*2)
    c.globalAlpha=prev
  }
  private skyFrame(dx=0,dy=0,pad=0) {
    const c=this.ctx
    c.setTransform(this.dpr,0,0,this.dpr,0,0)
    c.globalAlpha=1;c.globalCompositeOperation='source-over'
    c.drawImage(this.sky,-pad+dx,-pad+dy,this.w+pad*2,this.h+pad*2)
  }
  backdrop(_time: number) { this.skyFrame() }
  private blackHole(x:number,y:number,scale:number) {
    const c=this.ctx,w=this.plate.width*scale,h=this.plate.height*scale
    c.drawImage(this.plate,x-w/2,y-h/2,w,h)
    c.globalCompositeOperation='lighter';c.globalAlpha=.54
    c.drawImage(this.bloom,x-w/2,y-h/2,w,h)
    c.globalAlpha=1;c.globalCompositeOperation='source-over'
  }
  setParallax(nx:number,ny:number) {
    this.parallax.targetX=14*Math.max(-1,Math.min(1,Number.isFinite(nx)?nx:0))
    this.parallax.targetY=14*Math.max(-1,Math.min(1,Number.isFinite(ny)?ny:0))
  }
  title(time: number) {
    const p=this.parallax
    const blend=1-Math.exp(-7*Math.min(.08,Math.max(0,time-p.last)))
    p.last=time
    p.x+=(p.targetX-p.x)*blend;p.y+=(p.targetY-p.y)*blend
    const dx=this.reducedMotion.matches?0:p.x,dy=this.reducedMotion.matches?0:p.y
    this.skyFrame(-dx*.36,-dy*.36,7)
    const c=this.ctx, portrait=this.w/this.h<.95
    const x=this.w*(portrait?.55:.69)+dx,y=this.h*(portrait?.29:.48)+dy
    const scale=portrait?this.w/570:Math.min(this.w/1150,this.h/605)
    c.save();c.translate(x,y)
    c.rotate(-.25)
    c.scale(1,.48)
    this.glow(0,0,scale*420,'#c16b39',.37)
    c.restore()
    // Sparse tidal debris follows longer, slanted orbits outside the hot disk.
    c.save();c.translate(x,y);c.rotate(-.25);c.scale(scale,scale)
    for(let i=0;i<185;i++){
      const phase=i*2.39996+time*(.005+(i%6)*.0012)
      const radius=138+((i*281)%285)
      const ox=Math.cos(phase)*radius, oy=Math.sin(phase)*radius*(.16+.034*Math.sin(i))
      const lum=.16+.34*(.5+.5*Math.sin(i*1.64))
      ellipse(c,0,0,radius,radius*.15,Math.sin(i)*.03,phase,phase+.004+(i%12)*.0009,'rgba(227,168,112,'+lum+')',i%9===0?1.15:.58)
      if(i%13===0) this.glow(ox,oy,3,'#ffa359',.7)
    }
    c.restore()
    this.blackHole(x,y,scale)
  }

  private core(x:number,y:number,r:number,time:number,power:number, saw=false) {
    const c=this.ctx
    this.glow(x,y,r*(4.2+power*.9),'#42ddeb',.53)
    if(r>=13)this.blackHole(x,y,r/78)
    c.save();c.translate(x,y)
    const phase=time*(1.4+power*.8)
    for(let i=0;i<8;i++){
      const rr=r*(1.12+i*.15)
      const start=phase*(i%2?1:-.72)+i*1.84
      ellipse(c,0,0,rr,rr*(.68+i%3*.11),-.34,start,start+1.35+i%3*.54,
        i%3===0?'#ffd183':i%2===0?'#7befff':'#278798',i===2?1.8:.8)
    }
    if(saw)for(let i=0;i<3;i++){
      const a=phase*3+i*TAU/3
      ellipse(c,0,0,r*2.3,r*2.3,0,a,a+.72,'#8af9ff',2.2)
    }
    if(r<13)disk(c,0,0,r,'#020308')
    ellipse(c,0,0,r+.65,r+.65,0,0,TAU,'#d8fdff',1.05)
    ellipse(c,0,0,r+2.6,r+2.6,0,phase,phase+3.2,'#ffcd87',1.15)
    c.restore()
  }
  private crystalSprite(type:Crystal['type'],flash:boolean,cracked:boolean) {
    const r=spriteRadius[type]
    const key=type+'-'+Number(flash)+'-'+Number(cracked)
    let image=this.crystalAtlas.get(key)
    if(image)return image
    const extent=Math.ceil(r*(type==='comet'?5.1:1.55))+2
    image=document.createElement('canvas')
    image.width=image.height=extent*4
    const c=image.getContext('2d')!,col=hues[type]
    c.scale(2,2);c.translate(extent,extent)
    let points:Point[]=[]
    if(type==='comet'){
      const t=c.createLinearGradient(-r*5,0,0,0)
      t.addColorStop(0,'#c86bff00');t.addColorStop(.75,'#c86bff95');t.addColorStop(1,'#ffe2b8')
      c.fillStyle=t
      path(c,[{x:-r*5,y:0},{x:0,y:-r*.57},{x:r,y:0},{x:0,y:r*.57}],true);c.fill()
      points=[{x:1.4*r,y:0},{x:-r*.25,y:r*.62},{x:-r*1.4,y:0},{x:-r*.25,y:-r*.62}]
    }else{
      const n=type==='gold'?8:6
      for(let i=0;i<n;i++){
        const a=i*TAU/n
        const rr=type==='volatile'?(i%2?r*.52:r*1.22):type==='gold'&&i%2?r*.65:r
        points.push({x:Math.cos(a)*rr,y:Math.sin(a)*rr})
      }
    }
    // Every emulsion carries the same clipped corner. Keep it in object
    // space so the tell rotates with the fragment instead of tracking the HUD.
    const tip=points[0],before=points[points.length-1],after=points[1]
    const cutA={x:tip.x+(before.x-tip.x)*.30,y:tip.y+(before.y-tip.y)*.30}
    const cutB={x:tip.x+(after.x-tip.x)*.30,y:tip.y+(after.y-tip.y)*.30}
    points.splice(0,1,cutA,cutB)
    path(c,points,true);c.fillStyle=flash?'#efffff':type==='cyan'?'#14596c':type==='gold'?'#89601c':type==='comet'?'#743799':'#8b2239';c.fill()
    c.strokeStyle=flash?'white':col;c.lineWidth=1.35;c.stroke()
    const inner=points.map(p=>({x:p.x*.52-r*.08,y:p.y*.52-r*.12}))
    path(c,inner,true);c.strokeStyle=flash?'white':col+'cc';c.lineWidth=.84;c.stroke()
    for(let i=0;i<points.length;i++){
      const j=(i+1)%points.length
      path(c,[points[i],points[j],inner[j],inner[i]],true)
      c.fillStyle=col+(i%3===0?'8d':i%3===1?'38':'0a');c.fill()
      c.beginPath();c.moveTo(points[i].x,points[i].y);c.lineTo(inner[i].x,inner[i].y);c.strokeStyle=col+'91';c.stroke()
    }
    c.beginPath();c.moveTo(cutA.x,cutA.y);c.lineTo(cutB.x,cutB.y)
    c.strokeStyle='#f2f2db';c.lineWidth=1;c.stroke()
    if(cracked){
      path(c,[{x:-r*.6,y:-r*.5},{x:-r*.12,y:-r*.34},{x:-r*.22,y:0},{x:r*.14,y:r*.12},{x:r*.22,y:r*.74}]);c.strokeStyle='#ffedcc';c.stroke()
    }
    this.crystalAtlas.set(key,image)
    return image
  }
  private crystal(o: Crystal,time:number) {
    const c=this.ctx,col=hues[o.type],r=o.radius
    const flash=o.flash>0
    if(o.trail.length>1){
      path(c,o.trail);c.lineTo(o.x,o.y)
      c.strokeStyle=col+'40';c.lineWidth=o.type==='comet'?2.5:1;c.stroke()
    }
    this.glow(o.x,o.y,r*3.8,col,o.type==='comet'?.64:.40)
    c.save()
    c.translate(o.x+(flash?Math.sin(time*100+o.id)*1.5:0),o.y)
    const angle=o.type==='comet'?Math.atan2(o.vy,o.vx):o.angle
    c.rotate(angle)
    const image=this.crystalSprite(o.type,flash,o.hp<o.maxHp*.5)
    const size=image.width/2*r/spriteRadius[o.type]
    const pulse=o.type==='volatile'?1+.052*Math.sin(time*7+o.id):1
    c.scale(pulse,pulse)
    c.drawImage(image,-size/2,-size/2,size,size)
    c.restore()
  }

  play(sim:Simulation,time:number) {
    this.skyFrame()
    const c=this.ctx
    const scaleX=this.w/sim.width, scaleY=this.h/sim.height
    c.save();c.scale(scaleX,scaleY)
    const shake=this.reducedMotion.matches ? 0 : Math.min(sim.shake,11)
    const shakeX=Math.sin(time*142)*shake, shakeY=Math.cos(time*171)*shake*.72
    c.translate(shakeX,shakeY)
    const count=sim.effectiveCaptured, combo=sim.projectedCombo
    const tension=Math.min(1,Math.max(0,count/18))
    const power=sim.charging?Math.min(1.9,.18+sim.chargeTime*.20+tension*1.48):0
    spacetimeGrid(c,sim.width,sim.height,sim,1.0+power*.55,sim.binaries,sim.shockwaves)
    if(sim.anomaly)anomalyField(c,sim.anomaly,sim.width,sim.height,sim.inFocus,time)
    for(const w of sim.wells) {
      c.globalAlpha=Math.min(1,w.life*3);this.core(w.x,w.y,8,time,0)
    }
    c.globalAlpha=1
    if(sim.charging){
      const r=sim.stats.captureRadius
      this.glow(sim.x,sim.y,r*(1.35-.37*tension),combo>=6?'#b8884d':'#268a9d',.26+power*.23)
      chargeProgress(c,sim,r,count,sim.stats.autoNovaThreshold,time)
      ellipse(c,sim.x,sim.y,r,r,0,0,TAU,'#6ceaff29',.9)
      for(let i=0;i<6;i++){
        const a=i*TAU/6+time*.16
        ellipse(c,sim.x,sim.y,r,r,0,a,a+.10,'#95edee8a',1.3)
      }
      for(let i=0;i<68;i++){
        const t=(i*.618034+time*(.24+i%3*.03))%1
        const radius=22+(1-t)**(1.38+tension*.9)*r
        const angle=i*2.4+t*t*(4.8+2.6*tension)+time*(.15+tension*.39)
        const turn=.03+t*t*(.28+tension*.24)
        const px=sim.x+radius*Math.cos(angle),py=sim.y+radius*Math.sin(angle)
        c.beginPath()
        c.moveTo(px,py)
        c.quadraticCurveTo(sim.x+(radius+1)*Math.cos(angle-turn/2),sim.y+(radius+1)*Math.sin(angle-turn/2),
          sim.x+(radius+3)*Math.cos(angle-turn),sim.y+(radius+3)*Math.sin(angle-turn))
        c.strokeStyle=i%5===0?'rgba(255,197,118,'+(.16+t*.60)+')':'rgba(104,231,251,'+(.12+t*(.49+tension*.29))+')'
        c.lineWidth=.65+t*.57;c.stroke()
      }
    }
    for(const o of sim.crystals)this.crystal(o,time)
    const recoil=sim.implosion>0 ? Math.sin(Math.PI*sim.implosionProgress)*5+sim.implosionProgress*2 : 0
    this.core(sim.x,sim.y,18-recoil,time,power,sim.charging&&sim.stats.sawDps>0)
    if(sim.implosion>0)anticipation(c,sim.implosionOrigin??sim,sim.implosionProgress,combo)
    for(const b of sim.binaries)this.core(b.x,b.y,9,time,0)
    c.globalCompositeOperation='lighter'
    for(const p of sim.projectiles){
      c.beginPath();c.moveTo(p.x-p.vx*.046,p.y-p.vy*.046);c.lineTo(p.x,p.y);c.strokeStyle='#74efff';c.lineWidth=1.65;c.stroke()
      this.glow(p.x,p.y,8,'#6deeff',.72)
    }
    for(const a of sim.arcs)lightning(c,a,time)
    c.globalAlpha=1
    for(const s of sim.satellites){
      this.glow(s.x,s.y,13,'#8cdeff',.65)
      c.save();c.translate(s.x,s.y);c.rotate(s.angle)
      path(c,[{x:6,y:0},{x:-4,y:-3.7},{x:-2,y:0},{x:-4,y:3.7}],true);c.fillStyle='#c3f5ff';c.fill();c.restore()
    }
    for(const p of sim.particles){
      c.globalAlpha=Math.min(1,p.life/p.maxLife*1.5)
      const dx=Math.cos(p.angle)*p.size,dy=Math.sin(p.angle)*p.size
      c.beginPath();c.moveTo(p.x+dx,p.y+dy);c.lineTo(p.x-dy*.4,p.y+dx*.4);c.lineTo(p.x-dx*.7,p.y-dy*.7)
      c.fillStyle=p.color;c.fill()
    }
    c.globalAlpha=1
    for(const o of sim.orbs){
      const r=o.cores?3.2:2.0
      c.beginPath();c.moveTo(o.x-o.vx*.026,o.y-o.vy*.026);c.lineTo(o.x,o.y)
      c.strokeStyle=o.color+'62';c.lineWidth=r*.78;c.stroke()
      this.glow(o.x,o.y,r*5,o.color,.66);disk(c,o.x,o.y,r,o.color)
    }
    for(const w of sim.shockwaves)shockwave(c,w)
    c.globalAlpha=1;c.globalCompositeOperation='source-over'
    for(const w of sim.warnings){
      c.save();c.translate(Math.max(20/scaleX,Math.min(sim.width-20/scaleX,w.x)),Math.max(26/scaleY,Math.min(sim.height-26/scaleY,w.y)))
      c.scale(1/scaleX,1/scaleY);c.rotate(Math.atan2(w.vy*scaleY,w.vx*scaleX))
      this.glow(0,0,27,'#c86bff',.65+Math.sin(time*17)*.28)
      path(c,[{x:-7,y:-7},{x:4,y:0},{x:-7,y:7}]);c.lineWidth=2;c.strokeStyle='#ecbfff';c.stroke();c.restore()
    }
    c.restore()
    // Anchor type to the moving world while keeping its size and HUD clearance in CSS pixels.
    if(sim.charging && !sim.implosion)comboPreview(c,
      {x:(sim.x+shakeX)*scaleX,y:(sim.y+shakeY)*scaleY},this.w,this.h,combo,count)
    floatingLabels(c,sim.texts,this.w,this.h,scaleX,scaleY,shakeX,shakeY)
    // The upper edge lies beneath the transparent telemetry strip.
    const upper=c.createLinearGradient(0,0,0,97)
    upper.addColorStop(0,'#040913dc');upper.addColorStop(.55,'#04091390');upper.addColorStop(1,'#04091300')
    c.fillStyle=upper;c.fillRect(0,0,this.w,97)
    if(sim.feverTime>0){
      const grad=c.createRadialGradient(this.w/2,this.h/2,this.h*.38,this.w/2,this.h/2,Math.hypot(this.w,this.h)*.5)
      grad.addColorStop(0,'#ffb54000');grad.addColorStop(1,'#ffb54048');c.fillStyle=grad;c.fillRect(0,0,this.w,this.h)
    }
  }

  endgame(progress:number, time:number, shutterLight=0) {
    this.skyFrame()
    const c=this.ctx,x=this.w*.5,y=this.h*.5
    const p=Math.min(1,Math.max(0,progress))
    const radius=Math.hypot(this.w,this.h)*.57
    if(p>=1) {
      const portrait=this.w/this.h<.95
      const r=portrait?this.w*.35:Math.min(this.w*.215,this.h*.36)
      c.save();c.translate(this.w*(portrait?.54:.70),this.h*(portrait?.28:.49))
      c.globalCompositeOperation='lighter'
      this.glow(0,0,r*1.45,'#bc844c',.39)
      remnantPlate??=supernovaRemnant()
      c.drawImage(remnantPlate,-r*1.46,-r*1.084,r*2.92,r*2.168)
      for(let i=0;i<970;i++){
        const phase=(i*.618034+time*.008)%1
        const arm=i%3*TAU/3
        const angle=arm+phase*2.9+Math.sin(i*1.762)*(.18+phase*.32)+time*.012
        const rr=r*(.14+phase*.98+.06*Math.sin(i*.49))
        const px=Math.cos(angle)*rr,py=Math.sin(angle)*rr*.70-px*.28
        const size=.55+(i%19)*.062
        c.fillStyle=i%5===0?'#d1e4e4b5':'#edbd84ad';c.fillRect(px,py,size,size)
        if(i%37===0)this.glow(px,py,6+size*2,'#ffe2aa',.66)
      }
      this.glow(0,0,r*.85,'#ffaa57',.87);this.glow(0,0,r*.36,'#ffce80',.98)
      c.rotate(-.16)
      for(let k=0;k<8;k++){
        const length=r*(k%2===0?(k%4===0?1.18:.78):.36)
        const flare=c.createLinearGradient(0,0,length,0)
        flare.addColorStop(0,'#fffae8');flare.addColorStop(.13,'#ffe7b3cc');flare.addColorStop(.65,'#f5cf9260');flare.addColorStop(1,'#f5cf9200')
        const half=k%2===0?3.0:1.8
        c.beginPath();c.moveTo(0,-half);c.quadraticCurveTo(length*.12,-.6,length,0)
        c.quadraticCurveTo(length*.12,.6,0,half);c.closePath();c.fillStyle=flare;c.fill()
        c.rotate(Math.PI/4)
      }
      this.glow(0,0,r*.15,'#fff7d7',1)
      disk(c,0,0,r*.019,'#fffef1')
      c.restore()
      return
    }
    const infall=Math.min(1,p/.82)
    c.globalCompositeOperation='lighter'
    for(let i=0;i<370;i++){
      const phase=(i*.618034+time*.055)%1
      const r=radius*phase*(1-infall**2)
      const a=i*2.39996+infall*3.8+phase*2.8
      const px=x+Math.cos(a)*r,py=y+Math.sin(a)*r*.78
      const da=.008+infall*.1
      c.beginPath();c.moveTo(px,py);c.quadraticCurveTo(x+Math.cos(a-da*.5)*r*1.03,y+Math.sin(a-da*.5)*r*.8,x+Math.cos(a-da)*r*1.09,y+Math.sin(a-da)*r*.85)
      c.strokeStyle=i%4===0?'#88d7ea8c':'#ffcc839a';c.lineWidth=.66+(i%7)*.19;c.stroke()
    }
    c.globalCompositeOperation='source-over'
    if(p<.82) this.blackHole(x,y,Math.min(this.w/1000,this.h/650)*(.92-infall*.76))
    if(shutterLight>0){
      const ring=Math.min(this.w,this.h)*(.19-shutterLight*.065)
      this.glow(x,y,ring*2.5,'#f9bb76',shutterLight*.38)
      ellipse(c,x,y,ring,ring*.44,-.25,0,TAU,'rgba(255,226,173,'+shutterLight*.85+')',2)
    }
    const wave=Math.max(0,(p-.79)/.21)
    if(wave>0){
      this.glow(x,y,Math.max(10,radius*wave*2.7),'#ffe1ad',1)
      const flash= Math.min(1,wave*5)*Math.max(0,1-(wave-.28)/.72)
      c.fillStyle='rgba(255,250,238,'+flash+')';c.fillRect(0,0,this.w,this.h)
    }
  }
}
