import { generateChart } from '../../vendor/renhuai-lib/ziwei/algorithm';
const c:any = generateChart({year:1990,month:5,day:15,hour:6,gender:'male'});
console.log('top keys:', Object.keys(c).join(','));
console.log('palace[0] keys:', Object.keys(c.palaces[0]).join(','));
console.log('lunarInfo keys:', Object.keys(c.lunarInfo||{}).join(','));
