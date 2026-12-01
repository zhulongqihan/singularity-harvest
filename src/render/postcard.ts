import { Renderer } from './renderer'

export const POSTCARD_SIZE = {width:1200,height:630} as const
export interface PostcardData {
  kind:'run'|'monument'
  run:number
  dust:number
  kills:number
  combo:number
  nodes:number
  archives:number
  quote:string
  cores?:number
  duration?:number
}
const serif='"Noto Serif CJK SC", "Songti SC", SimSun, Georgia, serif'
const mono='Consolas, "Liberation Mono", monospace'
const sans='"Microsoft YaHei", "PingFang SC", sans-serif'
const clean=(v:number)=>Number.isFinite(v)?Math.max(v,0):0
const integers=new Intl.NumberFormat('zh-CN',{maximumFractionDigits:0})
const fmt=(v:number)=>integers.format(Math.floor(clean(v)))
const take=(v:number)=>Math.floor(clean(v))

export function postcardFacts(data:PostcardData) {
  const final=data.kind==='monument'
  const metrics=[
    [final?'单局最高星尘':'本局星尘',fmt(data.dust)],
    [final?'总击碎':'本局击碎',fmt(data.kills)],
    ['最高倍率','×'+clean(data.combo).toFixed(1)]
  ]
  if(data.cores!==undefined)metrics.push([final?'持有暗核':'本局暗核',fmt(data.cores)])
  if(data.duration!==undefined){
    const seconds=take(data.duration)
    metrics.push([final?'收割用时':'本局用时',Math.floor(seconds/60)+'′ '+String(seconds%60).padStart(2,'0')+'″'])
  }
  return {metrics, edition:final?'零号底片':'航次底片',serial:String(take(data.run)).padStart(2,'0'),
    nodes:fmt(Math.min(24,data.nodes)),archives:fmt(data.archives)}
}

export function postcardFilename(data:PostcardData) {
  return 'singularity-'+(data.kind==='monument'?'first-light-':'exposure-')+postcardFacts(data).serial+'.png'
}

function quoteLines(ctx:CanvasRenderingContext2D,text:string,width:number) {
  const chars=Array.from(text.trim())
  const result:string[]=[]
  let line=''
  for(let i=0;i<chars.length;i++){
    const ch=chars[i]
    if((ch==='\n'||ctx.measureText(line+ch).width>width)&&line){
      result.push(line)
      if(result.length===3){
        let tail=result[2]
        while(tail&&ctx.measureText(tail+'…').width>width)tail=tail.slice(0,-1)
        result[2]=tail+'…'
        return result
      }
      line=''
    }
    if(ch!=='\n')line+=ch
  }
  if(line)result.push(line)
  return result
}

export function createPostcard(data:PostcardData):HTMLCanvasElement {
  const canvas=document.createElement('canvas')
  const renderer=new Renderer(canvas,POSTCARD_SIZE)
  if(data.kind==='monument')renderer.endgame(1,3.5)
  else renderer.title(2.4)
  const c=canvas.getContext('2d')!,facts=postcardFacts(data)
  const left=62,right=1138
  const shade=c.createLinearGradient(0,0,685,0)
  shade.addColorStop(0,'#060a12b0');shade.addColorStop(.62,'#060a128a');shade.addColorStop(1,'#060a1200')
  c.fillStyle=shade;c.fillRect(0,0,685,448)
  c.lineWidth=1;c.strokeStyle='#63808e52'
  c.beginPath();c.moveTo(left,86);c.lineTo(right,86);c.stroke()
  c.fillStyle='#e8d8b7';c.font='bold 19px '+sans;c.fillText('奇点收割',left,58)
  c.font='16px '+mono;c.fillStyle='#c1c7c9';c.fillText('S I N G U L A R I T Y',left+102,57)
  c.textAlign='right';c.font='15px '+mono;c.fillStyle='#b6c6cb'
  c.fillText('EXPOSURE  /  '+facts.serial,right,56)
  c.textAlign='left';c.fillStyle='#f4d399';c.font='600 78px '+serif
  c.fillText(facts.edition,left-3,222)
  c.font='18px '+mono;c.fillStyle='#d2c09f'
  c.fillText(data.kind==='monument'?'T H E   B I G   C R U N C H':'H A R V E S T   L O G',left,264)
  c.fillStyle='#d3dee1';c.font='21px '+serif
  for(const [i,line] of quoteLines(c,data.quote,415).entries())c.fillText(line,left,327+i*31)

  const bank=c.createLinearGradient(0,422,0,630)
  bank.addColorStop(0,'#060b1200');bank.addColorStop(.15,'#080d16ed');bank.addColorStop(1,'#080d16')
  c.fillStyle=bank;c.fillRect(0,422,1200,208)
  c.fillStyle='#705e40';c.fillRect(left,450,right-left,1)
  const column=(right-left)/facts.metrics.length
  for(const [i,[name,value]] of facts.metrics.entries()){
    const x=left+i*column
    c.fillStyle='#a8b9c2';c.font='16px '+sans;c.fillText(name,x,488)
    const available=column-27
    let size=38
    c.font='600 '+size+'px '+mono
    const length=c.measureText(value).width
    if(length>available){size=Math.max(13,Math.floor(size*available/length));c.font='600 '+size+'px '+mono}
    c.fillStyle=i===0?'#ffdb9c':'#e6eef0';c.fillText(value,x,535,available)
  }
  c.fillStyle='#31404b';c.fillRect(left,565,right-left,1)
  c.font='16px '+sans;c.fillStyle='#c3d2d8';c.fillText('星图点亮  '+facts.nodes+' / 24',left,600)
  c.fillText('已收录档案  '+facts.archives,left+220,600)
  c.font='15px '+mono;c.fillStyle='#c7a56d';c.textAlign='right'
  c.fillText('SINGULARITY  /  '+(data.kind==='monument'?'FRAME 00':'FRAME '+facts.serial),right,600)
  return canvas
}
export function postcardBlob(data:PostcardData):Promise<Blob> {
  const canvas=createPostcard(data)
  return new Promise((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(new Error('底片 PNG 编码失败')),'image/png'))
}
export async function downloadPostcard(data:PostcardData):Promise<void> {
  const url=URL.createObjectURL(await postcardBlob(data))
  const link=document.createElement('a')
  link.href=url;link.download=postcardFilename(data)
  document.body.append(link)
  try { link.click() }
  finally {
    link.remove()
    // WebKit consumes the object URL after the synthetic click returns.
    setTimeout(()=>URL.revokeObjectURL(url),30000)
  }
}
