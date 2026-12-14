import { astro } from 'iztro';
// iztro 独立验证：与 renhuai 是否为同一算法内核
const a = astro.bySolar('2000-06-15', 6, '男', true, 'zh-CN');
console.log('iztro mingGong:', a.palaces.find(p=>p.isBodyPalace)?.name, '| 命宫:', a.palaces.find(p=>p.name==='命宫')?.earthlyBranch);
console.log('iztro 命宫星:', a.palaces.find(p=>p.name==='命宫')?.majorStars?.map((s:any)=>s.name+'['+(s.brightness||'')+']').join(','));
console.log('iztro 五行局:', a.fiveElementsClass, '| 命主:', a.soul, '| 身主:', a.body);
console.log('iztro 四化:', JSON.stringify(a.palaces.flatMap((p:any)=>p.majorStars.filter((s:any)=>s.mutagen).map((s:any)=>s.name+s.mutagen))));
