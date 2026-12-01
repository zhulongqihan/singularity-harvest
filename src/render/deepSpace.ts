function rng(seed: number) {
  return () => {
    seed = (Math.imul(seed,1664525) + 1013904223) >>> 0
    return seed / 4294967296
  }
}

const rnd = rng(0x7c5104)
const turbulence = Float32Array.from({length: 65536}, rnd)
function noise(x: number,y: number) {
  const i = Math.floor(x), j = Math.floor(y)
  let a = x - i, b = y - j
  a = a*a*(3-2*a); b = b*b*(3-2*b)
  const k = (i & 255) | ((j & 255)<<8)
  const u = turbulence[k] + (turbulence[(k+1)&65535]-turbulence[k])*a
  const v = turbulence[(k+256)&65535] + (turbulence[(k+257)&65535]-turbulence[(k+256)&65535])*a
  return u+(v-u)*b
}
function cloud(x: number,y: number) {
  return .51*noise(x,y)+.26*noise(x*2.1+14,y*2.1)+.14*noise(x*4.3,y*4.3+32)
    +.065*noise(x*9.2,y*9.2)+.025*noise(x*19.4,y*19.4)
}
export function deepSpace(width: number,height: number) {
  const plate = document.createElement('canvas')
  plate.width = Math.ceil(width)
  plate.height = Math.ceil(height)
  const ctx=plate.getContext('2d')!
  const nebula = document.createElement('canvas')
  nebula.width = Math.max(1, Math.round(width*.35))
  nebula.height = Math.max(1, Math.round(height*.35))
  const paint=nebula.getContext('2d')!
  const image=paint.createImageData(nebula.width,nebula.height)
  for(let y=0;y<nebula.height;y++) for(let x=0;x<nebula.width;x++){
    const rx=x/nebula.width, ry=y/nebula.height
    const tx=x/95, ty=y/95
    const bend=cloud(tx,ty)
    const f=cloud(tx*.82+2.6*bend,ty*1.4+2*bend+7)
    const stripe=ry-.79+rx*.56+.11*Math.sin(6*rx+2)
    const vapor=Math.exp(-stripe*stripe/.038)*Math.max(0,f-.23)*2.8
    const grain=noise(x*.69,y*.69)*1.5
    const i=(y*nebula.width+x)*4
    image.data[i]=4+grain+vapor*10
    image.data[i+1]=8+grain+vapor*26
    image.data[i+2]=15+grain+vapor*33
    image.data[i+3]=255
  }
  paint.putImageData(image,0,0)
  ctx.drawImage(nebula,0,0,width,height)
  const random=rng(0xe881f2)
  const count=Math.min(6900,Math.round(width*height*.0042))
  for(let i=0;i<count;i++){
    const x=random()*width, y=random()*height, light=random()**4
    const r=.26+light*1.04
    ctx.fillStyle=random()>.87 ? 'rgb(252,209,164)' : 'rgb(181,214,228)'
    ctx.globalAlpha=.13+light*.57
    ctx.fillRect(x,y,r,r)
    if(light>.991) {
      const flare=ctx.createRadialGradient(x,y,0,x,y,7)
      flare.addColorStop(0,'#a2d4f2');flare.addColorStop(.19,'#457591');flare.addColorStop(1,'#16314400')
      ctx.fillStyle=flare;ctx.globalAlpha=.46;ctx.fillRect(x-7,y-7,14,14)
      ctx.fillStyle='#dde8ed';ctx.fillRect(x-3,y,6,.56);ctx.fillRect(x,y-3,.56,6)
    }
  }
  ctx.globalAlpha=1
  return plate
}

/** Project a turbulent expanding shell with thin ionised filaments at its rim. */
export function supernovaRemnant() {
  const plate=document.createElement('canvas')
  plate.width=768;plate.height=570
  const ctx=plate.getContext('2d')!
  const pixels=ctx.createImageData(plate.width,plate.height)
  for(let py=0;py<plate.height;py++) for(let px=0;px<plate.width;px++){
    const x=(px-384)/290,y=(py-285)/290
    const u=x*.958-y*.286,v=(x*.286+y*.958)*1.41
    const r=Math.hypot(u,v),a=Math.atan2(v,u)
    const coarse=cloud(u*2.8+9,v*3.2+2)
    const n=cloud(u*8.5+coarse*5,v*10+coarse*6)
    const ripples=cloud(u*28+n*6,v*28+n*4)
    const detail=noise(px*.8,py*.8)
    const distorted=r+.18*Math.sin(a*2+.8)+.082*Math.sin(5*a-1.4)+.47*(coarse-.5)+.19*(n-.5)+.053*(ripples-.5)
    const peak=Math.exp(-((distorted-.72)**2)/.043)
    const edge=Math.abs(Math.sin(distorted*24+coarse*9+n*5))
    const wisps=(.16+.84*(1-edge)**4)*peak*(.15+n*1.7)*(.4+detail*.6)
    const cavity= (1-Math.exp(-r*r*15))*Math.exp(-r*r*1.7)
    const plume=Math.max(0,.55+.41*Math.sin(a*3+coarse*5)+.32*Math.cos(a*8+n*4))
    const exposure=(wisps*(.28+ripples*1.1)+cavity*.14)*plume
    const cool=Math.min(1,Math.max(0,(-u-v*.3)*1.05))
    const alpha=Math.min(.88,exposure)
    const i=(py*768+px)*4
    pixels.data[i]=231-cool*98
    pixels.data[i+1]=146+cool*24+ripples*41
    pixels.data[i+2]=83+cool*109+ripples*39
    pixels.data[i+3]=255*alpha
  }
  ctx.putImageData(pixels,0,0)
  return plate
}
