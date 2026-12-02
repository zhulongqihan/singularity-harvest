import type { FloatingText, LightningArc, Point, Shockwave } from '../game/entities'

const TAU = Math.PI * 2
const mono = 'ui-monospace, "SFMono-Regular", Consolas, monospace'
type Ctx = CanvasRenderingContext2D

function ring(c:Ctx,x:number,y:number,r:number,color:string,width:number,a=0,b=TAU) {
  c.beginPath();c.arc(x,y,r,a,b);c.lineWidth=width;c.strokeStyle=color;c.stroke()
}
function star(c:Ctx,x:number,y:number,r:number,color:string,angle:number) {
  c.save();c.translate(x,y);c.rotate(angle)
  c.beginPath()
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4, len=i%2===0?r*(i%4===0?1:.63):r*.09
    const px=Math.cos(a)*len,py=Math.sin(a)*len
    if(i===0)c.moveTo(px,py);else c.lineTo(px,py)
  }
  c.closePath();c.fillStyle=color;c.fill();c.restore()
}
export function chargeProgress(c:Ctx,origin:Point,r:number,count:number,threshold:number,time:number) {
  if(threshold<=0||!Number.isFinite(threshold))return
  const progress=Math.min(1,count/threshold)
  const start=-Math.PI/2
  const pulse=progress>=.72 ? .55+.45*Math.sin(time*(8+6*progress))**2 : .48
  c.save();c.globalAlpha=.42
  ring(c,origin.x,origin.y,r+5,'#458f9d',1.25)
  if(progress>0){
    const to=start+TAU*progress
    c.globalAlpha=pulse
    ring(c,origin.x,origin.y,r+5,progress>=.72?'#ffd594':'#85e9f4',2.5,start,to)
    ring(c,origin.x,origin.y,r+5,progress>=.72?'#ffe9b636':'#85e9f42e',6,start,to)
  }
  c.restore()
}
export function comboPreview(c:Ctx,origin:Point,width:number,height:number,combo:number,count:number) {
  if(count<=0)return
  const label='×'+combo.toFixed(1)+' · '+String(count).padStart(2,'0')+' 颗'
  const x=Math.max(68,Math.min(width-68,origin.x))
  const y=origin.y+72>height-22?origin.y-72:origin.y+72
  c.save()
  c.textAlign='center';c.textBaseline='top';c.font='600 14px '+mono
  c.lineJoin='round';c.lineWidth=2.5;c.strokeStyle='#061019df';c.strokeText(label,x,y)
  c.fillStyle=combo<2.5?'#a3edf3':combo<6?'#ffd176':'#fff0c0';c.fillText(label,x,y)
  c.restore()
}
export function anticipation(c:Ctx,origin:Point,progress:number,power:number) {
  const t=Math.max(0,Math.min(1,progress)), r=20+37*(1-t)**2
  c.save();c.globalCompositeOperation='lighter'
  c.globalAlpha=.5+Math.sin(Math.PI*t)*.45
  ring(c,origin.x,origin.y,r,'#ffda99',1.4+t*1.3)
  ring(c,origin.x,origin.y,r+3,'#ffbc5438',4.5)
  const radius=29+Math.min(20,power*2.3)
  for (let i=0;i<12;i++){
    const a=i*TAU/12+Math.PI*.12
    const r1=r+2,r2=r1+radius*(.35+.65*t)
    c.beginPath();c.moveTo(origin.x+Math.cos(a)*r1,origin.y+Math.sin(a)*r1)
    c.lineTo(origin.x+Math.cos(a)*r2,origin.y+Math.sin(a)*r2)
    c.lineWidth=i%3===0?1.6:.7;c.strokeStyle=i%3===0?'#fff3cb':'#ffcd7e9c';c.stroke()
  }
  star(c,origin.x,origin.y,(13+33*t)*(.65+.35*Math.sin(Math.PI*t)),'#fff5df',-.24)
  c.restore()
}
export function lightning(c:Ctx,arc:LightningArc,time:number) {
  const {from,to}=arc
  const life=Math.max(0,Math.min(1,arc.life/arc.maxLife))
  c.globalAlpha=life**.73
  c.beginPath();c.moveTo(from.x,from.y)
  if(arc.beam){
    c.lineTo(to.x,to.y)
    c.strokeStyle='#ffbd6735';c.lineWidth=8+6*life;c.stroke()
    c.strokeStyle='#8effffd6';c.lineWidth=1.6+2.4*life;c.stroke()
    c.strokeStyle='#efffff';c.lineWidth=.8+life;c.stroke()
  }else{
    const dx=to.x-from.x,dy=to.y-from.y,len=Math.sqrt(dx*dx+dy*dy)||1
    const steps=Math.max(4,Math.min(24,Math.ceil(len/12)))
    const phase=Math.floor(time*44)+from.x*.78+to.y*.37
    for(let i=1;i<steps;i++){
      const t=i/steps
      const jitter=Math.sin(i*9.91+phase)*Math.min(9,len*.065)*Math.sin(Math.PI*t)
      c.lineTo(from.x+dx*t-dy/len*jitter,from.y+dy*t+dx/len*jitter)
    }
    c.lineTo(to.x,to.y)
    c.strokeStyle='#60d6ff48';c.lineWidth=4.6;c.stroke()
    c.strokeStyle='#7ef2ff';c.lineWidth=1.45;c.stroke()
  }
}
export function shockwave(c:Ctx,w:Shockwave) {
  const life=Math.max(0,Math.min(1,w.life/w.maxLife)),age=1-life,r=Math.max(.5,w.radius)
  if(w.kind==='focused'){
    c.globalAlpha=life**1.30
    ring(c,w.x,w.y,r,'#9afff5',1.3+life*2)
    ring(c,w.x,w.y,r*.95,'#ffdc94',1.3+life)
    c.globalAlpha=life**2*.29
    ring(c,w.x,w.y,r,'#71f5ef',8+life*7)
    if(age<.40){
      c.globalAlpha=1-age/.40
      star(c,w.x,w.y,18+life*51,'#fff0c1',Math.PI/4)
    }
    return
  }
  if(w.kind==='volatile'){
    const g=Math.round(70+68*age),b=Math.round(104-43*age)
    const color='rgb(255,'+g+','+b+')'
    c.globalAlpha=life*life*.80
    ring(c,w.x,w.y,r,color,1.4+life*1.8)
    c.globalAlpha=life**2*.15
    ring(c,w.x,w.y,r- Math.min(r*.2,3),color,4+life*4)
    if(age<.46){
      c.globalAlpha=(1-age/.46)**1.4
      star(c,w.x,w.y,8+life*18,'#ffb675',-.22)
    }
    return
  }
  c.globalAlpha=life**1.55
  ring(c,w.x,w.y,r,w.color,1.35+life*2.6)
  c.globalAlpha=life**1.55*.22
  ring(c,w.x,w.y,r-Math.min(r*.15,3),w.color,3.5+life*4)
  c.globalAlpha=life*life*.47
  ring(c,w.x,w.y,r*.96,w.color,1)
}
function labelSize(f:FloatingText) {
  if (f.kind==='combo') return 32
  if (f.kind==='core') return 18
  return f.strong ? (f.value>=100 ? 17 : 15) : 11
}

type LabelBox = { x:number; y:number; halfWidth:number; halfHeight:number }
const labelPriority = {combo:3,core:2,dust:0}
const offsets = [[0,0],[0,1],[0,-1],[1,0],[-1,0],[0,2],[0,-2],[1,1],[-1,1],[1,-1],[-1,-1]]

export function floatingLabels(c:Ctx,labels:readonly FloatingText[],width:number,height:number,
  scaleX:number,scaleY:number,shakeX:number,shakeY:number) {
  if (!labels.length) return
  const occupied:LabelBox[] = [{ x:width/2,y:126,halfWidth:135,halfHeight:17 }]
  // Reserve the most important readouts first. Cross-frame drops can share
  // a fragment position even after merging same-tick drops in the simulation.
  const ordered=[...labels].sort((a,b)=>labelPriority[b.kind]-labelPriority[a.kind] ||
    Number(b.strong)-Number(a.strong) || b.value-a.value)
  for(const f of ordered) {
    const size=labelSize(f), halfWidth=size*.34*f.text.length+5, halfHeight=size*.59+3
    for(const [dx,dy] of offsets) {
      const x=Math.max(halfWidth+4,Math.min(width-halfWidth-4,(f.x+shakeX)*scaleX+dx*halfWidth*2))
      const y=Math.max(92+halfHeight,Math.min(height-42-halfHeight,(f.y+shakeY)*scaleY+dy*halfHeight*2))
      if(occupied.some(b=>Math.abs(x-b.x)<halfWidth+b.halfWidth && Math.abs(y-b.y)<halfHeight+b.halfHeight)) continue
      occupied.push({x,y,halfWidth,halfHeight})
      drawLabel(c,f,size,x,y)
      break
    }
  }
}
function drawLabel(c:Ctx,f:FloatingText,size:number,x:number,y:number) {
  const life=Math.max(0,Math.min(1,f.life/f.maxLife)),age=1-life
  const combo=f.kind==='combo', high=f.strong
  const swing=combo?1+.13*Math.exp(-age*13):1
  c.save()
  c.translate(x,y)
  c.scale(swing,swing)
  c.globalAlpha=Math.min(1,life*(combo?3.4:2.4))*(high?1:.65)
  c.textAlign='center';c.textBaseline='middle'
  c.font=(combo?'italic 700 ':high?'700 ':'500 ')+size+'px '+mono
  c.lineJoin='round';c.lineWidth=combo?4.6:3
  c.strokeStyle=combo?'#261d15df':'#071018d9';c.strokeText(f.text,0,0)
  c.fillStyle=combo?'#fff1bd':f.color;c.fillText(f.text,0,0)
  c.restore()
}
