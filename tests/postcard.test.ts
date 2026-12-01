import { describe,expect,it } from 'vitest'
import { POSTCARD_SIZE,postcardFacts,postcardFilename,type PostcardData } from '../src/render/postcard'

const run:PostcardData={kind:'run',run:7,dust:6832,kills:147,combo:12.47,nodes:11,archives:6,
  duration:37.93,cores:0,quote:'每一道划痕，都迟到了一次。'}
describe('exposure postcard',()=>{
  it('keeps the 1200 × 630 print independent of the viewport',()=>{
    expect(POSTCARD_SIZE).toEqual({width:1200,height:630})
  })
  it('prints actual run values, including zero cores and a rounded multiplier',()=>{
    expect(postcardFacts(run)).toEqual({edition:'航次底片',serial:'07',nodes:'11',archives:'6',metrics:[
      ['本局星尘','6,832'],['本局击碎','147'],['最高倍率','×12.5'],['本局暗核','0'],['本局用时','0′ 37″']
    ]})
    expect(postcardFilename(run)).toBe('singularity-exposure-07.png')
  })
  it('identifies the final exposure, reports elapsed minutes, and distinguishes banked resources',()=>{
    const final={...run,kind:'monument' as const,run:18,duration:712,dust:945}
    expect(postcardFacts(final)).toMatchObject({edition:'零号底片',serial:'18',metrics:[
      ['单局最高星尘','945'],['总击碎','147'],['最高倍率','×12.5'],['持有暗核','0'],['收割用时','11′ 52″']
    ]})
    expect(postcardFilename(final)).toBe('singularity-first-light-18.png')
  })
  it('handles partial historical summaries without printing NaN or counting missing fields',()=>{
    const {metrics}=postcardFacts({...run,dust:NaN,kills:-1,duration:undefined,cores:undefined})
    expect(metrics).toEqual([['本局星尘','0'],['本局击碎','0'],['最高倍率','×12.5']])
  })
})
