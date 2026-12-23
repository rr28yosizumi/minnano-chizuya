import assert from 'node:assert/strict';
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { openBrowser } from './browser.mjs';

const origin = 'https://mapshop.test';
const capture = process.argv.includes('--capture');
const compare = process.argv.includes('--compare');
const imageDir = 'docs/visual-baselines';
const figures = [];
const data = JSON.parse(await fs.readFile('dist/data/catalog.json','utf8'));
const recommendations = JSON.parse(await fs.readFile('dist/data/recommendations.json','utf8'));
for (const [id] of data.entries) {
  assert.ok(recommendations[id]?.trim() && recommendations[id].length <= 28, id + ' clerk line');
}
const browser = await openBrowser();
const {call,evaluate} = browser;
async function checkRecommendation() {
  await until(async () => {
    const [id, line] = await evaluate(`[
      document.querySelector('.daily-book[data-active] [data-entry]').dataset.entry,
      document.querySelector('.hero-clerk .line').textContent
    ]`);
    return line === recommendations[id];
  }, 'clerk introduces selected book');
}
const total=data.entries.length;
const quake=data.entries.filter(e=>e[2]==='防災・地震');
const ais=data.entries.filter(row=>row.join(' ').normalize('NFKC').toLowerCase().includes('ais')).length;
const screenId = () => evaluate('document.querySelector("main h1")?.innerText');
async function until(check, label) {
  for (let i=0; i<100; i++) {
    if (await check()) return;
    await sleep(80);
  }
  throw new Error('Timed out waiting for '+label);
}
async function visit(query) {
  const nav=await call('Page.navigate',{url:origin+'/'+query});
  assert.equal(nav.errorText,undefined);
  await until(async()=>await screenId(),'page heading');
  assert.doesNotMatch(await screenId(),/地図帳を開けません/);
}
async function click(selector) {
  await evaluate('document.querySelector('+JSON.stringify(selector)+').click()');
}
async function input(selector,value,event='input') {
  await evaluate(`(()=>{const i=document.querySelector(${JSON.stringify(selector)});i.value=${JSON.stringify(value)};i.dispatchEvent(new Event(${JSON.stringify(event)},{bubbles:true}))})()`);
}
async function count(number, catalogSize = total) {
  await until(async()=>await evaluate("document.querySelector('#count')?.innerText")===number+' / '+catalogSize+' 件',number+' records');
}
async function layout(width,height,mobile) {
  await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});
}
async function assertReachable(selector) {
  const target=await evaluate(`(async()=>{
    const el=document.querySelector(${JSON.stringify(selector)});
    if (!el) return 'missing element';
    el.scrollIntoView({block:'center',inline:'center',behavior:'instant'});
    await new Promise(requestAnimationFrame);
    const r=el.getBoundingClientRect();
    if (!r.width||!r.height) return 'empty bounding box';
    const at=document.elementFromPoint(r.left+r.width/2,r.top+r.height/2);
    return el.contains(at)?'reachable':(at?.tagName+' '+at?.className);
  })()`);
  assert.equal(target,'reachable',selector+' must receive pointer input');
}
async function snapshot(name) {
  await evaluate('document.fonts.ready.then(()=>true)');
  await evaluate(`Promise.all(Array.from(document.images).filter(i=>{
    const r=i.getBoundingClientRect();return r.width&&r.height&&r.top<innerHeight&&r.bottom>0&&r.left<innerWidth&&r.right>0
  }).map(i=>i.decode().catch(()=>{}))).then(()=>true)`);
  await sleep(720);
  assert.ok(await evaluate('document.documentElement.scrollWidth <= innerWidth+1'),name+' horizontal overflow');
  if (!capture && !compare) return;
  await evaluate(`(()=>{const style=document.createElement('style');style.id='qa-still';
    style.textContent='*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}';
    document.head.append(style);
    for (const animation of document.getAnimations()) {
      animation.pause();
      animation.currentTime = 0;
    }
  })()`);
  const {data}=await call('Page.captureScreenshot',{format:'webp',quality:80});
  await evaluate("document.querySelector('#qa-still').remove(); for(const a of document.getAnimations()) if(a.playState==='paused') a.play()");
  const bytes=Buffer.from(data,'base64');
  const target=path.join(imageDir,name+'.webp');
  if (capture) {await fs.mkdir(imageDir,{recursive:true});await fs.writeFile(target,bytes);}
  if (compare) {
    const baseline=(await fs.readFile(target)).toString('base64');
    const difference=await evaluate(`(async()=>{
      async function pixels(encoded) {
        const b=Uint8Array.from(atob(encoded),v=>v.charCodeAt(0));
        const img=await createImageBitmap(new Blob([b],{type:'image/webp'}));
        const canvas=new OffscreenCanvas(img.width,img.height),ctx=canvas.getContext('2d');
        ctx.drawImage(img,0,0);return ctx.getImageData(0,0,img.width,img.height);
      }
      const [a,b]=await Promise.all([pixels(${JSON.stringify(baseline)}),pixels(${JSON.stringify(data)})]);
      if(a.width!==b.width||a.height!==b.height)return 1;
      let changed=0;
      for(let i=0;i<a.data.length;i+=4){
        if([0,1,2].some(c=>Math.abs(a.data[i+c]-b.data[i+c])>20))changed++;
      }
      return changed/(a.width*a.height);
    })()`);
    assert.ok(difference<=0.005,name+' visual regression: '+(100*difference).toFixed(3)+'% pixels');
  }
  console.log('Screen verified:',name);
}
async function measure(device) {
  // Trusted input gives EventTiming an interactionId; the first click navigates
  // within the document, allowing collection of the initial home LCP afterwards.
  const point=await evaluate(`(()=>{const a=document.querySelector('.hero-actions a');a.scrollIntoView({block:'center'});const r=a.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
  for(const type of ['mousePressed','mouseReleased'])await call('Input.dispatchMouseEvent',{type,...point,button:'left',clickCount:1});
  await count(total);
  await sleep(400);
  const metric=await evaluate('window.qaPerf');
  figures.push({device,...metric});
}
try {
  await call('Emulation.setCPUThrottlingRate',{rate:4});
  await call('Emulation.setTimezoneOverride',{timezoneId:'Asia/Tokyo'});
  if(capture||compare) await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    const OriginalDate=Date;
    globalThis.Date=class extends OriginalDate {
      constructor(...args){super(...(args.length?args:['2026-12-08T12:00:00+09:00']))}
    };`});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    window.qaPerf={lcp:null,cls:0,slowestInteraction:null,shifts:[]};
    new PerformanceObserver(list=>{for(const e of list.getEntries())qaPerf.lcp=Math.round(e.startTime)})
      .observe({type:'largest-contentful-paint',buffered:true});
    let start=0,last=0,windowScore=0;
    new PerformanceObserver(list=>{for(const e of list.getEntries()){if(e.hadRecentInput)continue;
      if(e.startTime-last>1000||e.startTime-start>5000){start=e.startTime;windowScore=0}
      last=e.startTime;windowScore+=e.value;qaPerf.cls=Math.max(qaPerf.cls,windowScore);
      if(e.value>.05)qaPerf.shifts.push([Math.round(e.startTime),e.value,e.sources.map(s=>s.node?.nodeName+'#'+s.node?.id+'.'+s.node?.className)])}})
      .observe({type:'layout-shift',buffered:true});
    new PerformanceObserver(list=>{for(const e of list.getEntries())if(e.interactionId&&e.duration>(qaPerf.slowestInteraction||0)){
      qaPerf.slowestInteraction=e.duration;
      qaPerf.event={name:e.name,inputDelay:Math.round(e.processingStart-e.startTime),handlerTime:Math.round(e.processingEnd-e.processingStart),
        presentationDelay:Math.max(0,Math.round(e.startTime+e.duration-e.processingEnd))};
    }})
      .observe({type:'event',durationThreshold:16,buffered:true});`});
  await layout(1365,900,false);
  await visit('');
  assert.equal(await evaluate("document.querySelectorAll('.categories').length"),0);
  assert.equal(await evaluate("document.querySelectorAll('.arrivals .edition-book .book-label').length"),3);
  await snapshot('desktop-home');
  const navLabels = () => evaluate("Array.from(document.querySelectorAll('.mast nav a'),a=>a.innerText)");
  const homeNav = await navLabels();
  assert.ok(await evaluate("document.querySelector('footer').offsetHeight <= 46"));
  assert.ok(await evaluate("document.querySelectorAll('.daily-book').length >= 12"));
  await checkRecommendation();
  assert.ok(await evaluate("document.querySelector('.atlas-title').textContent.startsWith('リュカのおすすめ')"));
  await click('.atlas-next');
  await until(async()=>await evaluate("document.querySelector('.daily-book[data-active]')===document.querySelectorAll('.daily-book')[1] && document.querySelector('.atlas-rail').scrollLeft>0"),'next daily book');
  await checkRecommendation();
  // Rapid clicks must advance every time, before the debounced clerk line changes.
  await evaluate("for(let i=0;i<3;i++)document.querySelector('.atlas-next').click()");
  assert.ok(await evaluate("document.querySelector('.daily-book[data-active]')===document.querySelectorAll('.daily-book')[4]"));
  await checkRecommendation();
  await evaluate("document.querySelector('.atlas-prev').click();document.querySelector('.atlas-prev').click()");
  assert.ok(await evaluate("document.querySelector('.daily-book[data-active]')===document.querySelectorAll('.daily-book')[2]"));
  await checkRecommendation();
  const firstBatch = await evaluate("document.querySelectorAll('.daily-book').length");
  await evaluate("document.querySelector('.atlas-rail').scrollLeft = document.querySelector('.atlas-rail').scrollWidth");
  await until(async()=>await evaluate("document.querySelectorAll('.daily-book').length")>firstBatch,'additional recommendations');
  const ids = await evaluate("Array.from(document.querySelectorAll('.daily-book [data-entry]'), e=>e.dataset.entry)");
  assert.equal(new Set(ids).size, ids.length);
  await until(async()=>await evaluate("Array.from(document.querySelectorAll('.daily-book')).indexOf(document.querySelector('.daily-book[data-active]')) >=  "+firstBatch+"-3"),'visible recommendation');
  await checkRecommendation();
  // Click a different, partially visible recommendation before the 180ms debounce.
  const beforeReader = await evaluate(`(()=>{
    const cards = [...document.querySelectorAll('.daily-book')];
    const index = Math.min(cards.length-1, cards.indexOf(document.querySelector('.daily-book[data-active]'))+1);
    const card = cards[index];
    document.querySelector('.atlas-rail').scrollLeft = index * card.clientWidth;
    card.querySelector('.cover').click();
    return card.querySelector('[data-entry]').dataset.entry;
  })()`);
  assert.equal(await evaluate("JSON.parse(sessionStorage.getItem('map-atlas-feed-v2')).selectedId"),beforeReader);
  await until(async()=>await evaluate("document.querySelector('#reader').open"),'homepage reader');
  assert.ok(await evaluate(`(()=>{
    const reader=document.querySelector('#reader').getBoundingClientRect();
    return reader.top>=document.querySelector('.mast').getBoundingClientRect().bottom-1 &&
      reader.bottom<=document.querySelector('footer').getBoundingClientRect().top+1;
  })()`),'reader fits between persistent menus');
  await evaluate('history.back()');
  await until(async()=>await evaluate("!document.querySelector('#reader').open"),'return to homepage');
  assert.equal(await evaluate("document.querySelector('.daily-book[data-active] [data-entry]').dataset.entry"),beforeReader);
  await assertReachable(".home-tools #search");
  await measure('1365x900');
  assert.deepEqual(await navLabels(),homeNav);
  await layout(1672,941,false);
  assert.ok(await evaluate(`(()=>{
    const clerk=document.querySelector('.shop-host')?.getBoundingClientRect();
    const book=document.querySelector('.shop-book')?.getBoundingClientRect();
    return clerk?.width>0 && book?.width>0 && clerk.x<book.x;
  })()`),'desktop guide must be on the left of the map catalog');
  await snapshot('desktop-maps');
  assert.equal(await evaluate("document.querySelectorAll('#cards article').length"),12);
  assert.ok(await evaluate("Array.from(document.querySelectorAll('#cards .volume')).every(v=>Math.abs(v.offsetHeight/v.offsetWidth-1.41)<.01)"));
  await click('#more');
  assert.equal(await evaluate("document.querySelectorAll('#cards article').length"),24);
  const shelfY=await evaluate("scrollY");
  assert.ok(await evaluate("document.querySelector('.mast').getBoundingClientRect().top===0 && Math.abs(document.querySelector('footer').getBoundingClientRect().bottom-innerHeight)<1"),'menus remain visible on scroll');
  await click('#cards article:nth-child(13) .cover');
  await until(()=>evaluate("document.querySelector('#reader').open && !document.querySelector('#reader .right').inert"),'second batch book');
  assert.equal(await evaluate("document.querySelectorAll('#reader .sheet').length"),3);
  assert.ok(await evaluate("document.querySelectorAll('#reader .strip').length>3"));
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await until(()=>evaluate("!document.querySelector('#reader').open"),'Escape returns to shelf');
  assert.equal(await evaluate("scrollY"),shelfY);
  assert.equal(await evaluate("document.querySelectorAll('#cards article').length"),24);
  await click('[data-category="防災・地震"]');
  await count(quake.length);
  await input('#region','日本','change'); await count(quake.filter(e=>e[3]==='日本').length);
  await input('#search','Japan EQ Locator');await count(1);
  assert.equal(await evaluate("document.querySelector('[data-view=cards]').ariaPressed"),'true');
  await click('[data-view="list"]');
  assert.ok(await evaluate("location.search.includes('view=list')"));
  await click('#cards [data-favorite]');
  assert.equal(await evaluate("JSON.parse(localStorage.getItem('map-atlas-favorites-v1')).length"),1);
  await click('#onlyFav'); await count(1);
  const savedURL=await evaluate('location.search');
  await visit(savedURL);await count(1);
  assert.equal(await evaluate("document.querySelector('#region').value"),'日本');
  await click('#cards h3 a');
  await until(()=>evaluate("document.querySelector('#reader').open && !document.querySelector('#reader .right').inert"),'open book');
  assert.equal(await evaluate("document.querySelector('#reader h2').innerText"),'Japan EQ Locator');
  assert.ok(await evaluate("location.search.includes('page=detail')"));
  const record=data.entries.find(e=>e[1]==='Japan EQ Locator');
  const content=await evaluate("document.querySelector('#reader').innerText");
  for(const field of record.slice(1,7)) assert.ok(content.includes(field),field);
  assert.ok(content.includes(record[9]));
  const links=await evaluate("Array.from(document.querySelectorAll('#reader a[target=_blank]'),a=>[a.href,a.rel])");
  assert.deepEqual(links.map(l=>l[0]),record.slice(7,9));assert.ok(links.every(l=>l[1].includes('noopener')&&l[1].includes('noreferrer')));
  await click('#reader .return');
  await until(()=>evaluate("!document.querySelector('#reader').open"),'return to shelf');
  await count(1);assert.equal(await evaluate('location.search'),savedURL);
  await click('#reset');await count(total);assert.equal(await evaluate('document.activeElement.id'),'search');
  await visit('?q=%EF%BC%A1%EF%BC%A9%EF%BC%B3');await count(ais);
  await visit('?q='+encodeURIComponent('古地図')+'&view=list');await snapshot('desktop-search');
  assert.match(await screenId(),/古地図.*検索結果/);
  await visit('?page=detail&id=gsi');await snapshot('desktop-detail');
  assert.equal(await evaluate("document.querySelector('.page-heading h1').textContent"),'地理院地図');
  assert.ok(await evaluate("document.querySelectorAll('.bookcase .cover').length>0"));
  const hasTileButton=await evaluate("Boolean(document.querySelector('.detail-plate button'))");
  if (hasTileButton) {
    await click('.detail-plate button');
    await until(async()=>await evaluate("document.querySelector('.detail-plate button')?.disabled===false"),'retry after unavailable external tile');
  }
  const saved=await evaluate("localStorage.getItem('map-atlas-favorites-v1')");
  const exampleShelf=['osm','gsi',...data.entries.filter(r=>r[2]==='歴史・古地図').slice(0,3).map(r=>r[0])];
  await evaluate("localStorage.setItem('map-atlas-favorites-v1',"+JSON.stringify(JSON.stringify(exampleShelf))+")");
  await visit('?page=favorites');await count(5);await snapshot('desktop-favorites');
  const collectionCategory=await evaluate("document.querySelector('.shelf-index .index-category')?.getAttribute('href')");
  assert.ok(collectionCategory?.includes('category='));
  await click('.shelf-index .index-category');
  await count(2);
  await evaluate("localStorage.setItem('map-atlas-favorites-v1',"+JSON.stringify(saved)+")");
  await visit('?page=favorites');await count(1);
  await click('#cards .read-book');
  await until(()=>evaluate("document.querySelector('#reader').open && !document.querySelector('#reader .right').inert"),'favorite opens');
  await click('#reader [data-favorite]');
  await evaluate("history.back()");
  await until(()=>evaluate("!document.querySelector('#reader').open"),'favorite removed after close');
  await count(0);
  await visit('?page=consult&purpose=0');await snapshot('desktop-consult');
  assert.ok(await evaluate("document.querySelectorAll('.edition-book .book-label .reason').length>0"));
  await click('.bookcase .cover');
  await until(()=>evaluate("document.querySelector('#reader').open && !document.querySelector('#reader .right').inert"),'consult book');
  await click('#reader .return');
  await until(()=>evaluate("!document.querySelector('#reader').open"),'return to consultation');
  for (const legacy of ['?page=guide', '#guide']) {
    await visit(legacy);
    assert.match(await screenId(), /地図一覧/);
    assert.equal(await evaluate("location.search"), '?page=maps');
    assert.ok(await evaluate("Boolean(document.querySelector('#search'))"));
    assert.equal(await evaluate(`document.querySelectorAll('a[href*="page=guide"]').length`), 0);
  }
  await visit('?page=about');await snapshot('desktop-about');
  assert.equal(await evaluate("document.querySelector('.page-heading h1').textContent"),'サイト紹介');
  const issues = 'https://github.com/rr28yosizumi/minnano-chizuya/issues';
  for (const url of [issues, issues + '/new/choose']) {
    assert.ok(await evaluate(`document.querySelector('.about-panel a[href="${url}"][target="_blank"]')?.offsetWidth > 0`), url);
  }
  assert.ok(await evaluate("getComputedStyle(document.querySelector('.about-panel')).borderImageSource.includes('book-paper.webp')"));
  await input('#character-mode','hidden','change');await visit('');
  assert.equal(await evaluate("getComputedStyle(document.querySelector('.hero-clerk')).display"),'none');
  await input('#character-mode','full','change');
  await layout(390,844,true);await visit('');await snapshot('mobile-home');
  const mobileIndex = await evaluate("Array.from(document.querySelectorAll('.daily-book')).indexOf(document.querySelector('.daily-book[data-active]'))");
  await evaluate("document.querySelector('.atlas-rail').scrollBy({left:innerWidth,behavior:'instant'})");
  await until(()=>evaluate(`document.querySelectorAll('.daily-book')[${mobileIndex+1}].hasAttribute('data-active')`),'mobile horizontal scroll');
  await checkRecommendation();
  assert.ok(await evaluate("document.querySelector('.atlas-rail').scrollTop === 0 && scrollY === 0"));
  await measure('390x844');
  await snapshot('mobile-maps');
  for(const selector of ['#search','#cards h3 a','#cards [data-favorite]'])await assertReachable(selector);
  await layout(320,640,true);await visit('?page=maps');await count(total);
  assert.ok(await evaluate('document.documentElement.scrollWidth<=innerWidth+1'),'320px horizontal overflow');
  for(const selector of ['#search','#cards h3 a','#cards [data-favorite]'])await assertReachable(selector);
  await layout(390,844,true);
  await call('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
  await visit('?page=maps&q=Every%20Door');
  await click('[data-entry="osm-every-door"] .detail-link');
  await until(()=>evaluate("document.querySelector('#reader').open && !document.querySelector('#reader .right').inert"),'app details');
  assert.equal(await evaluate("document.querySelectorAll('#reader .entry-links a').length"),3);
  assert.equal(await evaluate("document.querySelectorAll('#reader .strip').length"),0);
  await click('#reader .shade');
  await until(()=>evaluate("!document.querySelector('#reader').open"),'reduced motion close');
  await visit('?page=detail&id=gsi');await snapshot('mobile-detail');
  assert.equal(await evaluate("document.querySelector('.scroll-case').inert"),false);
  await layout(768,1024,true);await visit('');await snapshot('tablet-home');
  await click('.purposes .round:last-child');
  await until(()=>evaluate("document.querySelector('.purposes .home-shelf').scrollLeft>100"),'browse purposes');
  await assertReachable('.arrivals .cover');
  const newestTitle = await evaluate("document.querySelector('.arrivals .cover strong').textContent");
  await click('.arrivals .cover');
  await until(()=>evaluate("document.querySelector('#reader').open && !document.querySelector('#reader .right').inert"),'new arrival opens');
  assert.equal(await evaluate("document.querySelector('#reader h2').textContent"),newestTitle);
  await click('#reader .return');
  await until(()=>evaluate("!document.querySelector('#reader').open"),'return to new arrivals');
  await click('.purposes .cover');
  await until(()=>evaluate("document.body.dataset.page === 'consult'"),'purpose opens consultation');
  await visit('?page=detail&id=missing-map');
  assert.match(await screenId(),/見つかりません/);
  await visit('');
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Tab',code:'Tab',windowsVirtualKeyCode:9});
  assert.equal(await evaluate("document.activeElement.getAttribute('href')"),'#main');
  await evaluate("document.querySelector('#search').focus()");
  await call('Input.insertText',{text:'ＡＩＳ'});
  await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Enter',code:'Enter',windowsVirtualKeyCode:13,text:'\r'});
  await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Enter',code:'Enter',windowsVirtualKeyCode:13});
  await count(ais);
  // Simulate a visitor outside Japan crossing midnight with the home page open.
  await call('Emulation.setTimezoneOverride',{timezoneId:'America/New_York'});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    sessionStorage.removeItem('map-atlas-feed-v2');
    const Clock = Date;
    const started = performance.now();
    globalThis.Date = class extends Clock {
      constructor(...args) {
        super(...(args.length ? args : [Clock.parse('2026-12-13T14:59:57Z') + performance.now()-started]));
      }
    };`});
  await visit('');
  const lineup = () => evaluate("Array.from(document.querySelectorAll('.daily-book [data-entry]'),e=>e.dataset.entry)");
  const previous = await lineup();
  assert.ok(previous.length>=12);
  await until(async () => (await lineup())[0] !== previous[0], 'JST midnight refresh');
  assert.ok((await lineup()).length>=12);
  await checkRecommendation();
  // Repeat visitors can have an older catalog while the new shelf config is already live.
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    const load = window.fetch.bind(window);
    window.fetch = async (path, options) => {
      if (path === 'data/daily.json' && location.search === '?missing') return new Response('',{status:404});
      const response = await load(path,options);
      if (path !== 'data/catalog.json' || location.search !== '?stale') return response;
      const old = await response.json();
      old.entries = old.entries.slice(0,474);
      const ids = new Set(old.entries.map(row=>row[0]));
      old.platforms = Object.fromEntries(Object.entries(old.platforms).filter(([id])=>ids.has(id)));
      return Response.json(old);
    };`});
  for (const [query, expected] of [['?stale',474],['?missing',total]]) {
    await visit(query);
    const ids = await lineup();
    assert.ok(ids.length>=12);
    assert.equal(new Set(ids).size,ids.length);
    await click('.hero-actions a');
    await count(expected,expected);
  }
  // Trigger the registered idle callback without adding 45 seconds to every CI run.
  await call('Emulation.setEmulatedMedia',{features:[]});
  await call('Page.addScriptToEvaluateOnNewDocument',{source:`
    const schedule = window.setTimeout.bind(window);
    window.setTimeout = (fn, ms, ...args) => {
      if (ms === 45000) window.enterSleep = fn;
      return schedule(fn, ms, ...args);
    };`});
  for (const [width,height,mobile] of [[1365,900,false],[390,844,true]]) {
    await layout(width,height,mobile);
    await visit('?page=about');
    await until(()=>evaluate("!!window.enterSleep && !!document.querySelector('.lyuka-sleep')"),'sleep overlay decoded');
    const face = () => evaluate("document.querySelector('.lyuka-stage').dataset.face");
    const opacity = () => evaluate("getComputedStyle(document.querySelector('.lyuka-sleep')).opacity");
    assert.equal(await face(),'normal');
    assert.equal(await opacity(),'0');
    await evaluate('window.enterSleep()');
    assert.equal(await face(),'sleepy');
    assert.equal(await opacity(),'1');
    assert.ok(await evaluate(`['half','closed','gaze','mouth'].every(part =>
      getComputedStyle(document.querySelector('.lyuka-'+part)).opacity === '0')`));
    assert.equal(await evaluate(`(() => {
      document.dispatchEvent(new Event('pointerdown'));
      return document.querySelector('.lyuka-stage').dataset.face;
    })()`),'waking');
    assert.equal(await opacity(),'0');
    await until(async()=>await face()==='normal','wake completed');
  }
  assert.deepEqual(browser.errors,[]);
  console.log(JSON.stringify({browser:(await call('Browser.getVersion')).product,figures,status:'PASS'},null,2));
} finally {await browser.close();}
