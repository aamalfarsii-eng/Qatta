const {chromium}=require('playwright'),assert=require('node:assert/strict');
(async()=>{
 // Standalone smoke test. Run against a local production build in a fresh context.
 const cr=process.env.HISBA_SERVERLESS ? (await import('@sparticuz/chromium')).default : null;
 const b=await chromium.launch(cr ? {executablePath:await cr.executablePath(),args:[...cr.args,'--disable-gpu']} : {});
 const p=await b.newPage({reducedMotion:'reduce',viewport:{width:390,height:844}});
 const body=()=>p.locator('body').innerText();
 const txt=s=>p.getByText(s,{exact:true}).filter({visible:true}).first(),click=async s=>txt(s).click();
 const btn=s=>p.getByRole('button',{name:s,exact:true}).filter({visible:true}).first().click();
 const test=async s=>{await txt(s).waitFor({state:'visible'});console.log('OK',s)};
 const width=async(w,label)=>{
   await p.setViewportSize({width:w,height:850});
   await p.evaluate(()=>document.fonts.ready);
   const sizes=await p.evaluate(()=>[innerWidth,document.documentElement.scrollWidth]);
   console.log(label,sizes);
   assert.equal(sizes[0],sizes[1]);
 };
 const errors=[];
 p.on('pageerror',e=>{errors.push(e.message);console.log('pageerror',e.message.slice(0,150))});
 p.setDefaultTimeout(20000);
 await p.route('**/*',route=>{
   const {protocol,hostname}=new URL(route.request().url());
   if(['data:','blob:'].includes(protocol)||hostname==='127.0.0.1')return route.continue();
   return route.abort();
 });
 try{
 await p.goto('http://127.0.0.1:'+(Number(process.env.PORT)||3000),{timeout:80000});
 await test('استكشف حِسبة');
 await width(320,'login');
 const switchLanguage=async(label,expected)=>{
   await Promise.all([p.waitForEvent('load'),click(label)]);
   await test(expected);
 };
 await switchLanguage('English','Explore Hisba');
 await switchLanguage('العربية','استكشف حِسبة');
 await click('استكشف حِسبة'); await test('دفعة المقاول الثانية');
 for(const w of [320,390,768,1366]) await width(w,'home');
 if(process.env.HISBA_CAPTURE) await p.screenshot({path:'../desktop.png',timeout:45000,animations:'disabled'});
 await btn('طي القائمة');await test('إخفاء مبالغ النظرة العامة');await btn('توسيع القائمة');
 await click('إخفاء مبالغ النظرة العامة');assert.ok(!(await body()).includes('20,450'));await click('إظهار مبالغ النظرة العامة');
 await p.getByRole('button',{name:/التحويلات بين المشاركين/}).first().click();assert.ok(!(await body()).includes('دفعة المقاول الثانية'));await click('الكل');await test('دفعة المقاول الثانية');
 await width(390,'home');
 if(process.env.HISBA_CAPTURE) await p.screenshot({path:'../mobile.png',timeout:45000,animations:'disabled'});
 await p.locator('.buddy.is-still:visible').first().waitFor();
 await btn('رفيق حِسبة');await test('فتح أول تنبيه');await btn('إغلاق');
 await click('فواتيري');
 const q=p.getByRole('searchbox');for(const s of ['001','٠٠١','۰۰۱','اكْواب','٢٠٠','٢٠٢٦-١٢-١٨']){await q.fill(s);await p.getByText(/001 · متجر المنزل/).waitFor();assert.ok(!(await body()).includes('سوق الحي'));}
 console.log("search OK");await btn('إغلاق');
 const section=async name=>{await click('حساباتي');await p.getByRole('dialog').filter({visible:true}).last().getByText(name,{exact:true}).click()};
 await section('الشهري');await test('جرّب عملية شراء');await p.locator('summary').filter({hasText:'جرّب عملية شراء'}).click();await p.getByLabel('قيمة الشراء التجريبية').fill('١٥٠٠');await p.getByText(/^800 ر/).first().waitFor();console.log('sim 800');
 await section('المشاريع');await click('فتح');await test('المتبقي بعد أقرب دفعة');await p.getByText(/^25,650/).first().waitFor();await width(320,'project');
 await btn('رجوع');await section('الأحداث');await click('فتح');await test('أين تذهب الميزانية؟');
 await p.locator('summary').filter({hasText:'أين تذهب الميزانية؟'}).click();await p.getByRole('checkbox',{name:/احتساب الوفر/}).check();await p.getByText(/^720 ر/).first().waitFor();await p.locator('summary').filter({hasText:'أين تذهب الميزانية؟'}).click();
 await width(390,'trip');await click('المصروفات');await test('الشاليه ثلاث ليالٍ');await click('التخطيط');await test('إضافة بند مخطط');await click('الرحلة');await test('الحجوزات والمدن');await click('الملخص');
 await click('ملخص الرحلة والميزانية اليومية');await test('تنزيل كشف فردي');
 await btn('إضافة مصروف');await test('مصروف مدفوع');await width(320,'entry');
 await btn('1');await btn('0');await btn('0');await click('متابعة المصروف');await test('حفظ المصروف');
 await click('تفاصيل');
 const family=p.locator('summary').filter({hasText:'قسمة حسب الأيام وأفراد العائلة'});
 await family.click();await width(320,'family');await test('الحصص');await click('تطبيق ومراجعة المبالغ');await family.click();
 await click('حفظ المصروف');await test('4,930');
 await btn('إضافة مصروف');await click('بند مخطط');await btn('5');await btn('0');await click('متابعة التخطيط');await click('حفظ في الخطة');await test('4,930');
 await btn('إضافة مصروف');await click('مبلغ مسترجع');await btn('2');await btn('0');await click('متابعة الاسترجاع');await click('حفظ الاسترجاع');await test('4,910');
 await btn('إضافة مصروف');await click('تسجيل تسوية');await test('التحويلات المطلوبة');
 await btn('إضافة مصروف');await click('لصق رسالة بنك');await p.locator("textarea").first().waitFor();await btn("إغلاق");
 await btn('إضافة مصروف');await click('من فواتيري');await q.waitFor();await btn('إغلاق');
 await btn('إضافة مصروف');
 const fileChooser = p.waitForEvent('filechooser');
 await click('صورة أو PDF');
 const chooser=await fileChooser;
 assert.ok(chooser.isMultiple());
 await btn('إغلاق');
 console.log('bank paste, receipt archive and file picker OK');
 assert.deepEqual(errors,[]);console.log("PASSED");
 }catch(e){console.log(e.message.slice(0,600));process.exitCode=1}finally{await b.close()}
})()
