import type { Anomaly } from '../game/entities'

const TAU = Math.PI * 2
type Context = CanvasRenderingContext2D

function focusRing(c:Context, a:Anomaly, locked:boolean, time:number) {
  const r=a.radius
  c.translate(a.x,a.y)
  const wash=c.createRadialGradient(0,0,0,0,0,r)
  wash.addColorStop(0,'#52c7cb06')
  wash.addColorStop(.80,'#52c7cb0e')
  wash.addColorStop(1, locked?'#ffcd8336':'#64f4fb2e')
  c.fillStyle=wash;c.beginPath();c.arc(0,0,r,0,TAU);c.fill()
  // Two offset optical images register into one when the singularity is in focus.
  const split=locked ? .8 : 4.8+1.8*Math.sin(time*2)
  for(const side of [-1,1]){
    c.beginPath();c.arc(side*split,0,r,0,TAU)
    c.strokeStyle=side===1?'#84f3f7ba':'#f5c889b9';c.lineWidth=locked?1.9:1.2;c.stroke()
  }
  c.strokeStyle='#a8f1e0b0';c.lineWidth=.85;c.beginPath()
  for(let i=0;i<48;i++){
    const angle=i*TAU/48+time*.052
    const size=i%6===0 ? 8 : 3
    c.moveTo((r+3)*Math.cos(angle),(r+3)*Math.sin(angle))
    c.lineTo((r+3+size)*Math.cos(angle),(r+3+size)*Math.sin(angle))
  }
  c.stroke()
  // Four inward-facing calibration wedges mark the playable boundary.
  c.fillStyle=locked?'#ffe6b1':'#a2f4ec'
  for(let i=0;i<4;i++){
    c.beginPath();c.moveTo(r-9,0);c.lineTo(r-1,-3);c.lineTo(r-1,3);c.fill();c.rotate(TAU/4)
  }
}

function rewind(c:Context,w:number,h:number,time:number) {
  const wash=c.createLinearGradient(0,0,w,h)
  wash.addColorStop(0,'#5278de28');wash.addColorStop(.55,'#343e780a');wash.addColorStop(1,'#76adc432')
  c.fillStyle=wash;c.fillRect(0,0,w,h)
  // Curtain travel and registration marks run against the crystal trails.
  c.strokeStyle='#9ca7e244';c.lineWidth=.8;c.beginPath()
  const spacing=34
  for(let y=(time*-39)%spacing;y<h;y+=spacing){
    c.moveTo(5,y);c.lineTo(9,y);c.lineTo(9,y+10);c.lineTo(5,y+10)
    c.moveTo(w-5,y);c.lineTo(w-9,y);c.lineTo(w-9,y+10);c.lineTo(w-5,y+10)
  }
  c.stroke()
  for(let i=0;i<3;i++){
    const top=((1-(time*.11+i/3)%1)*1.21-.10)*h
    const strip=c.createLinearGradient(0,top-22,0,top+8)
    strip.addColorStop(0,'#8995dd00');strip.addColorStop(.77,'#8995dd15')
    strip.addColorStop(.88,'#acd6ee25');strip.addColorStop(1,'#8995dd00')
    c.fillStyle=strip;c.fillRect(0,top-22,w,30)
  }
}

function lightLeak(c:Context,w:number,h:number,time:number) {
  // Light leaks into the film from the right gate, rather than washing over the HUD.
  for(let i=0;i<3;i++){
    const x=w*(1.03+.07*Math.sin(time*.68+i*1.77))
    const y=h*(.22+i*.29+.13*Math.sin(time*.93+i))
    const r=Math.min(w*.58,h*.72)*(1+i*.08)
    const wash=c.createRadialGradient(x,y,0,x,y,r)
    wash.addColorStop(0,i===1?'#ffa45a93':'#ea585146');wash.addColorStop(.4,'#b7443134');wash.addColorStop(1,'#982b2400')
    c.fillStyle=wash;c.fillRect(Math.max(0,x-r),Math.max(0,y-r),r*2,r*2)
  }
  c.strokeStyle='#ffae6570';c.lineWidth=1.0;c.beginPath()
  for(let i=0;i<29;i++){
    const phase=(i*.618034+time*.12)%1
    const x=w*(1.0-.36*phase*phase), y=((i*.75488+phase*.09)%1)*h
    c.moveTo(x,y);c.lineTo(x-2-phase*8,y+phase*2)
  }
  c.stroke()
}

export function anomalyField(c:Context,a:Anomaly,w:number,h:number,locked:boolean,time:number) {
  c.save()
  const age=a.duration-a.remaining
  c.globalAlpha=Math.max(0,Math.min(1,age*4,a.remaining*3.5))
  c.globalCompositeOperation='lighter'
  if(a.kind==='focus')focusRing(c,a,locked,time)
  else if(a.kind==='rewind')rewind(c,w,h,time)
  else lightLeak(c,w,h,time)
  c.restore()
}
