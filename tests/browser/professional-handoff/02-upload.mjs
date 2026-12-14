import { createHash } from 'node:crypto'
import { createReadStream } from 'node:fs'
export default async function(h,ctx){const p=ctx.s.p;
 const ctFile=process.env.CLINIVOL_QA_CT_ZIP
 if(!ctFile)throw Error('请将 CLINIVOL_QA_CT_ZIP 指向获准用于隔离测试的脱敏影像压缩包')
 const hash=createHash('sha256')
 for await (const chunk of createReadStream(ctFile))hash.update(chunk)
 const expectedDigest=hash.digest('hex')
 await ctx.select(p,'选择项目名称','手术导板');await p.getByPlaceholder('填写设计需求').fill('使用指定原始CT验证真实重建、CAD双对象成果和有限元交接。仅用于业务联调。');
 await p.locator('.t-form__item').filter({has:p.locator('.t-form__label').filter({hasText:'设计阶段'})}).locator('.t-select').click();for(const name of['CAD设计','有限元分析'])await p.locator('.t-select-option:visible').filter({hasText:name}).click();await p.keyboard.press('Escape');
 await p.getByPlaceholder('请选择日期').click();await p.locator('.t-date-picker__panel:visible').getByText('25',{exact:true}).click();await p.getByRole('button',{name:'下一步',exact:true}).click();await p.locator('input[type=file]').first().setInputFiles(ctFile);
 await p.getByRole('button',{name:'下一步',exact:true}).waitFor();await p.waitForFunction(()=>{const b=[...document.querySelectorAll('button')].find(e=>e.textContent.trim()==='下一步');return b&&!b.disabled&&!document.querySelector('.sales-error')},{},{timeout:60000});await p.getByRole('button',{name:'下一步',exact:true}).click();await p.getByRole('button',{name:'提交订单',exact:true}).click();await p.waitForURL(/sales\/orders/,{timeout:60000});ctx.orderId=h.requests.findLast(r=>r.accountId===ctx.s.id&&r.path.endsWith('/submit')).body.order.id;ctx.order=()=>{h.s.reload();return h.s.state.orders.find(o=>o.id===ctx.orderId)};ctx.tasks=()=>{h.s.reload();return h.s.state.tasks.filter(t=>t.orderId===ctx.orderId).sort((a,b)=>a.stage-b.stage)};h.check('sales UI creates fresh order with exact uploaded original CT',h.s.state.files.find(f=>f.id===ctx.order().materials[0].id)?.sha256===expectedDigest);return {orderId:ctx.orderId,businessNo:ctx.order().businessNo,status:ctx.order().status};}
