import type { CrystalType } from './types'

const flavors: Record<string,string> = {
  core_wake:'快门第一次咬住手指时，暗房里还没有钟。',
  grav_horizon:'把光圈拨宽一格，黑边便吐出半枚指印。',
  grav_vortex:'划痕兜过第三圈，又追上了自己的开头。',
  grav_well_mult:'薄片叠到透不进光，缺角却亮得晃眼。',
  grav_auto_nova:'片匣装满便会弹开，老师傅管它叫眨眼。',
  grav_aftershock:'快门已经抬起，留在指腹的麻劲还在。',
  grav_binary:'两只镜筒各看一边，焦纸上只落下一点。',
  wpn_saw:'刀口贴着齿孔走，每一齿都比上一齿凉。',
  wpn_shrapnel:'甩出去的碎玻璃，把远处的黑边也裁齐了。',
  wpn_lightning:'镊尖碰上银盐，隔壁那格随即亮了一下。',
  wpn_double_ring:'第一声响过，门外才传来第二下快门声。',
  wpn_arc_overload:'被电吻过的乳剂发脆，吹一口就落金粉。',
  wpn_supernova:'四条刀痕笔直伸出，尽头是同一处毛边。',
  eco_time:'把药盘慢慢摇匀，暗处还会浮起一层灰。',
  eco_density:'夹子挨得这样近，每格还是漏出同一角。',
  eco_volatile:'红光从针眼穿过，下一格先于这一格发热。',
  eco_gold:'金箔剥成两层以后，划痕竟能严丝合缝。',
  eco_comet:'彗尾拖过暗房，边上的曝光码倒着走。',
  eco_chain_feast:'一格烧穿就给邻格开窗，火沿齿孔赶路。',
  auto_magnet:'漏在水槽里的银粒，也记得片匣的方向。',
  auto_drone:'先遣的小镜子折回来，背面都沾着金粉。',
  auto_fever:'传片轮烫得按不住时，棉手套会冒白烟。',
  auto_dark_amp:'取一格黑来比照，灰里又分出许多层。',
  capstone_big_crunch:'将两路印样对准灯看，余下的黑正好容一指。',
}
const entries: Record<string,{title:string;body:string}> = {
  first:{title:'缺角',body:'第一桶清水里浮着一片青。夹起来才看清，右下角少了一牙。片袋没有编号，我拿铅笔描了个轮廓。'},
  combo:{title:'套准',body:'厚厚一叠片，举到安全灯前几乎全黑。只有那枚缺角透着亮。若它们来自不同的夜晚，切口怎能这样齐？'},
  gold:{title:'两层金',body:'在金晶边缘吹一口气，两幅影像徐徐分开。连那道横划痕都一模一样，后一幅只是晚了半个呼吸。'},
  red:{title:'隔格',body:'红核给药盘烫出一个针眼。漏过去的光在下一张片上打出白斑，两张片的边码明明隔了整整一年。'},
  comet:{title:'黑样',body:'我用彗星带来的黑样校过光表，它很准。问题在边码：每隔一格就倒退一位，像在从片尾往片头拍。'},
  six:{title:'接触印样',body:'药液只肯沿着见过的光路爬。湿纸揭起时，六枚印子围出半圈，我在空白处给第一枚缺角留了位置。'},
  twelve:{title:'反装的轮',body:'试过调换两只输片轮。金晶的重影仍落在同一侧。负责回卷的东西在镜头外面，我把拆下来的螺丝装了回去。'},
  eighteen:{title:'灯下核对',body:'把十八格印样朝安全灯举起，划痕接成环，缺角都朝内。我沿它描了一圈，铅笔停在自己的拇指上。'},
  anomaly:{title:'跳格记录',body:'输片齿轮跳了一下，片台上的影子挪了位。我掀开暗布检查，齿孔一枚不少；动的是影子那头的东西。'},
  top:{title:'第一位证人',body:'一条光路的底稿洗好了。上面只有一只手，离快门还差半寸。我把它扣在桌上，等另一条路的底稿来。'},
  ending:{title:'零号签收',body:'底片晾干时，我拿出了起初用铅笔描的纸袋。缺口正好嵌进轮廓，纸袋上留着我的指纹，还是湿的。'},
  endless:{title:'再绕一程',body:'第零张底片收进铁盒，传片机又响了。门缝下滑进一张印样，缺角那枚毛刺长了一点。光又多走了一圈。'},
}
const specimens: Record<CrystalType,string> = {
  cyan:'最普通的青色试片。转到安全灯下，右下角缺了一牙；把它倒过来，缺口里有一道细细的铅笔线。',
  gold:'两次曝光压成了金箔。薄的那层总晚半拍，剥开时却能把两道划痕像拉链一样合上。',
  volatile:'红核里面藏着一个没封严的针眼。用镊子一夹，光先烫穿自己，再去烫下一张底片。',
  comet:'彗尾夹着尚未曝光的黑样。暗房靠这点黑校准所有灰阶，片边印着一列倒走的齿码。',
}
export const LORE = {
  tagline:'按住这一束光。看看下一张底片，缺的是哪一角。',
  specimens, flavors, entries,
  ending:['零号底片终于显影。','曝光时刻就在你刚才松手的那一秒。','第一局捡到的缺角，来自这张片。'],
  poster:'冲洗完毕。请沿缺角认领你的那一束光。',
}
export function countLoreHan(): number {
  const strings = [LORE.tagline,LORE.poster,...LORE.ending,...Object.values(specimens),...Object.values(flavors),
    ...Object.values(entries).flatMap(entry=>[entry.title,entry.body])]
  return [...new Set(strings)].reduce((sum,text)=>sum+(text.match(/\p{Script=Han}/gu)?.length||0),0)
}
