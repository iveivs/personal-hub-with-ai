import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';

const profile = await mkdtemp(join(tmpdir(), 'personalhub-browser-'));
const output = 'browser-smoke';
const url = 'http://127.0.0.1:4173/';
const serverMode=process.argv.includes('--server-mode');
const server = spawn(process.execPath, serverMode ? ['--experimental-strip-types','scripts/server-smoke-fixture.mjs'] : ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4173', '--strictPort'], { stdio: 'inherit' });
const browser = spawn(process.env.CHROME_BIN || 'google-chrome', ['--headless', '--disable-gpu', '--disable-dev-shm-usage', '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore', 'ignore', 'inherit'] });
browser.on('error', error => console.error('Chrome spawn failed:', error.message));
browser.on('exit', (code, signal) => console.log('Chrome exit:', code, signal));
let socket;
let sequence = 0;
const pending = new Map();

async function waitFor(fn, description) {
  let lastError;
  for (let i = 0; i < 250; i++) {
    try { const result = await fn(); if (result) return result; } catch (error) { lastError = error; /* Retry startup/navigation. */ }
    await delay(100);
  }
  if (lastError) console.error('Last wait error:', lastError.message);
  if (socket?.readyState === WebSocket.OPEN) {
    try { console.error('Page state:', await evaluate('({ hash: location.hash, heading: document.querySelector("main h1")?.textContent, ready: document.readyState })')); await screenshot('failure'); } catch { /* Preserve original failure. */ }
  }
  throw new Error('Timed out: ' + description);
}

function command(method, params = {}) {
  const id = ++sequence;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => { pending.delete(id); reject(new Error('CDP timeout: ' + method)); }, 10000);
    pending.set(id, { resolve, reject, timeout });
    socket.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const response = await command('Runtime.evaluate', { expression, returnByValue: true });
  if (response.exceptionDetails) throw new Error(JSON.stringify(response.exceptionDetails));
  return response.result.value;
}
async function screenshot(name) {
  const { data } = await command('Page.captureScreenshot', { format: 'png' });
  await writeFile(join(output, name + '.png'), Buffer.from(data, 'base64'));
}
async function viewport(width, height, mobile) {
  await command('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile });
}
async function navigate(hash) {
  await command('Page.navigate', { url: url + hash });
  await waitFor(() => evaluate('document.querySelector("main h1")?.textContent'), 'React render');
}

async function openAdd(){
 await evaluate('Array.from(document.querySelectorAll(\'button[aria-label="Добавить запись"]\')).find(b=>b.offsetWidth>0).click()');
 await waitFor(()=>evaluate('!!document.querySelector("dialog[open]")'),'global add');
}
async function go(path) {
 const selector='nav a[href="#'+path+'"]';
 const visible=()=>evaluate('Array.from(document.querySelectorAll('+JSON.stringify(selector)+')).some(a=>a.offsetWidth>0)');
 if(!await visible()){
  const section=['/inbox','/next','/waiting','/projects','/someday','/reference','/done','/tasks/calendar','/notes','/gtd-summary'].includes(path)?'tasks':['/sleep','/nutrition','/sport'].includes(path)?'health':'more';
  await evaluate('Array.from(document.querySelectorAll("nav a[data-section]")).find(a=>a.offsetWidth>0&&a.dataset.section==='+JSON.stringify(section)+').click()');
 }
 await waitFor(visible,'visible navigation link '+path);
 await evaluate('Array.from(document.querySelectorAll('+JSON.stringify(selector)+')).find(a=>a.offsetWidth>0).click()');
 await waitFor(()=>evaluate('location.hash.split("?")[0]==='+JSON.stringify('#'+path)),'route '+path);
}
async function calendarSmoke(server=false){
  const button=async(label,root='main')=>evaluate('Array.from(document.querySelectorAll('+JSON.stringify(root+' button')+')).find(b=>b.offsetWidth>0&&b.textContent.trim()==='+JSON.stringify(label)+').click()');
  const field=async(label,value)=>evaluate('(()=>{const l=Array.from(document.querySelectorAll("dialog label")).find(l=>l.textContent.trim()==='+JSON.stringify(label)+');const e=document.getElementById(l.htmlFor);Object.getOwnPropertyDescriptor(Object.getPrototypeOf(e),"value").set.call(e,'+JSON.stringify(value)+');e.dispatchEvent(new Event(e.tagName==="SELECT"?"change":"input",{bubbles:true}));})()');
  const eventTitle=server?'Серверное событие':'Тестовое событие';
  const eventButton=async(title)=>evaluate('Array.from(document.querySelectorAll("main button")).find(b=>b.offsetWidth>0&&b.querySelector("strong")?.textContent==='+JSON.stringify(title)+').click()');
  await go('/calendar');
  await waitFor(()=>evaluate('Array.from(document.querySelectorAll("main button")).some(b=>b.textContent==="Добавить событие"&&!b.disabled)'),'calendar ready');
  if(server)await button('Добавить событие');
  else{
   await openAdd();
   await evaluate('Array.from(document.querySelectorAll("dialog button")).find(b=>b.textContent.includes("Событие")).click()');
  }
  await waitFor(()=>evaluate('!!document.querySelector("dialog[open]")'),'calendar dialog');
  await field('Название',eventTitle);
  await field('Повтор','daily');
  await field('Окончание повторов','count');
  await field('Количество событий','3');
  await button('Сохранить событие','dialog');
  if(server){
   await waitFor(()=>evaluate('document.querySelector("dialog")?.textContent.includes("Не удалось подтвердить операцию")'),'calendar error retains dialog');
   assert.equal(await evaluate('document.querySelector("dialog input").value'),eventTitle);
   await button('Сохранить событие','dialog');
  }
  await waitFor(()=>evaluate('!document.querySelector("dialog") && document.querySelector("main").textContent.includes('+JSON.stringify(eventTitle)+')'),'event saved');
  await command('Page.reload');
  await waitFor(()=>evaluate('document.querySelector("main")?.textContent.includes('+JSON.stringify(eventTitle)+')'),'calendar event persisted');
  await button('›');
  await waitFor(()=>evaluate('document.querySelector("main")?.textContent.includes('+JSON.stringify(eventTitle)+')'),'next daily occurrence');
  await eventButton(eventTitle);
  await field('Название',eventTitle+' изменено');
  await button('Сохранить событие','dialog');
  await waitFor(()=>evaluate('!document.querySelector("dialog") && document.querySelector("main").textContent.includes('+JSON.stringify(eventTitle+' изменено')+')'),'single occurrence changed');
  await eventButton(eventTitle+' изменено');
  await button('Удалить','dialog');
  await button('Подтвердить удаление','dialog');
  await waitFor(()=>evaluate('!document.querySelector("dialog") && document.querySelector("main").textContent.includes("Корзина событий (1)")'),'event trashed');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(s=>s.textContent.includes("Корзина событий")).click()');
  await button('Восстановить');
  await waitFor(()=>evaluate('document.querySelector("main")?.textContent.includes("Корзина событий (0)")'),'event restored');
  await button('‹');
  await waitFor(()=>evaluate('Array.from(document.querySelectorAll("main button")).some(b=>b.querySelector("strong")?.textContent==='+JSON.stringify(eventTitle)+')'),'original event unchanged');
  await button('Месяц');
  await waitFor(()=>evaluate('document.querySelector("main button[aria-current=date]")?.getAttribute("aria-label")?.includes("событий: 1")'),'month event marker');
  if(server)assert.equal(await evaluate('localStorage.getItem("personalhub.react.preview.calendar.v1")'),null);
}
async function verifyBuildVersion(previous, mobile=false){
  const value=await waitFor(()=>evaluate(`(()=>{
    const footer=document.querySelector('[data-build-version]');
    const version=document.querySelector('meta[name=personalhub-version]')?.content;
    const timestamp=document.querySelector('meta[name=personalhub-built-at]')?.content;
    if(!footer||!version||!timestamp)return null;
    const date=new Date(timestamp);
    const expected='Версия '+version+' · '+date.toLocaleDateString('ru-RU',{timeZone:'Europe/Moscow'})+', '+date.toLocaleTimeString('ru-RU',{timeZone:'Europe/Moscow',hour:'2-digit',minute:'2-digit',hourCycle:'h23'})+' МСК';
    return {text:footer.textContent,expected,timestamp,count:document.querySelectorAll('[data-build-version]').length};
  })()`),'build version visible');
  assert.equal(value.text,value.expected);
  assert.equal(value.count,1);
  if(previous)assert.deepEqual(value,previous,'Build metadata must survive reload/navigation');
  if(mobile){
    await evaluate('window.scrollTo(0,document.documentElement.scrollHeight)');
    await waitFor(()=>evaluate(`(()=>{
      const f=document.querySelector('[data-build-version]').getBoundingClientRect();
      const n=document.querySelector('nav[aria-label="Основная навигация"]').getBoundingClientRect();
      return f.bottom<=n.top+1&&f.top>=0&&f.width>0&&document.documentElement.scrollWidth<=window.innerWidth;
    })()`),'version above mobile navigation');
    await evaluate('window.scrollTo(0,0)');
  }
  return value;
}
// Exercise the shared navigator on both consuming routes, not separate page styles.
async function monthNavigatorSmoke(){
  const select='select[aria-label="Месяц статистики"]';
  const previous='button[aria-label="Предыдущий месяц"]';
  const next='button[aria-label="Следующий месяц"]';
  const geometry=async(stacked=false)=>evaluate(`(()=>{
    const field=document.querySelector('${select}');
    const row=field.parentElement;
    const label=row.previousElementSibling;
    const [prev,month,following]=Array.from(row.children,el=>el.getBoundingClientRect());
    const r=row.getBoundingClientRect();
    const equal=(a,b)=>Math.abs(a-b)<1;
    const square=b=>equal(b.width,b.height)&&b.width>=44;
    const within=b=>b.left>=r.left-1&&b.right<=r.right+1;
    return label.control===field&&label.textContent==='Месяц'&&label.getBoundingClientRect().bottom<=r.top
      &&square(prev)&&square(following)&&equal(prev.height,month.height)&&equal(following.height,month.height)
      &&[prev,month,following].every(within)&&row.scrollWidth<=row.clientWidth+1
      &&(${stacked}?prev.bottom<=month.top&&month.bottom<=following.top&&equal(month.width,r.width)
        :equal(prev.top,month.top)&&equal(month.top,following.top)&&equal(prev.left,r.left)&&equal(following.right,r.right)
          &&equal(month.left-prev.right,8)&&equal(following.left-month.right,8));
  })()`);
  const themeButton='button[aria-label^="Тема:"]';
  const cycleTheme=async()=>evaluate('document.querySelector('+JSON.stringify(themeButton)+').click()');
  async function key(key,code,number){
    await command('Input.dispatchKeyEvent',{type:'keyDown',key,code,windowsVirtualKeyCode:number,nativeVirtualKeyCode:number,...(key===' '?{text:' ',unmodifiedText:' '}: {})});
    await command('Input.dispatchKeyEvent',{type:'keyUp',key,code,windowsVirtualKeyCode:number,nativeVirtualKeyCode:number});
  }
  for(const theme of ['dark','light']){
    if(theme==='light'){
      await cycleTheme();
      await waitFor(()=>evaluate('!document.documentElement.dataset.theme'),'navigator system theme');
      await cycleTheme();
    }
    await waitFor(()=>evaluate('document.documentElement.dataset.theme==='+JSON.stringify(theme)),'navigator theme '+theme);
    for(const [path,title] of [['/sport','Спорт'],['/finance','Финансы']]){
      await viewport(390,844,true);
      await go(path);
      await waitFor(()=>evaluate('document.querySelector("main h1")?.textContent.includes('+JSON.stringify(title)+')&&!!document.querySelector('+JSON.stringify(select)+')'),'navigator '+title);
      for(const width of [320,390,440,1440]){
        await viewport(width,844,width<761);
        await waitFor(()=>geometry(),title+' '+theme+' aligned navigator at '+width);
      }
      await viewport(390,844,true);
      await evaluate('document.documentElement.style.fontSize="200%"');
      try{await waitFor(()=>geometry(true),title+' '+theme+' navigator text reflow');}
      finally{await evaluate('document.documentElement.style.removeProperty("font-size")');}
      const original=await evaluate('document.querySelector('+JSON.stringify(select)+').value');
      assert.equal(await evaluate('document.querySelector('+JSON.stringify(next)+').disabled'),true);
      await evaluate('document.querySelector('+JSON.stringify(previous)+').click()');
      await waitFor(()=>evaluate('!document.querySelector('+JSON.stringify(next)+').disabled'),'previous month enables next');
      assert.notEqual(await evaluate('document.querySelector('+JSON.stringify(select)+').value'),original);
      await evaluate('document.querySelector('+JSON.stringify(previous)+').focus()');
      await key('Tab','Tab',9);
      assert.ok(await evaluate('document.activeElement===document.querySelector('+JSON.stringify(select)+')&&document.activeElement.matches(":focus-visible")'));
      await key('Tab','Tab',9);
      assert.ok(await evaluate('document.activeElement===document.querySelector('+JSON.stringify(next)+')&&document.activeElement.matches(":focus-visible")'));
      await key(' ','Space',32);
      await waitFor(()=>evaluate('document.querySelector('+JSON.stringify(select)+').value==='+JSON.stringify(original)+'&&document.querySelector('+JSON.stringify(next)+').disabled'),'keyboard next month');
      await evaluate('document.querySelector('+JSON.stringify(previous)+').click()');
      await waitFor(()=>evaluate('!document.querySelector('+JSON.stringify(next)+').disabled'),'previous month for select');
      await evaluate('document.querySelector('+JSON.stringify(select)+').focus()');
      await key('ArrowUp','ArrowUp',38);
      await waitFor(()=>evaluate('document.querySelector('+JSON.stringify(select)+').value==='+JSON.stringify(original)+'&&document.querySelector('+JSON.stringify(next)+').disabled'),'native select keyboard change');
    }
  }
  await cycleTheme(); // Restore dark, so the existing dark -> system test remains unchanged.
  await waitFor(()=>evaluate('document.documentElement.dataset.theme==="dark"'),'restore dark theme');
  console.log('MonthNavigator: both routes, both themes, 320/390/440/1440px, enlarged text and keyboard passed.');
}
async function sportJournalSmoke(){
 const selector='[data-workout-journal]';
 const key='personalhub.react.preview.sport.v1';
 await go('/sport');
 await waitFor(()=>evaluate('!!document.querySelector("[data-workout-journal]")'),'existing sport journal');
 await evaluate(`(()=>{
  const envelope=JSON.parse(localStorage.getItem(${JSON.stringify(key)})),data=envelope.data;
  const w=data.entries[0],set=(id,name,exerciseId,reps,kg)=>({id,name,exerciseId,reps,kg,minutes:null});
  const name='Тяга длинное название упражнения для проверки переноса';
  data.exercises=[{id:'a',name,groups:['Спина'],aliases:[],version:1,deletedAt:null},{id:'b',name:'Жим',groups:['Грудь'],aliases:[],version:1,deletedAt:null}];
  w.sets=[set('a1',name,'a',8,7.5),set('b1','Жим','b',null,0),set('a2',name,'a',12,null),set('c1','Старая запись',null,null,null),set('a3',name,'a',null,10)];
  data.entries.push({...w,id:'cardio-fixture',title:'Кардио без подходов',type:'Кардио',sets:[],minutes:null,muscleGroups:null,time:null});
  localStorage.setItem(${JSON.stringify(key)},JSON.stringify(envelope));
 })()`);
 await command('Page.reload');
 await waitFor(()=>evaluate('document.querySelectorAll("[data-workout-journal]").length===2'),'two journal cards');
 assert.equal(await evaluate('document.querySelectorAll("[data-workout-journal] table").length'),0);
 await evaluate('document.querySelector("[data-workout-journal] button").focus()');
 await command('Input.dispatchKeyEvent',{type:'keyDown',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32,text:' ',unmodifiedText:' '});
 await command('Input.dispatchKeyEvent',{type:'keyUp',key:' ',code:'Space',windowsVirtualKeyCode:32,nativeVirtualKeyCode:32});
 await waitFor(()=>evaluate('document.querySelector("[data-workout-journal] button").getAttribute("aria-expanded")==="true"'),'journal keyboard expansion');
 await waitFor(()=>evaluate('document.querySelectorAll("[data-workout-journal] tbody tr").length===3'),'group all sets');
 assert.ok(await evaluate('document.querySelectorAll("[data-workout-journal] button[aria-expanded=false]").length===1'));
 assert.ok(await evaluate('document.querySelector("[data-workout-journal] tbody").textContent.includes("3 × 8–12*")&&document.querySelector("[data-workout-journal] tbody").textContent.includes("7,5–10 кг*")&&document.querySelector("[data-workout-journal] tbody").textContent.includes("2 из 3")&&document.querySelector("[data-workout-journal] tbody").textContent.includes("0 кг")'));
 const card='document.querySelector("[data-workout-journal]")';
 const geometry=()=>evaluate(`(()=>{const c=${card};return c.scrollWidth<=c.clientWidth+1&&c.querySelector('table').scrollWidth<=c.clientWidth+1&&document.documentElement.scrollWidth<=innerWidth+1})()`);
 for(const theme of ['dark','light']){
  if(theme==='light'){await evaluate(`document.querySelector('button[aria-label^="Тема:"]').click()`);await waitFor(()=>evaluate('!document.documentElement.dataset.theme'),'system theme');await evaluate(`document.querySelector('button[aria-label^="Тема:"]').click()`);}
  await waitFor(()=>evaluate('document.documentElement.dataset.theme==='+JSON.stringify(theme)),'journal '+theme);
  for(const width of [320,390,440,1440]){
   await viewport(width,844,width<761);
   await waitFor(()=>geometry(),'journal '+theme+' '+width);
   if(theme==='dark'&&(width===390||width===1440)){
    await evaluate(card+'.scrollIntoView({block:"start"})');
    await screenshot(width===390?'sport-journal-iphone':'sport-journal-mac');
   }
  }
  await viewport(390,844,true);
  await evaluate('document.documentElement.style.fontSize="200%"');
  try{await waitFor(()=>geometry(),'journal large text '+theme);}
  finally{await evaluate('document.documentElement.style.removeProperty("font-size")');}
 }
 await evaluate(`document.querySelector('button[aria-label^="Тема:"]').click()`);
 await waitFor(()=>evaluate('document.documentElement.dataset.theme==="dark"'),'restore dark');
 await evaluate('Array.from('+card+'.querySelectorAll("button")).find(b=>b.textContent==="Изменить тренировку").click()');
 await waitFor(()=>evaluate(card+`.querySelectorAll('input[aria-label^="Вес, кг"]').length===5`),'exact editor sets');
 assert.equal(await evaluate(card+`.querySelector('input[aria-label="Вес, кг 1"]').value`),'7.5');
 assert.equal(await evaluate(card+`.querySelector('input[aria-label="Вес, кг 3"]').value`),'');
 await evaluate('Array.from('+card+'.querySelectorAll("button")).find(b=>b.textContent==="Отмена").click()');
 await waitFor(()=>evaluate(card+'.querySelectorAll("tbody tr").length===3'),'cancel keeps expanded');
 await evaluate('document.querySelectorAll("[data-workout-journal]")[1].querySelector("button").click()');
 assert.ok(await evaluate('document.querySelectorAll("[data-workout-journal]")[1].textContent.includes("Длительность не указана")&&!document.querySelectorAll("[data-workout-journal]")[1].querySelector("table")'));
 console.log('Sport journal: grouping, unknowns, exact edit/cancel, keyboard, 320/390/440/1440, both themes and 200% text passed.');
}
async function shellSmoke(){
 const heading=label=>waitFor(()=>evaluate('document.querySelector("main h1")?.textContent.includes('+JSON.stringify(label)+')'),'heading '+label);
 const visiblePrimary=()=>evaluate('Array.from(document.querySelectorAll("nav a[data-section]")).filter(a=>a.offsetWidth>0).map(a=>a.dataset.section)');
 const clickSection=id=>evaluate('Array.from(document.querySelectorAll("nav a[data-section]")).find(a=>a.offsetWidth>0&&a.dataset.section==='+JSON.stringify(id)+').click()');
 const close=async()=>{await evaluate(`document.querySelector('dialog button[aria-label="Закрыть"]').click()`);await waitFor(()=>evaluate('!document.querySelector("dialog")'),'close add');};
 await heading('Календарь');
 assert.deepEqual(await visiblePrimary(),['calendar','tasks','health','finance','more']);
 await evaluate(`document.querySelector('button[aria-label^="Тема:"]').click()`);
 await waitFor(()=>evaluate('document.documentElement.dataset.theme==="light"'),'shell light');
 await screenshot('ds2-mac-calendar-light');
 await go('/next');await heading('Следующие');await go('/health');await heading('Здоровье');
 await clickSection('tasks');await heading('Следующие');await go('/health');await heading('Здоровье');
 await viewport(390,844,true);
 assert.deepEqual(await visiblePrimary(),['calendar','tasks','health','finance','more']);
 assert.ok(await evaluate('document.querySelector("main").textContent.includes("Не внесён")&&document.querySelector("main").textContent.includes("Нет записей")'));
 await screenshot('ds2-iphone-health-light');
 await evaluate('Array.from(document.querySelectorAll("main button")).find(b=>b.textContent.includes("Записать сон")).click()');
 await waitFor(()=>evaluate('!!document.querySelector("dialog input")'),'direct health add');
 await close();
 for(const [label,selector] of [['Задача','input[aria-label="Быстрый ввод во Входящие"]'],['Заметка','textarea[aria-label="Текст заметки"]'],['Событие','input[type="datetime-local"]'],['Сон','input'],['Питание','input[aria-label="Блюдо"]'],['Тренировка','input[aria-label="Название тренировки"]'],['Финансы','input[aria-label="Сумма, ₽"]'],['Самочувствие','textarea[aria-label="Самочувствие"]']]){
   await openAdd();
   await evaluate('Array.from(document.querySelectorAll("dialog button")).find(b=>b.textContent.includes('+JSON.stringify(label)+')).click()');
   await waitFor(()=>evaluate('!!document.querySelector('+JSON.stringify('dialog '+selector)+')'),'existing form '+label);
   await close();
 }
 await go('/sleep');await heading('Сон');assert.ok(await evaluate('!!document.querySelector(\'nav[aria-label="Модули здоровья"] a[aria-current="page"]\')'));
 await go('/health');await heading('Здоровье');
 await command('Page.reload');await heading('Здоровье');
 await go('/more');await heading('Ещё');await go('/today');await heading('Сегодня');
 await navigate('#/calendar?date=2026-12-30&view=week');await heading('Календарь');
 await command('Page.reload');await heading('Календарь');assert.equal(await evaluate('location.hash'),'#/calendar?date=2026-12-30&view=week');
 await go('/health');await heading('Здоровье');
 await command('Runtime.evaluate',{expression:'history.back()'});
 await waitFor(()=>evaluate('location.hash==="#/calendar?date=2026-12-30&view=week"'),'back preserves calendar parameters');
 await go('/health');await heading('Здоровье');
 const geometry=()=>evaluate(`(()=>{const nav=Array.from(document.querySelectorAll("nav")).find(n=>n.offsetWidth>0&&n.querySelectorAll("[data-section]").length===5);return !!nav&&document.documentElement.scrollWidth<=innerWidth+1&&Array.from(nav.querySelectorAll("a")).every(a=>a.getBoundingClientRect().height>=44)})()`);
 for(const theme of ['light','dark']){
  if(theme==='light'){await waitFor(geometry,'shell light initial');}else await evaluate(`document.querySelector('button[aria-label^="Тема:"]').click()`);
  await waitFor(()=>evaluate('document.documentElement.dataset.theme==='+JSON.stringify(theme)),'shell '+theme);
  for(const width of [320,390,440,760,761,1440]){
   await viewport(width,844,width<=760);
   await waitFor(geometry,'shell '+theme+' '+width);
   if(theme==='dark'&&(width===390||width===1440))await screenshot(width===390?'ds2-iphone-health-dark':'ds2-mac-health-dark');
  }
  await viewport(390,844,true);await evaluate('document.documentElement.style.fontSize="200%"');
  try{await waitFor(geometry,'shell enlarged text '+theme);}finally{await evaluate('document.documentElement.style.removeProperty("font-size")');}
 }
 await evaluate(`document.querySelector('button[aria-label^="Тема:"]').click()`);
 await waitFor(()=>evaluate('!document.documentElement.dataset.theme'),'restore system');
 await viewport(1440,900,false);
 console.log('DS2 shell: five sections, last GTD list, deep links/back/reload, eight quick forms, empty health, both themes and 320–1440/200% passed.');
}
async function remoteSmoke(){
  const capture='input[aria-label="Быстрый ввод во Входящие"]';
  const edit='input[aria-label="Название задачи"]';
  async function fill(selector,value){
    await evaluate('(() => { const el=document.querySelector('+JSON.stringify(selector)+'); Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+'); el.dispatchEvent(new Event("input",{bubbles:true})); })()');
  }
  async function click(label){
    await evaluate('Array.from(document.querySelectorAll("button")).find(b=>b.offsetWidth>0&&b.textContent.trim()==='+JSON.stringify(label)+').click()');
  }
  await navigate('#/inbox');
  await waitFor(()=>evaluate('!!document.querySelector(\'a[href="/auth/github"]\')'),'login required');
  assert.equal(await evaluate('document.querySelectorAll("nav a").length'),0);
  await evaluate('document.querySelector(\'a[href="/auth/github"]\').click()');
  await waitFor(()=>evaluate('document.querySelector("main h1")?.textContent.includes("Входящие")'),'authenticated workspace');
  const buildVersion=await verifyBuildVersion();
  await fill(capture,'Серверная задача');
  await click('Во Входящие');
  await waitFor(()=>evaluate('document.body.textContent.includes("Не удалось подтвердить операцию") && !document.querySelector("fieldset").disabled'),'failed save retained');
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(capture)+').value'),'Серверная задача');
  await click('Во Входящие');
  await waitFor(()=>evaluate('document.querySelector("main ul")?.textContent.includes("Серверная задача") && !document.querySelector('+JSON.stringify(capture)+').value'),'confirmed task');
  await click('Изменить');
  await fill(edit,'Мой черновик');
  await click('Сохранить');
  await waitFor(()=>evaluate('document.body.textContent.includes("Данные изменились на другом устройстве") && !document.querySelector("fieldset").disabled'),'conflict visible');
  assert.equal(await evaluate('document.querySelector('+JSON.stringify(edit)+').value'),'Мой черновик');
  await click('Отмена');
  await waitFor(()=>evaluate('document.querySelector("main ul")?.textContent.includes("Изменено на другом устройстве")'),'remote version visible');
  await click('Изменить');
  await fill(edit,'Подтверждённое изменение');
  await click('Сохранить');
  await waitFor(()=>evaluate('document.querySelector("main ul")?.textContent.includes("Подтверждённое изменение") && !document.querySelector('+JSON.stringify(edit)+')'),'edit confirmed');
  await command('Page.reload');
  await waitFor(()=>evaluate('document.querySelector("main ul")?.textContent.includes("Подтверждённое изменение")'),'server persistence across reload');
  assert.equal(await evaluate('localStorage.getItem("personalhub.react.preview.tasks.v1")'),null);
  await viewport(390,844,true);
  await verifyBuildVersion(buildVersion,true);
  await screenshot('mobile-server-gtd');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),true);

  await go('/health');
  await waitFor(()=>evaluate('document.querySelector("main h1")?.textContent.includes("Здоровье")&&document.querySelector("main").textContent.includes("Дневник сна")&&document.querySelector("main").textContent.includes("Дневник питания")&&document.querySelector("main").textContent.includes("Дневник спорта")'),'remote health summary');
  await go('/nutrition');
  await waitFor(()=>evaluate('!!document.querySelector(\'input[aria-label="Блюдо"]\')'),'remote nutrition ready');
  await fill('input[aria-label="Блюдо"]','Серверный обед');
  await fill('input[aria-label="Калории, ккал"]','300');
  await click('Добавить приём пищи');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("Серверный обед") && !document.querySelector(\'input[aria-label="Блюдо"]\').value'),'remote meal saved');
  await command('Page.reload');
  await waitFor(()=>evaluate('document.querySelector("main")?.textContent.includes("Серверный обед")'),'remote meal persisted');
  await go('/sleep');
  await waitFor(()=>evaluate('!!document.querySelector(\'label:has(input[type="datetime-local"]):nth-last-child(2) input\')'),'remote sleep ready');
  await fill('label:has(input[type="datetime-local"]):nth-last-child(2) input','2026-01-10T23:00');
  await fill('label:has(input[type="datetime-local"]):last-child input','2026-01-11T07:00');
  await click('Добавить сон');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("2026-01-11") && document.querySelector("main").textContent.includes("8 ч 00 мин")'),'remote sleep saved');
  const sleepField=async(label,value)=>evaluate('(()=>{const l=Array.from(document.querySelectorAll("main label")).find(l=>l.textContent.startsWith('+JSON.stringify(label)+'));const el=l.querySelector("select,input");Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el),"value").set.call(el,'+JSON.stringify(value)+');el.dispatchEvent(new Event(el.tagName==="SELECT"?"change":"input",{bubbles:true}));})()');
  await sleepField('День','2026-01-11');
  await sleepField('Самочувствие за день','5');
  await click('Сохранить оценку');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("Самочувствие: 5/5")'),'remote daily rating saved');
  await sleepField('Суточная цель, мин','480');
  await click('Сохранить цель');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("От цели: 0 ч 00 мин")'),'remote goal saved');
  await sleepField('Что известно','duration');
  await sleepField('Тип сна','nap');
  await sleepField('Длительность, минуты','60');
  await click('Добавить сон');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("2026-01-11 · 9 ч 00 мин")'),'remote duration-only nap saved');
  await command('Page.reload');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("2026-01-11 · 9 ч 00 мин")'),'remote sleep persisted');

  await go('/sport');
  await waitFor(()=>evaluate('!!document.querySelector(\'input[aria-label="Название тренировки"]\')'),'remote sport ready');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(s=>s.textContent==="Новая тренировка").click()');
  await fill('input[aria-label="Название тренировки"]','Серверная тренировка');
  await fill('input[aria-label="Группы мышц"]','Спина');
  await fill('input[aria-label="Продолжительность, мин"]','60');
  await click('Добавить упражнение');
  await fill('input[aria-label="Упражнение 1"]','Жим');
  await fill('input[aria-label="Вес, кг 1"]','60');
  await fill('input[aria-label="Повторения 1"]','10');
  await click('Добавить тренировку');
  await waitFor(()=>evaluate('!!document.querySelector("[data-workout-journal] button[aria-expanded=false]")'),'workout saved collapsed');
  await evaluate('document.querySelector("[data-workout-journal] button[aria-expanded=false]").click()');
  await waitFor(()=>evaluate('document.querySelector("[data-workout-journal]").textContent.includes("Учтённый объём: 600 кг")'),'workout volume visible');
  assert.equal(await evaluate('document.querySelectorAll("main svg").length'),0);
  await go('/today');
  await waitFor(()=>evaluate('!!document.querySelector(\'textarea[aria-label="Самочувствие"]\')'),'remote metrics ready');
  await fill('textarea[aria-label="Самочувствие"]','Тестовое самочувствие');
  await click('Сохранить самочувствие');
  await waitFor(()=>evaluate('!Array.from(document.querySelectorAll("fieldset")).some(f=>f.disabled)'),'metrics write completed');
  await command('Page.reload');
  await waitFor(()=>evaluate('document.querySelector(\'textarea[aria-label="Самочувствие"]\')?.value==="Тестовое самочувствие"'),'remote metric persisted');
  assert.equal(await evaluate('Object.keys(localStorage).filter(k=>k.startsWith("personalhub.react.preview.")).length'),0);
  await go('/finance');
  await waitFor(()=>evaluate('!!document.querySelector(\'input[aria-label="Сумма, ₽"]\')'),'remote finance ready');
  await fill('input[aria-label="Сумма, ₽"]','123,45');
  await fill('input[aria-label="Категория операции"]','Тест');
  await fill('input[aria-label="Название операции"]','Серверный расход');
  assert.equal(await evaluate('document.querySelector(\'input[aria-label="Дата операции"]\').validity.valid'),true,'finance date uses Moscow bounds');
  await click('Добавить операцию');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("Серверный расход")'),'remote expense saved');
  await command('Page.reload');
  await waitFor(()=>evaluate('document.querySelector("main")?.textContent.includes("Серверный расход")'),'remote expense persisted');
  await click('Изменить операцию');
  await fill('div[class*="record"] form input[aria-label="Сумма, ₽"]','124,50');
  await click('Сохранить операцию');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("124,50") && !Array.from(document.querySelectorAll("button")).some(b=>b.textContent.trim()==="Сохранить операцию")'),'remote expense edited');
  await click('В корзину');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("Корзина (1)")'),'remote expense trashed');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(s=>s.textContent.includes("Корзина")).click()');
  await click('Восстановить операцию');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("Серверный расход") && !document.querySelector("main").textContent.includes("Корзина (1)")'),'remote expense restored');
  await click('Таблица');
  await waitFor(()=>evaluate('!!document.querySelector("main table")'),'finance trend table');
  await click('График');
  await waitFor(()=>evaluate('!document.querySelector("main table")'),'finance trend graph');
  await evaluate('document.querySelector("#finance-advanced summary").click()');
  await evaluate('(()=>{const el=document.querySelector("#finance-advanced select");el.value="correction";el.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await fill('#finance-advanced input[required]:not([type="date"])','Сверка');
  await fill('#finance-advanced input[inputmode="decimal"]','-5,00');
  await evaluate('document.querySelector("#finance-advanced button[type=submit]").click()');
  await waitFor(()=>evaluate('Array.from(document.querySelectorAll("main div[class*=record]")).some(e=>e.textContent.includes("Сверка"))'),'finance correction saved');
  await evaluate('Array.from(document.querySelectorAll("main div[class*=record]")).find(e=>e.textContent.includes("Сверка")).querySelector("button").click()');
  await waitFor(()=>evaluate('document.querySelector("#finance-advanced input[inputmode=decimal]")?.value==="-5"'),'finance correction edit');
  await fill('#finance-advanced input[inputmode="decimal"]','-6,00');
  await evaluate('document.querySelector("#finance-advanced button[type=submit]").click()');
  await waitFor(()=>evaluate('Array.from(document.querySelectorAll("main div[class*=record]")).some(e=>e.textContent.includes("Сверка")&&e.textContent.includes("6"))'),'finance correction edited');
  await calendarSmoke(true);
  await go("/more");
  await click('Выйти');
  await waitFor(()=>evaluate('!!document.querySelector(\'a[href="/auth/github"]\')'),'logout');
  assert.equal(await evaluate('document.querySelectorAll("nav a").length'),0);
  console.log('Server GTD browser smoke: synthetic HTTP fixture, login gate, failure, conflict, confirmed write, reload, no local preview data, logout passed.');
}

try {
  await mkdir(output, { recursive: true });
  await waitFor(async () => (await fetch(url)).ok, 'Vite preview');
  const port = await waitFor(async () => (await readFile(join(profile, 'DevToolsActivePort'), 'utf8')).split('\n')[0], 'Chrome');
  const pages = await (await fetch('http://127.0.0.1:' + port + '/json/list')).json();
  socket = new WebSocket(pages.find(page => page.type === 'page').webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    socket.addEventListener('open', resolve, { once: true });
    socket.addEventListener('error', reject, { once: true });
  });
  let nutritionDialog=false;
  socket.addEventListener('message', event => {
    const message = JSON.parse(event.data);
    if(message.method==='Page.javascriptDialogOpening'&&nutritionDialog){nutritionDialog=false;void command('Page.handleJavaScriptDialog',{accept:true});return;}
    const task = pending.get(message.id);
    if (!task) return;
    clearTimeout(task.timeout);
    pending.delete(message.id);
    if (message.error) task.reject(new Error(JSON.stringify(message.error)));
    else task.resolve(message.result);
  });
  await command('Page.enable');
  if(serverMode){await remoteSmoke();}else{
  await viewport(1440, 900, false);
  await navigate('#/');
  const buildVersion=await verifyBuildVersion();
  assert.equal(await evaluate('document.querySelectorAll("aside nav a").length'), 5);
  await waitFor(()=>evaluate('location.hash==="#/calendar"&&document.querySelector("main h1")?.textContent.includes("Календарь")'),"default calendar");
  await shellSmoke();
  await go('/inbox');
  await waitFor(() => evaluate('document.querySelector("main h1").textContent.includes("Входящие")'), 'inbox navigation');
  async function fill(selector, value) {
    await evaluate('(() => { const el = document.querySelector(' + JSON.stringify(selector) + '); const setter = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), "value").set; setter.call(el, ' + JSON.stringify(value) + '); el.dispatchEvent(new Event("input", { bubbles: true })); })()');
  }
  await fill('input[aria-label="Быстрый ввод во Входящие"]', 'Тестовая задача');
  await waitFor(() => evaluate('!document.querySelector("main form button[type=submit]").disabled'), 'capture enabled');
  await evaluate('document.querySelector("main form button[type=submit]").click()');
  await waitFor(() => evaluate('document.querySelector("main ul").textContent.includes("Тестовая задача")'), 'task added');
  await evaluate('Array.from(document.querySelectorAll("main li button")).find(b => b.textContent === "Изменить").click()');
  await fill('input[aria-label="Название задачи"]', 'Изменённая задача');
  await fill('textarea[aria-label="Заметки"]', 'Тестовая заметка');
  await evaluate('document.querySelector("main li form button[type=submit]").click()');
  await waitFor(() => evaluate('document.querySelector("main ul").textContent.includes("Изменённая задача") && document.querySelector("main ul").textContent.includes("Тестовая заметка")'), 'edited task');
  await command('Page.reload');
  await waitFor(() => evaluate('document.querySelector("main ul")?.textContent.includes("Изменённая задача")'), 'task persists');
  await screenshot('desktop-inbox');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(e => e.textContent.startsWith("Теги быстрого ввода")).click()');
  await fill('details[open] input[aria-label="Название тега"]', 'Болгарский язык');
  await evaluate('Array.from(document.querySelectorAll("details[open] button")).find(b => b.textContent === "Создать тег").click()');
  await waitFor(() => evaluate('document.querySelector("details[open] input[type=checkbox]")?.checked'), 'new tag selected');
  await fill('input[aria-label="Быстрый ввод во Входящие"]', 'Тестовое упражнение');
  await evaluate('document.querySelector("main form button[type=submit]").click()');
  await waitFor(() => evaluate('document.querySelector("main ul")?.textContent.includes("Болгарский язык")'), 'tag shown');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(e => e.textContent.startsWith("Теги быстрого ввода")).click()');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(e => e.textContent.startsWith("Фильтр и управление")).click()');
  await evaluate('document.querySelector("details[open] input[type=checkbox]").click()');
  await waitFor(() => evaluate('document.querySelectorAll("main li").length === 1 && document.querySelector("main ul").textContent.includes("Тестовое упражнение")'), 'tag filter');
  await evaluate('document.querySelector(\'details[open] button[aria-label="Переименовать Болгарский язык"]\').click()');
  await fill('details[open] input[aria-label="Название тега"]', 'Язык');
  await evaluate('Array.from(document.querySelectorAll("details[open] button")).find(b => b.textContent === "Сохранить тег").click()');
  await waitFor(() => evaluate('document.querySelector("main ul").textContent.includes("Язык")'), 'tag rename');
  await screenshot('desktop-tags');
  await evaluate('document.querySelector(\'details[open] button[aria-label="Удалить Язык"]\').click()');
  await evaluate('Array.from(document.querySelectorAll("details[open] button")).find(b => b.textContent === "Удалить тег").click()');
  await waitFor(() => evaluate('document.querySelectorAll("main li").length === 2'), 'tag removed without losing tasks');
  await fill('input[aria-label="Поиск во Входящих"]', 'упражнение');
  await waitFor(() => evaluate('document.querySelectorAll("main li").length === 1'), 'search');
  await evaluate('document.querySelector(\'button[aria-label="Отметить сделанным"]\').click()');
  await evaluate('Array.from(document.querySelectorAll("main button")).find(b => b.textContent === "Сбросить фильтры").click()');
  await waitFor(() => evaluate('document.querySelectorAll("main li").length === 1 && document.querySelector("main ul").textContent.includes("Изменённая задача")'), 'reset filters');
  await evaluate('document.querySelector(\'button[aria-label="Отметить сделанным"]\').click()');
  await waitFor(() => evaluate('!document.querySelector("main ul")'), 'inbox cleared');
  await go('/done');
  await waitFor(() => evaluate('document.querySelector("main ul")?.textContent.includes("Изменённая задача")'), 'done task');
  await evaluate('Array.from(document.querySelectorAll("main li")).find(li => li.textContent.includes("Изменённая задача")).querySelector(\'button[aria-label="Восстановить задачу"]\').click()');
  await go('/inbox');
  await waitFor(() => evaluate('document.querySelector("main ul")?.textContent.includes("Изменённая задача")'), 'restored task');
  await go('/sleep');
  await waitFor(() => evaluate('document.querySelector("main h1").textContent.includes("Сон")'), 'sleep navigation');
  assert.equal(await evaluate('document.querySelector("nav a[aria-current=page]").getAttribute("href")'), '#/sleep');

  // Cycle system -> light -> dark and check the persisted preference.
  await evaluate('document.querySelector(\'button[aria-label^="Тема:"]\').click()');
  await waitFor(() => evaluate('document.documentElement.dataset.theme === "light"'), 'light theme');
  await screenshot('desktop-light');
  await evaluate('document.querySelector(\'button[aria-label^="Тема:"]\').click()');
  await waitFor(() => evaluate('document.documentElement.dataset.theme === "dark"'), 'dark theme');
  assert.equal(await evaluate('localStorage.getItem("hub.theme")'), 'dark');
  await screenshot('desktop-dark');
  await command('Page.reload');
  await waitFor(() => evaluate('document.documentElement.dataset.theme === "dark" && !!document.querySelector("main h1")'), 'theme after reload');

  await viewport(390, 844, true);
  await delay(300);
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  assert.ok(await evaluate(`document.querySelector('nav[aria-label="Основная навигация"]').getBoundingClientRect().bottom >= window.innerHeight - 1`));
  await go('/nutrition');
  await waitFor(() => evaluate('document.querySelector("main h1").textContent.includes("Питание")'), 'mobile navigation');
  assert.equal(await evaluate('document.querySelector("aside").getBoundingClientRect().height'),0);
  await verifyBuildVersion(buildVersion,true);
  await viewport(320,844,true);
  await verifyBuildVersion(buildVersion,true);
  await viewport(390,844,true);
  await screenshot('mobile-dark');
  await go('/calendar');
  await waitFor(()=>evaluate('document.querySelector("main h1")?.textContent.includes("Календарь")'),'calendar opened');
  await evaluate('Array.from(document.querySelectorAll("main button")).find(b=>b.textContent==="Месяц").click()');
  await waitFor(()=>evaluate('document.querySelectorAll("main button[aria-current=date]").length===1'),'month view');
  for(const width of [320,390,440,768,1024,1280]){
    await viewport(width,844,width<761);
    await delay(50);
    assert.ok(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),'Calendar must fit '+width);
  }
  await viewport(390,844,true);
  await evaluate('Array.from(document.querySelectorAll("main button")).find(b=>b.textContent==="Неделя").click()');
  await waitFor(()=>evaluate('Array.from(document.querySelectorAll("main button")).some(b=>b.textContent==="Неделя"&&b.getAttribute("aria-pressed")==="true")'),'week view');

  await evaluate('Array.from(document.querySelectorAll("main button")).find(b=>b.textContent==="День").click()');
  await calendarSmoke();
  // #108: preview is entirely local. Use a separate date, no real records.
  await navigate('#/calendar?date=2027-03-05&view=day');
  const pressInterval=async(label,root='main')=>evaluate('Array.from(document.querySelectorAll('+JSON.stringify(root+' button')+')).find(b=>b.offsetWidth>0&&b.textContent.trim()==='+JSON.stringify(label)+').click()');
  await waitFor(()=>evaluate('Array.from(document.querySelectorAll("main button")).some(b=>b.textContent==="Выделить время")'),'task interval entry');
  await pressInterval('Выделить время');
  await waitFor(()=>evaluate('!!document.querySelector("dialog[open]")'),'interval picker');
  await evaluate('(()=>{const e=document.querySelector("dialog select");const v=Array.from(e.options).find(o=>o.textContent==="Изменённая задача").value;Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(e,v);e.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await fill('dialog input[type=datetime-local]','2027-03-05T10:00');
  await evaluate('(()=>{const e=document.querySelectorAll("dialog input[type=datetime-local]")[1];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"2027-03-05T11:00");e.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await pressInterval('Предложить интервал','dialog');
  await waitFor(()=>evaluate('document.querySelector("dialog")?.textContent.includes("Будет:")'),'interval proposal');
  assert.equal(await evaluate('JSON.parse(localStorage.getItem("personalhub.react.preview.calendar.v1")).data.some(s=>s.taskLink)'),false);
  await pressInterval('Подтвердить','dialog');
  await waitFor(()=>evaluate('!document.querySelector("dialog")&&document.querySelector("main").textContent.includes("Задача · Изменённая задача")'),'interval reserved');
  await pressInterval('2 недели');
  await waitFor(()=>evaluate('document.querySelectorAll("main button[data-outside]").length===14'),'fortnight dates');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),true);
  await screenshot('mobile-calendar-fortnight');
  await evaluate('Array.from(document.querySelectorAll("main button")).find(b=>b.querySelector("strong")?.textContent.includes("Задача · Изменённая задача")).click()');
  await pressInterval('Освободить интервал','dialog');
  await pressInterval('Подтвердить','dialog');
  await waitFor(()=>evaluate('!document.querySelector("dialog")&&!JSON.parse(localStorage.getItem("personalhub.react.preview.calendar.v1")).data.some(s=>s.taskLink)'),'interval removed without removing task');
  await go('/inbox');
  await waitFor(() => evaluate('document.querySelector("main ul")?.textContent.includes("Изменённая задача")'), 'mobile inbox');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  await screenshot('mobile-inbox');
  await evaluate('Array.from(document.querySelectorAll("main li button")).find(b => b.textContent === "Разобрать").click()');
  async function clickText(label) {
    await evaluate('Array.from(document.querySelectorAll("main button")).find(b => b.textContent.trim() === ' + JSON.stringify(label) + ').click()');
  }
  await clickText('Да, нужно действовать');
  await clickText('Один шаг');
  await clickText('Нет, дольше');
  await clickText('Я сам');
  await clickText('Нет, как можно скорее');
  await clickText('В Следующие действия');
  await waitFor(() => evaluate('!document.querySelector("main ul")'), 'processed inbox item');
  await clickText('Закрыть разбор');
  await go('/next');
  await waitFor(() => evaluate('document.querySelector("main ul")?.textContent.includes("Изменённая задача")'), 'next action moved');
  await evaluate('Array.from(document.querySelectorAll("main li button")).find(b=>b.textContent.trim()==="Изменить"&&b.closest("li").textContent.includes("Изменённая задача")).click()');
  await waitFor(()=>evaluate('!!document.querySelector("main li select[aria-label=Важность]")'),'GTD editor');
  await evaluate('(() => {const e=document.querySelector("select[aria-label=Важность]");Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(e,"high");e.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(e=>e.textContent.includes("Чек-лист")).click()');
  await evaluate('(() => { const el=Array.from(document.querySelectorAll("main label")).find(l=>l.textContent==="Новый пункт").querySelector("input");Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(el,"Синтетический шаг");el.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await clickText('Добавить пункт');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'),true);
  await screenshot('mobile-gtd-081-editor');
  await clickText('Сохранить');
  await waitFor(()=>evaluate('!document.querySelector("select[aria-label=Важность]")'),'GTD metadata saved');
  assert.equal(await evaluate('document.querySelector("main ul").textContent.includes("Высокая важность")&&document.querySelector("main ul").textContent.includes("Чек-лист 0/1")'),true);
  await evaluate('document.querySelector(\'button[aria-label="Фокус на сегодня"]\').click()');
  await go('/today');
  await waitFor(() => evaluate('document.querySelector("main ul")?.textContent.includes("Изменённая задача")'), 'today focus');
  await screenshot('mobile-today');
  await go('/inbox');
  await openAdd();
  await evaluate('Array.from(document.querySelectorAll("dialog button")).find(b=>b.textContent.includes("Задача")).click()');
  await fill('dialog input[aria-label="Быстрый ввод во Входящие"]', 'Тестовый проект');
  await evaluate('document.querySelector("dialog form button[type=submit]").click()');
  await waitFor(()=>evaluate('!document.querySelector("dialog")'),'capture sheet closed');
  await waitFor(() => evaluate('document.querySelector("main ul")?.textContent.includes("Тестовый проект")'), 'project inbox');
  await clickText('Разобрать');
  await clickText('Да, нужно действовать');
  await clickText('Несколько шагов: это проект');
  await fill('input[aria-label="Формулировка при разборе"]', 'Тестовый проект');
  await evaluate('(() => { const el = Array.from(document.querySelectorAll("main label")).find(l => l.textContent.startsWith("Первое действие")).querySelector("input"); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(el, "Первый шаг"); el.dispatchEvent(new Event("input", { bubbles: true })); })()');
  await clickText('Создать проект и действие');
  await waitFor(() => evaluate('!document.querySelector("main ul")'), 'converted project');
  await clickText('Закрыть разбор');
  await go('/projects');
  await waitFor(() => evaluate('document.querySelector("main ul")?.textContent.includes("Первый шаг")'), 'project step');
  await screenshot('mobile-projects');
  await go('/review');
  await waitFor(() => evaluate('document.querySelector("main h1")?.textContent.includes("Еженедельный обзор")'), 'review page');
  await evaluate('document.querySelector("main section input[type=checkbox]").click()');
  await command('Page.reload');
  await waitFor(() => evaluate('document.querySelector("main section input[type=checkbox]")?.checked'), 'review persists');
  await screenshot('mobile-review');
  await go('/sleep');
  await waitFor(() => evaluate('document.querySelector("main h1")?.textContent.includes("Сон")'), 'sleep page');
  await fill('label:has(input[type="datetime-local"]):nth-last-child(2) input', '2026-01-10T23:00');
  await fill('label:has(input[type="datetime-local"]):last-child input', '2026-01-11T07:00');
  await clickText('Добавить сон');
  await waitFor(() => evaluate('document.querySelector("main").textContent.includes("2026-01-10T23:00 → 2026-01-11T07:00")'), 'sleep saved');
  await command('Page.reload');
  await waitFor(() => evaluate('document.querySelector("main")?.textContent.includes("2026-01-10T23:00 → 2026-01-11T07:00")'), 'sleep persists');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  await screenshot('mobile-sleep');
  await go('/today');
  await waitFor(() => evaluate('!!document.querySelector("textarea[aria-label=Самочувствие]")'), 'daily check-in');
  await fill('textarea[aria-label="Самочувствие"]', 'Тестовое самочувствие');
  await clickText('Сохранить самочувствие');
  await command('Page.reload');
  await waitFor(() => evaluate('document.querySelector("textarea[aria-label=Самочувствие]")?.value === "Тестовое самочувствие"'), 'daily metric persists');
  await go('/nutrition');
  await waitFor(() => evaluate('document.querySelector("main h1")?.textContent.includes("Питание")'), 'nutrition page');
  await fill('input[aria-label="Блюдо"]', 'Тестовый обед');
  await fill('input[aria-label="Калории, ккал"]', '300');
  await fill('input[aria-label="Белки, г"]', '20,5');
  await clickText('Добавить приём пищи');
  await waitFor(() => evaluate('document.querySelector("main").textContent.includes("Тестовый обед") && document.querySelector("main").textContent.includes("300 ккал")'), 'meal saved');
  await command('Page.reload');
  await waitFor(() => evaluate('document.querySelector("main")?.textContent.includes("Тестовый обед")'), 'meal persists');
  await clickText('Изменить приём пищи');
  await fill('input[aria-label="Калории, ккал"]', '350');
  await clickText('Сохранить приём пищи');
  await waitFor(() => evaluate('document.querySelector("main").textContent.includes("350 ккал")'), 'meal updated');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  await screenshot('mobile-nutrition');
  nutritionDialog=true;
  await clickText('В корзину');
  assert.equal(nutritionDialog,false);
  await waitFor(() => evaluate('document.querySelector("main").textContent.includes("За этот день записей нет")'), 'meal deleted');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(s=>s.textContent.includes("Корзина")).click()');
  await clickText('Восстановить приём пищи');
  await waitFor(() => evaluate('document.querySelector("main").textContent.includes("350 ккал")'), 'meal restored');
  await go('/sport');
  await waitFor(() => evaluate('document.querySelector("main h1")?.textContent.includes("Спорт")'), 'sport page');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(s=>s.textContent==="Новая тренировка").click()');
  await fill('input[aria-label="Название тренировки"]', 'Тестовая тренировка');
  await fill('input[aria-label="Группы мышц"]','Спина');
  await fill('input[aria-label="Продолжительность, мин"]', '60');
  await clickText('Добавить упражнение');
  await fill('input[aria-label="Упражнение 1"]', 'Жим');
  await fill('input[aria-label="Вес, кг 1"]', '60');
  await fill('input[aria-label="Повторения 1"]', '10');
  await clickText('Ещё подход');
  await fill('input[aria-label="Вес, кг 2"]', '65');
  await fill('input[aria-label="Повторения 2"]', '8');
  await clickText('Добавить тренировку');
  await waitFor(()=>evaluate('!!document.querySelector("[data-workout-journal] button[aria-expanded=false]")'),'workout saved collapsed');
  await evaluate('document.querySelector("[data-workout-journal] button[aria-expanded=false]").click()');
  await waitFor(()=>evaluate('document.querySelector("[data-workout-journal]").textContent.includes("Учтённый объём: 1120 кг")'),'workout volume visible');
  await command('Page.reload');
  await waitFor(() => evaluate('document.querySelector("main")?.textContent.includes("Тестовая тренировка")'), 'workout persists');
  assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth'), true);
  assert.equal(await evaluate('document.querySelectorAll("main svg").length'), 0);
  await evaluate('document.querySelector(\'button[aria-label="Предыдущий месяц"]\').click()');
  await waitFor(() => evaluate('document.querySelector("main").textContent.includes("За выбранный месяц тренировок нет")'), 'sport previous month');
  await clickText('Текущий месяц');
  await waitFor(() => evaluate('document.querySelector("main").textContent.includes("Тестовая тренировка")'), 'sport current month');
  await screenshot('mobile-sport');
  await sportJournalSmoke();
  await monthNavigatorSmoke();
  // Stage C: capture independent note, search, atomically link, factual dashboard and unreserved plan.
  await go('/notes');
  await openAdd();
  await evaluate('Array.from(document.querySelectorAll("dialog button")).find(b=>b.textContent.includes("Заметка")).click()');
  await fill('dialog input[aria-label="Название заметки"]','Синтетическая идея C');
  await fill('dialog textarea[aria-label="Текст заметки"]','Исходный текст без обязательства');
  await fill('dialog input[aria-label="Теги заметки"]','Синтетика');
  await evaluate('Array.from(document.querySelectorAll("dialog button")).find(b=>b.textContent==="Сохранить заметку").click()');
  await waitFor(()=>evaluate('!document.querySelector("dialog")&&document.querySelector("main [data-stage-c-notes]")?.textContent.includes("Синтетическая идея C")'),'note captured');
  await fill('input[aria-label="Поиск заметок"]','ИСХОДНЫЙ');
  await clickText('Найти заметки');
  await waitFor(()=>evaluate('document.querySelector("main [data-stage-c-notes]")?.textContent.includes("Синтетическая идея C")'),'case-insensitive note search');
  await screenshot('mobile-gtd-082-notes');
  await evaluate('Array.from(document.querySelectorAll("main li button")).find(b=>b.textContent.includes("Синтетическая идея C")).click()');
  await evaluate('Array.from(document.querySelectorAll("main summary")).find(s=>s.textContent==="Связи с GTD").click()');
  await clickText('Создать связанную задачу');
  await waitFor(()=>evaluate('document.querySelector("main [data-stage-c-notes]")?.textContent.includes("Задача: Синтетическая идея C")'),'linked task preserved note');
  await go('/inbox');
  await waitFor(()=>evaluate('document.querySelector("main ul")?.textContent.includes("Синтетическая идея C")'),'linked task exists');
  await evaluate('Array.from(document.querySelectorAll("main li button")).find(b=>b.textContent==="Изменить"&&b.closest("li").textContent.includes("Синтетическая идея C")).click()');
  await evaluate('Array.from(document.querySelectorAll("main li summary")).find(s=>s.textContent.includes("Статус, контекст")).click()');
  for(const [label,value] of [['Статус','next'],['Время','30']]){
   await evaluate('(()=>{const l=Array.from(document.querySelectorAll("main li label")).find(l=>l.firstChild?.textContent==='+JSON.stringify(label)+');const e=l.querySelector("select");Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(e,'+JSON.stringify(value)+');e.dispatchEvent(new Event("change",{bubbles:true}));})()');
  }
  await evaluate('document.querySelector("main li form button[type=submit]").click()');
  await waitFor(()=>evaluate('!document.querySelector("main li form")'),'known duration saved');
  await go('/gtd-summary');
  await waitFor(()=>evaluate('document.querySelector("main").textContent.includes("Динамика завершений")'),'factual dashboard');
  await screenshot('mobile-gtd-082-dashboard');
  const before=await evaluate('localStorage.getItem("personalhub.react.preview.calendar.v1")');
  await evaluate('(()=>{const e=Array.from(document.querySelectorAll("main select")).find(s=>s.getAttribute("aria-label")==="Вид сводки");Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype,"value").set.call(e,"evening");e.dispatchEvent(new Event("change",{bubbles:true}));})()');
  await waitFor(()=>evaluate('document.querySelectorAll("main input[type=time]").length===2'),'evening availability controls');
  await fill('main input[type=time]','10:00');
  await evaluate('(()=>{const e=document.querySelectorAll("main input[type=time]")[1];Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,"12:00");e.dispatchEvent(new Event("input",{bubbles:true}));})()');
  await clickText('Предложить план');
  await waitFor(()=>evaluate('Array.from(document.querySelectorAll("main article")).some(a=>a.textContent.includes("Синтетическая идея C")&&a.textContent.includes("Возможное время"))'),'plan candidate');
  assert.equal(await evaluate('localStorage.getItem("personalhub.react.preview.calendar.v1")'),before);
  await screenshot('mobile-gtd-082-plan');
  await evaluate('Array.from(document.querySelectorAll("main article")).find(a=>a.textContent.includes("Синтетическая идея C")).querySelector("button").click()');
  await waitFor(()=>evaluate('Array.from(document.querySelectorAll("dialog input[type=datetime-local]")).every(e=>!!e.value)&&document.querySelectorAll("dialog input[type=datetime-local]").length===2'),'proposal prefilled');
  await evaluate('Array.from(document.querySelectorAll("dialog button")).find(b=>b.textContent==="Предложить интервал").click()');
  await waitFor(()=>evaluate('document.querySelector("dialog")?.textContent.includes("Будет:")'),'interval preview');
  assert.equal(await evaluate('localStorage.getItem("personalhub.react.preview.calendar.v1")'),before);
  await evaluate('Array.from(document.querySelectorAll("dialog button")).find(b=>b.textContent==="Закрыть").click()');
  await waitFor(()=>evaluate('!document.querySelector("dialog")'),'cancel proposal');
  assert.equal(await evaluate('localStorage.getItem("personalhub.react.preview.calendar.v1")'),before);
  for(const width of [320,390,440,768,1280]){
   await viewport(width,844,width<=760);
   assert.equal(await evaluate('document.documentElement.scrollWidth <= window.innerWidth+1'),true);
  }
  await screenshot('mac-gtd-082-plan');
  await viewport(390,844,true);

  await evaluate('document.querySelector(\'button[aria-label^="Тема:"]\').click()');
  await waitFor(() => evaluate('localStorage.getItem("hub.theme") === null && !document.documentElement.dataset.theme'), 'system theme reset');
  console.log('Browser smoke: desktop/mobile navigation, capture/edit/complete/restore, persistence, theme switch and reload passed.');
  }
} finally {
  socket?.close();
  browser.kill();
  server.kill();
  await delay(300);
  await rm(profile, { recursive: true, force: true });
}
