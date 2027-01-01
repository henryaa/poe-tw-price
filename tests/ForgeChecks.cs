// Runs the embedded Windows UI without a production profile or game hotkeys.
using System;
using System.IO;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.WinForms;
class ForgeChecks {
 const BindingFlags Flags=BindingFlags.NonPublic|BindingFlags.Public|BindingFlags.Instance;
 static WebView2 web;
 static bool quote;
 static async Task Wait(string expr){
  for(int i=0;i<750;i++){
   if(web.CoreWebView2!=null && await web.ExecuteScriptAsync("!!("+expr+")")=="true")return;
   await Task.Delay(75);
  }
  throw new Exception("timeout "+expr+" "+await web.ExecuteScriptAsync("document.body?.innerText.slice(-460)"));
 }
 static async Task Run(){
  await Wait("document.querySelector('#openForge') && !document.querySelector('#openForge').hidden && !document.querySelector('#input').disabled");
  if(Array.IndexOf(Environment.GetCommandLineArgs(),"--gear")>=0){
   await Wait("window.gearReview && !document.querySelector('#finder').hidden && !document.querySelector('#forge').open");
   await web.ExecuteScriptAsync("document.querySelector('#findShortcuts button').click()");
   await Wait("document.querySelector('#findSlot').value==='armour.boots' && !document.querySelector('#sockets').hidden");
   await web.ExecuteScriptAsync("for(const id of ['socketMin','socketMax']){const el=document.getElementById(id);el.value='2';el.dispatchEvent(new Event('input'))}");
   await Wait("document.querySelector('#output').innerText.includes('符文插槽 2')");
   Console.WriteLine("PASS gear preview · boots and socket range");
   await web.ExecuteScriptAsync("document.querySelector('#clear').click();document.querySelector('.examples button:nth-of-type(2)').click()");
   await Wait("document.querySelector('#findSlot').value==='accessory.ring' && document.querySelector('#sockets').hidden && document.querySelector('#socketMin').value==='' && document.querySelector('#equipmentStats #mods .mod')");
   await web.ExecuteScriptAsync("document.querySelector('#findTradeGroup').open=true;document.querySelector('#findCoin').value='divine';const field=document.querySelector('#findBudget');field.value='12';field.dispatchEvent(new Event('input'))");
   await Wait("document.querySelector('#output').innerText.includes('最高 12') && !document.querySelector('#price').disabled");
   Console.WriteLine("PASS gear preview · appraisal and budget");
   await web.ExecuteScriptAsync("document.querySelector('#forgeDesk').click()");
   await Wait("document.querySelector('.fgStarters button')");
   await web.ExecuteScriptAsync("document.querySelector('.fgStarters button').click()");
   await Wait("document.querySelectorAll('.fgPending').length===2 && document.querySelector('.fgQuick').innerText.includes('本手命中')");
   await web.ExecuteScriptAsync("document.querySelector('.fgAdjust button').click();document.querySelector('.fgEditing button:nth-child(3)').click()");
   await Wait("document.querySelectorAll('.fgPending').length===2");
   Console.WriteLine("PASS embedded workbench · plan and undo");
   await web.ExecuteScriptAsync("document.querySelector('#forgeClose').click();document.querySelector('#uniqueScan').click();document.querySelector('#uniqueText').value='魔血\\n實用腰帶';document.querySelector('#uniqueLens .chip').click()");
   await Wait("document.querySelector('#uniqueStatus').dataset.kind==='exact' && document.querySelector('.uniqueMatch').innerText.includes('魔血')");
   Console.WriteLine("PASS embedded local unique catalogue · name and base");
   return;
  }
  if(Array.IndexOf(Environment.GetCommandLineArgs(),"--release")>=0){
   await Wait("!document.querySelector('#forge').open && !window.forgeReview");
   Console.WriteLine("PASS release startup");
  }else{
   await Wait("document.querySelector('#forge').open && document.querySelector('#forgePaste')");
   await web.ExecuteScriptAsync("document.querySelector('#forgeClose').click()");
   await Task.Delay(200);
  }
  await web.ExecuteScriptAsync("document.querySelector('#navToggle').click();document.querySelector('#openCodex').click()");
  await Wait("document.querySelectorAll('#codex .cxTabs button').length===4");
  await web.ExecuteScriptAsync("document.querySelectorAll('#codex .cxTabs button')[3].click()");
  await Wait("document.querySelector('.cxQuoteSummary')?.textContent.includes('826') && [...document.querySelectorAll('.cxUnique')].some(x=>x.innerText.includes('魔血'))");
  Console.WriteLine("PASS embedded TW unique drops over 10 D");
  if(Array.IndexOf(Environment.GetCommandLineArgs(),"--dropQuote")>=0){
   await web.ExecuteScriptAsync("[...document.querySelectorAll('.cxUnique button')].find(x=>x.textContent==='查價'&&x.closest('.cxUnique').innerText.includes('魔血')).click()");
   await Wait("!document.querySelector('.cxQuoteSummary + small')?.textContent.includes('正在核對') && document.querySelector('.cxQuoteSummary + small')?.textContent.length>0");
   Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('.cxQuoteSummary + small').textContent"));
  }
  await web.ExecuteScriptAsync("document.querySelector('#codex .heading button').click();document.querySelector('#openForge').click()");
  await Wait("document.querySelector('#forgePaste')");
  await web.ExecuteScriptAsync("document.querySelector('.fgTermName').click()");
  await Wait("document.querySelector('.fgRanks button[data-tier]') && document.querySelector('.fgCard').innerText.includes('0 / 0')");
  Console.WriteLine("PASS select stat before tier");
  await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgWork button')].find(x=>x.textContent==='影片戒指範例').click()");
  await Wait("document.querySelector('.fgCard').innerText.includes('2 / 6')");
  await Wait("document.querySelector('.fgQuick')?.innerText.includes('1.971%')");
  Console.WriteLine("PASS embedded ring 2/6");
  await web.ExecuteScriptAsync("document.querySelectorAll('#forgeTabs button')[1].click()");
  await Wait("document.querySelector('.fgHero')?.innerText.includes('崇高石')");
  await Wait("document.querySelector('.fgWeightSource').innerText.includes('200 / 200') && document.querySelector('.fgHero').innerText.includes('1.971%')");
  Console.WriteLine("PASS advice + 200/200 + 1.971%");
  await web.ExecuteScriptAsync("document.querySelector('.fgMethodOdds > summary').click()");
  await Wait("document.querySelector('.fgMethodOdds')?.innerText.includes('大幅提升之兆')");
  Console.WriteLine("PASS additional weighted methods");
  if(quote){
   await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgList button')].find(x=>x.querySelector('.fgRoute span')?.innerText==='高階崇高石').click();document.querySelectorAll('#forgeTabs button')[2].click();[...document.querySelectorAll('.fgWork button')].find(x=>x.innerText==='只更新本手').click()");
   await Wait("document.querySelector('#forgeMsg')?.innerText.includes('本次取價')");
   Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('#forgeMsg').innerText+' '+[...document.querySelectorAll('.fgPrice')].find(x=>x.innerText.startsWith('高階崇高石')).innerText"));
   Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('.fgBill').innerText"));
  }
  await web.ExecuteScriptAsync("document.querySelectorAll('#forgeTabs button')[3].click();[...document.querySelectorAll('.fgWork button')].find(x=>x.innerText.includes('500')).click()");
  await Wait("document.querySelector('#forgeMsg')?.innerText.includes('模擬完成')");
  Console.WriteLine("PASS worker");
  Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('.fgWork').innerText.slice(0,340)"));
  await web.ExecuteScriptAsync("document.querySelectorAll('#forgeTabs button')[0].click();document.querySelector('.fgWork summary').click();for(let i=0;i<2;i++)[...document.querySelectorAll('.fgWork button')].find(x=>x.textContent==='賽季重鑄範例').click()");
  await Wait("document.querySelector('.fgRecipes')?.innerText.includes('永恆金錠')");
  await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgRecipes summary')].find(x=>x.innerText.includes('永恆金錠')).click();[...document.querySelectorAll('.fgRecipes details[open] button')].find(x=>x.innerText==='預演此結果').click()");
  await Wait("document.querySelector('.fgCard').innerText.includes('完美熔爐標記')");
  Console.WriteLine("PASS seasonal preview");
  await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgTrial button')].find(x=>x.innerText==='結束預演').click();document.querySelectorAll('#forgeTabs button')[5].click();[...document.querySelectorAll('.fgWork button')].find(x=>x.innerText==='比較多步成本').click()");
  await Wait("document.querySelector('#forgeMsg').innerText.includes('比較完成') && document.querySelector('.fgWeightSource').innerText.includes('比較首列')");
  Console.WriteLine("PASS guide + planner");
  await web.ExecuteScriptAsync("document.querySelectorAll('#forgeTabs button')[6].click();[...document.querySelectorAll('.fgWork button')].find(x=>x.innerText==='沙誓便鞋').click()");
  await Wait("document.querySelector('.fgPick') && document.querySelector('.fgWork').innerText.includes('高階混沌石')");
  Console.WriteLine("PASS scout + boots");
  await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgWork button')].find(x=>x.innerText==='預測花費').click()");
  await Wait("document.querySelector('.fgProjection')?.innerText.includes('1,678.845 D') && document.querySelector('.fgFix')?.innerText.includes('65.6 次')");
  Console.WriteLine("PASS forecast + conditional recovery");
  await Wait("document.querySelector('.fgExit select')?.value==='ChaosResist5'");
  await web.ExecuteScriptAsync("let resale=document.querySelector('.fgExit input[type=number]');resale.value='40';resale.dispatchEvent(new Event('change'))");
  await Wait("document.querySelector('.fgExit')?.innerText.includes('賺 13.344 D') && document.querySelector('.fgExit')?.innerText.includes('還需 55 D')");
  Console.WriteLine("PASS sale scenario + switch");
  await Wait("document.querySelector('.fgStrategy')?.innerText.includes('1,638.845 D') && document.querySelector('.fgGems')?.textContent.includes('頂值')");
  await web.ExecuteScriptAsync("let sold=document.querySelector('.fgRisk input[aria-label*=售出]');sold.value='95';sold.dispatchEvent(new Event('change'))");
  await Wait("document.querySelector('.fgRisk')?.innerText.includes('96.143%') && document.querySelector('.fgRisk')?.innerText.includes('6.253%')");
  Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('.fgStrategy').innerText+' '+document.querySelector('.fgRisk').innerText"));
  Console.WriteLine("PASS gross + recovery + budgets + merchant + treasure");
  Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('.fgExit').innerText"));
  Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('.fgProjection').innerText+' '+document.querySelector('.fgFix').innerText"));
  await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgTrial button')].find(x=>x.innerText==='結束預演').click()");
  await Wait("document.querySelector('.fgPick')");
  if(Array.IndexOf(Environment.GetCommandLineArgs(),"--sale")>=0){
   await web.ExecuteScriptAsync("document.querySelectorAll('#forgeTabs button')[7].click()");
   await Wait("document.querySelector('.fgExit') && document.querySelector('#forgeMsg').innerText.includes('預測完成')");
   await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgExit button')].find(x=>x.innerText==='查台服同裝掛價').click()");
   await Wait("document.querySelector('.fgExit')?.innerText.includes('時間排除') || document.querySelector('#forgeMsg').innerText.includes('未更新掛價')");
   Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('#forgeMsg').innerText+' '+document.querySelector('.fgExit').innerText"));
   await Wait("document.querySelector('.fgExit')?.innerText.includes('時間排除')");
   Console.WriteLine("PASS live resale lookup");
  }
  if(Array.IndexOf(Environment.GetCommandLineArgs(),"--boots")>=0){
   await web.ExecuteScriptAsync("document.querySelectorAll('#forgeTabs button')[0].click();let act=n=>[...document.querySelectorAll('.fgWork button')].find(e=>e.innerText===n).click();document.querySelector('input[list=forgeBases]').value='沙誓便鞋';document.querySelector('.fgWork input[type=number]').value='82';act('套用底材並另開計畫');act('套用底材並另開計畫');act('實物與保詞 0');for(let word of ['MovementVelocity T1','ChaosResistance T2']){let i=document.querySelector('#forgeFind');i.value=word;i.dispatchEvent(new Event('input'));document.querySelector('.fgList button').click()};document.querySelectorAll('#forgeTabs button')[7].click()");
   await Wait("document.querySelector('.fgCore') && document.querySelector('.fgCard').innerText.includes('沙誓便鞋') && document.querySelector('.fgJournal')");
  }
  if(Array.IndexOf(Environment.GetCommandLineArgs(),"--core")>=0||Array.IndexOf(Environment.GetCommandLineArgs(),"--boots")>=0){
   await web.ExecuteScriptAsync("document.querySelectorAll('#forgeTabs button')[7].click()");
   await Wait("document.querySelector('.fgCore')");
   await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgExit button')].find(x=>x.innerText==='估目前裝備')?.click();document.querySelector('.fgCore summary').click();document.querySelectorAll('.fgCore input')[2]?.click();[...document.querySelectorAll('.fgCore button')].find(x=>x.innerText==='從低價查核心詞').click()");
   await Wait("document.querySelector('.fgCore')?.innerText.includes('時間排除') || document.querySelector('#forgeMsg').innerText.includes('未更新掛價')");
   Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('#forgeMsg').innerText+' '+document.querySelector('.fgCore').textContent"));
   await Wait("document.querySelector('.fgCore')?.innerText.includes('時間排除')");
   Console.WriteLine("PASS live core lookup");
  }
  if(Array.IndexOf(Environment.GetCommandLineArgs(),"--forecast")>=0){
   await web.ExecuteScriptAsync("document.querySelectorAll('#forgeTabs button')[7].click()");
   await Wait("document.querySelector('.fgProjection') && document.querySelector('#forgeMsg').innerText.includes('預測完成')");
   await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgWork button')].find(x=>x.innerText==='更新台服成交價並重算').click()");
   await Wait("document.querySelector('.fgProjection') && document.querySelector('#forgeMsg').innerText.includes('預測完成') && document.querySelector('.fgWork').innerText.includes('1 D ≈')");
   Console.WriteLine("PASS live prices + forecast");
   Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('.fgWork').innerText.slice(0,490)"));
  }
  if(Array.IndexOf(Environment.GetCommandLineArgs(),"--pages")>=0){
   await web.ExecuteScriptAsync("let field=document.querySelector('select[aria-label=至少符合幾組]');field.value='2';field.dispatchEvent(new Event('change'));[...document.querySelectorAll('.fgWork button')].find(x=>x.innerText==='搜尋台服半成品').click()");
   await Wait("document.querySelector('.fgShortlist') && !document.querySelector('.fgWork').innerText.includes('停止搜尋與比較')");
   Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('.fgScoutResult').innerText"));
   await Task.Delay(2500);
   await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgWork button')].find(x=>x.innerText.includes('再取 ')).click()");
   await Wait("document.querySelector('.fgScoutResult')?.innerText.includes('已查 20 /') && !document.querySelector('.fgWork').innerText.includes('停止搜尋與比較')");
   Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('.fgScoutResult').innerText+' '+document.querySelector('#forgeMsg').innerText+' '+document.querySelector('.fgCounts').innerText"));
   Console.WriteLine("PASS two pages");
  }
  if(Array.IndexOf(Environment.GetCommandLineArgs(),"--scout")>=0){
   await web.ExecuteScriptAsync("[...document.querySelectorAll('.fgWork button')].find(x=>x.innerText==='搜尋台服半成品').click()");
   await Wait("!document.querySelector('.fgWork').innerText.includes('停止搜尋與比較')");
   Console.WriteLine(await web.ExecuteScriptAsync("document.querySelector('#forgeMsg').innerText+' '+document.querySelector('.fgWork').textContent.slice(0,2200)"));
   await Wait("document.querySelector('.fgScoutResult')?.innerText.includes('交易站符合')");
   Console.WriteLine("PASS live scout");
  }
 }
 [STAThread] static void Main(string[] args){
  Console.OutputEncoding=System.Text.Encoding.UTF8;
  quote=args.Length>1 && args[1]=="--quote";
  Application.EnableVisualStyles();
  Application.SetCompatibleTextRenderingDefault(false);
  var program=Assembly.LoadFrom(Path.Combine(AppDomain.CurrentDomain.BaseDirectory,"XingHeng.exe"));
  var t=program.GetType("XingHeng.PanelWindow");
  var app=(Form)Activator.CreateInstance(t,Flags,null,new object[]{Path.GetFullPath(args[0]),true},null);
  app.Opacity=0;app.ShowInTaskbar=false;
  web=(WebView2)t.GetField("web",Flags).GetValue(app);
  app.Shown+=async delegate{
   try{await Run();}
   catch(Exception ex){Console.WriteLine(ex);Environment.ExitCode=1;}
   app.Close();
  };
  Application.Run(app);
 }
}
