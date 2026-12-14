import { chinaDSTYears, chinaDSTRange } from '../../vendor/renhuai-lib/ziwei/dst-cn';
const ys=chinaDSTYears(); console.log('  年份数:', ys.length, '范围:', ys[0], '-', ys[ys.length-1]);
console.log('  1988:', JSON.stringify(chinaDSTRange(1988)));
console.log('  1991:', JSON.stringify(chinaDSTRange(1991)));
