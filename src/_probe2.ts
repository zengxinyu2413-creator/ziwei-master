import { buildChartFacts } from './facts/build_facts';
const f = buildChartFacts({year:1990,month:5,day:15,birthHourBranch:6,gender:'male',longitude:120});
console.log(JSON.stringify({ming:f.mingGongName,shen:f.shenGongName,wxj:f.wuxingJu,sihua:f.birthSihua,lunar:f.lunar},null,1));
for (const p of f.palaces) console.log(p.branchName, p.name, '|', p.majorStars.join(',')||'空', '|吉', p.luckyStars.join(','), '|煞', p.shaStars.join(','));
