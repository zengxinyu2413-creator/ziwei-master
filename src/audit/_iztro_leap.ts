import { astro } from 'iztro';
const sig=(c:any)=>c.palaces.map((p:any)=>p.majorStars.map((s:any)=>s.name).join(',')).join('|');
// 2020-05-25 = 闰四月初三 与 2020-06-25 = 五月初五 对比
for (const d of ['2020-05-10','2020-05-25','2020-06-25']) {
  const c=astro.bySolar(d, 6, '男', true, 'zh-CN');
  console.log(d, '农历:', c.lunarDate, '命宫:', c.palaces.find((p:any)=>p.name==='命宫')?.earthlyBranch, sig(c).slice(0,40));
}
