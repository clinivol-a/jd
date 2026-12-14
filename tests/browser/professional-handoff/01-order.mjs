export default async function(h,ctx){
 ctx.doctor=ctx.dir.orderDoctors.find(d=>d.id==='LEADER-DOCTOR-NORTH');
 ctx.doctorAccount=h.auth.accounts.find(a=>a.id===h.s.state.doctorBindings.find(b=>b.doctorId===ctx.doctor.id&&b.status==='verified').accountId);
 ctx.otp=[];h.auth.smsProvider=async(phone,code,purpose)=>ctx.otp.push({phone,code,purpose});ctx.activation=await h.browser.newContext();ctx.headers={Origin:'http://127.0.0.1:5278','X-CliniVol-Request':'1'};
 let r=await ctx.activation.request.post(h.api+'/api/auth/otp/send',{headers:ctx.headers,data:{phone:ctx.doctorAccount.phone,purpose:'login'}});h.check('doctor activation OTP sent through supported endpoint',r.ok());
 r=await ctx.activation.request.post(h.api+'/api/auth/otp/verify',{headers:ctx.headers,data:{phone:ctx.doctorAccount.phone,code:ctx.otp.at(-1).code,purpose:'login'}});const verified=await r.json();
 r=await ctx.activation.request.post(h.api+'/api/auth/login/sms',{headers:ctx.headers,data:{proof:verified.proof,accepted:true}});h.check('existing doctor activates by real SMS login',r.ok());
 const person=h.admin.state.people.find(p=>p.id===ctx.doctorAccount.id);
 await ctx.a.call('/api/admin/command',{action:'doctor-review-grant',id:ctx.doctorAccount.id,version:person.version,accountVersion:ctx.doctorAccount.authorizationVersion||1,enabled:true,reviewStages:[0,1],reason:'隔离QA核验三维重建与CAD闭环，使用原医生账号及原档案绑定'});
 ctx.d=await h.client(ctx.doctorAccount.id);ctx.f=await h.client('LEADER-E-FEA');ctx.l=await h.client('ADM-L01');await ctx.s.go('sales/order-new');const p=ctx.s.p;await p.getByPlaceholder('选择医院').waitFor();
 ctx.select=async(p,placeholder,text)=>{await p.getByPlaceholder(placeholder,{exact:true}).click();await p.locator('.t-select-option:visible').filter({hasText:text}).last().click()};
 await ctx.select(p,'选择医院','蚌埠医科大学第一附属医院');await ctx.select(p,'选择科室',ctx.doctor.department);await ctx.select(p,'选择医生',ctx.doctor.name);await p.getByPlaceholder('填写患者姓名').fill('闭环验收样本甲');await p.locator('.t-form__item').filter({has:p.locator('.t-form__label').filter({hasText:'性别'})}).locator('.t-select').click();await p.locator('.t-select-option:visible').filter({hasText:'女'}).click();await p.getByPlaceholder('填写18位居民身份证号码').fill('110101199001010015');await p.getByRole('button',{name:'下一步',exact:true}).click();
 return (await p.locator('body').innerText()).slice(-800);
}
