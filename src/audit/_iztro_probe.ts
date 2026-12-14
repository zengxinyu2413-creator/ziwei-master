import { astro } from 'iztro';
const c = astro.bySolar('2000-06-15', 7, '男', true, 'zh-CN');
console.log('=== iztro 原生 brightness/mutagen（1990 庚午）===');
for (const p of c.palaces as any[]) {
  const majors = p.majorStars.map((s:any)=>`${s.name}[${s.brightness}]${s.mutagen?'化'+s.mutagen:''}`);
  if (majors.length) console.log(`  ${p.name}(${p.earthlyBranch}): ${majors.join(' ')}`);
}
console.log('\n=== iztro 四化：庚年 ===');
const g = astro.bySolar('2000-06-15', 7, '男', true, 'zh-CN');
console.log('  命主:', g.soul, ' 身主:', g.body, ' 五行局:', g.fiveElementsClass);
