import { test as base, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createApp } from '../src/app.js';
import { AnnouncementDraftStore } from '../src/storage/announcement-drafts.js';
import { hashPassword } from '../src/auth/password.js';
import { freezeDisplayClock, advanceDisplay, refreshDisplay as refresh, readContentPages, visibleDisplayText } from './content-page-helpers.js';
const username='synthetic-tv'; const password='Synthetic TV integration password only!'; const passwordHash=await hashPassword(password);
const text={ title:'Fictional display item',body:'Fictional course-demo introduction.',startsAt:null,endsAt:null };
const test=base.extend({
  demo:async ({},use)=>{
    const directory=mkdtempSync(join(tmpdir(),'pcc-tv-pages-')); const filename=join(directory,'test.sqlite'); const server=createServer();
    await new Promise((resolve)=>server.listen(0,'127.0.0.1',resolve)); const origin=`http://127.0.0.1:${server.address().port}`; let now=Date.now();
    const app=createApp({demoAuth:{username,passwordHash,sessionSecret:randomBytes(32).toString('hex'),origin},draftDatabasePath:filename,now:()=>now});
    const store=new AnnouncementDraftStore({filename,now:()=>now}); server.on('request',app);
    try{await use({store,origin,now:()=>now,advance:(ms)=>{now+=ms;}});}finally{store.close();app.locals.closeResources();await new Promise((resolve)=>{server.close(resolve);server.closeAllConnections();});rmSync(directory,{recursive:true,force:true});}
  },
  baseURL:async({demo},use)=>{await use(demo.origin);},
  page:async({page},use)=>{const errors=[];page.on('pageerror',(e)=>errors.push(e.message));await freezeDisplayClock(page);await use(page);expect(errors).toEqual([]);},
});
function data(kind,maximum,now){
  const content={...text,title:maximum?'M'.repeat(120):text.title,body:maximum?'M'.repeat(240):text.body};
  if(kind==='announcement')return{...content,body:maximum?'W'.repeat(2000):text.body};
  if(kind==='countdown')return{...content,contentType:kind,targetAt:now+600000,body:maximum?'W'.repeat(2000):text.body};
  const value=(n,prefix)=>maximum?prefix+'W'.repeat(n-prefix.length):prefix;
  const contentData=kind==='hours'?{rows:Array.from({length:maximum?7:3},(_,i)=>({label:value(40,`Day${i}`),hours:value(80,`Hours${i}`)}))}
    :kind==='rules'?{rules:Array.from({length:maximum?6:3},(_,i)=>value(120,`Rule${i}`))}
      :kind==='rankings'?{rows:Array.from({length:maximum?10:3},(_,i)=>({team:value(40,`Team${i}`),points:i===0?0:999999}))}
        :kind==='signup'?{steps:Array.from({length:3},(_,i)=>value(120,`Step${i}`))}
          :kind==='news-placeholder'?{headlines:Array.from({length:3},(_,i)=>value(120,`Headline${i}`))}:{};
  return{...content,contentType:kind,contentData};
}
function seed(demo,input={...text,body:'W'.repeat(2000)}){const d=demo.store.create(input);demo.store.publish(d.id,1,0,4);return d;}
async function advance(page,demo,ms){await advanceDisplay(page,ms,demo.advance);}
async function geometry(page){
  expect(await page.locator('body').evaluate((n)=>n.classList.contains('tv-mode'))).toBe(true);
  const result=await page.evaluate(()=>{
    const article=document.querySelector('#announcement');
    const bad=['header','#announcement','#announcement-title','#announcement-body','#display-information','#countdown','#countdown-target'].filter((selector)=>{
      const n=document.querySelector(selector);if(!n||n.hidden||n.getClientRects().length===0)return false;const r=n.getBoundingClientRect();
      return r.left<window.innerWidth*.05-1||r.right>window.innerWidth*.95+1||r.top<window.innerHeight*.05-1||r.bottom>window.innerHeight*.95+1;
    });
    return{bad,fits:article.scrollHeight<=article.clientHeight+1&&article.scrollWidth<=article.clientWidth+1,
      noScroll:document.documentElement.scrollHeight<=window.innerHeight+1&&document.documentElement.scrollWidth<=window.innerWidth+1,
      font:Number.parseFloat(window.getComputedStyle(document.querySelector('#announcement-body')).fontSize),
      hiddenOverflow:[article,document.body].some((n)=>window.getComputedStyle(n).overflowY==='hidden')};
  });
  expect(result.bad).toEqual([]);expect(result.fits).toBe(true);expect(result.noScroll).toBe(true);expect(result.font).toBeGreaterThanOrEqual(20);expect(result.hiddenOverflow).toBe(false);
  await expect(page.locator('button,nav,input,a,[tabindex]')).toHaveCount(0);
  expect(await visibleDisplayText(page)).not.toMatch(/Item \d+ of|Page \d+ of|rotation|Feed check|Published announcements|Refresh published/i);
}
const kinds=['announcement','countdown','hours','rules','rankings','signup','news-placeholder','photo-placeholder'];
for(const[width,height]of[[1920,1080],[1366,768],[1280,720],[1366,600]])for(const kind of kinds)for(const maximum of[false,true]){
  test(`${kind} ${maximum?'MAXIMUM':'sample'} automatically preserves all pages and5%safe bounds at${width}x${height}`,async({page,demo})=>{
    const input=data(kind,maximum,demo.now());seed(demo,input);const requests=[];page.on('request',(r)=>requests.push(r.url()));
    await page.setViewportSize({width,height});await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/display');await expect(page.locator('#announcement-title')).toHaveText(input.title);
    const contents=await readContentPages(page,async()=>{
      await geometry(page);await expect(page.locator('#announcement-title')).toHaveText(input.title);expect(await page.locator('#announcement .copy img,#display-information img,#announcement script,#announcement a').count()).toBe(0);
      await expect(page.locator('#announcement img')).toHaveCount(['announcement','hours','rules','countdown','rankings','signup','news-placeholder'].includes(kind)?1:0);
      if(['announcement','hours','rules','countdown','rankings','signup','news-placeholder'].includes(kind))await expect(page.locator('#announcement-brand header > img.brand-logo')).toHaveAttribute('src','/display-assets/panthers-logo.png');
      if(kind==='news-placeholder')await expect(page.locator('#display-information')).toContainText('RSS NOT CONNECTED');
      if(kind==='photo-placeholder')await expect(page.locator('#display-information')).toContainText('Uploads NOT CONNECTED');
      if(['hours','rules','rankings','signup'].includes(kind))await expect(page.locator('#display-information')).toContainText('Course demo');
      return{body:await page.locator('#announcement-body').textContent(),entries:await page.locator('#display-information tbody tr').evaluateAll((nodes)=>nodes.map((n)=>({header:n.querySelector('th').textContent,cells:[...n.querySelectorAll('td')].map((v)=>v.textContent)}))),
        list:await page.locator(kind==='news-placeholder'?'#display-information .news-headline':'#display-information li').allTextContents(),start:await page.locator('#display-information ol').evaluateAll((nodes)=>nodes.map((n)=>n.start))};
    });
    if(['announcement','countdown'].includes(kind))expect(contents.map((c)=>c.body).join('')).toBe(input.body);
    else{expect(contents.some((c)=>c.body===input.body)).toBe(true);expect(contents.every((c)=>c.body===''||c.body===input.body)).toBe(true);}
    const entries=contents.flatMap((c)=>c.entries);
    if(kind==='hours')expect(entries).toEqual(input.contentData.rows.map((r)=>({header:r.label,cells:[r.hours]})));
    if(kind==='rankings')expect(entries).toEqual(input.contentData.rows.map((r,i)=>({header:String(i+1).padStart(2,'0'),cells:[r.team,new Intl.NumberFormat('en-US').format(r.points)]})));
    if(['rules','signup','news-placeholder'].includes(kind)){const field=kind==='rules'?'rules':kind==='signup'?'steps':'headlines';expect(contents.flatMap((c)=>c.list)).toEqual(input.contentData[field]);let start=1;for(const c of contents){if(c.list.length&&kind!=='news-placeholder')expect(c.start).toEqual([start]);start+=c.list.length;}}
    const logo=await page.locator('.brand-logo').evaluate((n)=>({loaded:n.complete&&n.naturalWidth>0,natural:n.naturalWidth/n.naturalHeight,display:n.clientWidth/n.clientHeight}));expect(logo.loaded).toBe(true);expect(Math.abs(logo.natural-logo.display)).toBeLessThan(.03);
    expect(requests.every((url)=>url.startsWith(demo.origin+'/'))).toBe(true);expect(requests.some((url)=>/\/(staff|auth|uploads|register|rss)(\/|\?|$)/.test(url))).toBe(false);
    if(maximum&&['announcement','countdown','hours','rankings','rules'].includes(kind))expect(contents.length).toBeGreaterThan(1);
  });
}
for (const kind of kinds) {
  test(`${kind} unsupported portrait viewport shows branding only, never partial content or controls`,async({page,demo})=>{
    seed(demo,data(kind,true,demo.now()));await page.setViewportSize({width:360,height:800});await page.goto('/display');await expect(page.locator('#holding')).toBeVisible();
    await expect(page.locator('#announcement-body')).toHaveText('');await expect(page.locator('#display-information')).toHaveText('');await expect(page.locator('#countdown')).toHaveText('');
    await expect(page.locator('button,nav,a,input')).toHaveCount(0);expect(await visibleDisplayText(page)).not.toMatch(/layout|rotation|viewport|scroll|unavailable|Page \d+|Item \d+/i);
    await page.setViewportSize({width:1280,height:720});await expect(page.locator('#announcement')).toBeVisible();await geometry(page);
  });
}
test('all pages receive30seconds despite polls, then the next snapshot starts automatically',async({page,demo})=>{
  seed(demo);seed(demo,{...text,title:'Second item'});await page.goto('/display');await expect(page.locator('#announcement-title')).toHaveText(text.title);
  const count=Number(/Page 1 of (\d+)/.exec(await page.locator('#display-status').textContent())[1]);expect(count).toBeGreaterThan(1);
  await advance(page,demo,15000);await expect(page.locator('#display-status')).toContainText('Page 1 of');await advance(page,demo,14999);await expect(page.locator('#display-status')).toContainText('Page 1 of');
  await advance(page,demo,1);await expect(page.locator('#display-status')).toContainText('Page 2 of');for(let i=2;i<count;i++){await advance(page,demo,30000);await expect(page.locator('#display-status')).toContainText(`Page ${i+1} of`);}
  await advance(page,demo,30000);await expect(page.locator('#announcement-title')).toHaveText('Second item');
});
test('clicks and keys have no transport action or hidden controls',async({page,demo})=>{
  seed(demo);await page.goto('/display');await expect(page.locator('#announcement-title')).toHaveText(text.title);await page.locator('#announcement-title').click();await page.keyboard.press('Space');await page.keyboard.press('ArrowRight');await page.keyboard.press('Tab');
  await expect(page.locator('button,nav,a,input,[tabindex]')).toHaveCount(0);await expect(page.locator('#display-status')).toContainText('Page 1 of');await advance(page,demo,30000);await expect(page.locator('#display-status')).toContainText('Page 2 of');
});
test('priority and unrelated publication retain selected page and running dwell',async({page,demo})=>{
  const first=seed(demo);seed(demo,{...text,title:'Other'});await page.goto('/display');await expect(page.locator('#announcement-title')).toHaveText(text.title);await advance(page,demo,30000);await expect(page.locator('#display-status')).toContainText('Page 2 of');
  await advance(page,demo,10000);demo.store.manage(first.id,'priority',{version:1,publicationVersion:1,managementVersion:1},20);seed(demo,{...text,title:'Unrelated'});await refresh(page);await expect(page.locator('#display-status')).toContainText('Item 3 of 3. Page 2 of');
  await advance(page,demo,19999);await expect(page.locator('#display-status')).toContainText('Page 2 of');const total=Number(/Page 2 of (\d+)/.exec(await page.locator('#display-status').textContent())[1]);await advance(page,demo,1);
  if(total>=3)await expect(page.locator('#display-status')).toContainText('Page 3 of');else await expect(page.locator('#announcement-title')).not.toHaveText(text.title);
});
test('malformed later feed clears every page; fresh recovery restarts page1 and automatically advances',async({page,demo})=>{
  seed(demo);seed(demo,{...text,title:'Other'});await page.goto('/display');await expect(page.locator('#announcement-title')).toHaveText(text.title);await advance(page,demo,30000);
  await page.route('**/api/display-feed',(route)=>{const result=demo.store.displayEnvelope();result.items[1].body={};return route.fulfill({contentType:'application/json',body:JSON.stringify(result)});});
  await refresh(page);await expect(page.locator('#holding')).toBeVisible();await expect(page.locator('#announcement-body')).toHaveText('');await page.unroute('**/api/display-feed');await advance(page,demo,10000);
  await expect(page.locator('#display-status')).toContainText('Page 1 of');await advance(page,demo,30000);await expect(page.locator('#display-status')).toContainText('Page 2 of');
});
test('unsupported small/short/large-font layouts hold safely without clipping or instructions and recover on resize',async({page,demo})=>{
  const d=seed(demo);await page.goto('/display');await expect(page.locator('#announcement-title')).toHaveText(text.title);await advance(page,demo,30000);
  for(const[width,height]of[[360,800],[1280,500]]){await page.setViewportSize({width,height});await expect(page.locator('#holding')).toBeVisible();await expect(page.locator('#announcement-body')).toHaveText('');expect(await visibleDisplayText(page)).not.toMatch(/viewport|scroll|layout|rotation|unavailable/i);expect(demo.store.get(d.id).body).toBe('W'.repeat(2000));}
  await page.setViewportSize({width:1280,height:720});await expect(page.locator('#announcement')).toBeVisible();await geometry(page);
  await page.evaluate(()=>{document.documentElement.style.fontSize='100px';window.dispatchEvent(new window.Event('resize'));});await expect(page.locator('#holding')).toBeVisible();await expect(page.locator('#announcement-body')).toHaveText('');
  await page.evaluate(()=>{document.documentElement.style.fontSize='';window.dispatchEvent(new window.Event('resize'));});await expect(page.locator('#announcement')).toBeVisible();await advance(page,demo,30000);await expect(page.locator('#display-status')).toContainText('Page 2 of');
});
test('countdown continues during automatic pages and persisted pageshow refreshes a wiped cache',async({page,demo})=>{
  seed(demo,{...text,body:'W'.repeat(2000),contentType:'countdown',targetAt:demo.now()+4000});await page.goto('/display');await expect(page.getByRole('timer')).toBeVisible();await advance(page,demo,30000);await expect(page.getByRole('timer')).toHaveText('Countdown complete');await expect(page.locator('#display-status')).toContainText('Page 2 of');
  await page.evaluate(()=>window.dispatchEvent(new window.Event('pagehide')));await expect(page.locator('#countdown')).toHaveText('');await expect(page.locator('#announcement-body')).toHaveText('');
  await page.evaluate(()=>window.dispatchEvent(new window.PageTransitionEvent('pageshow',{persisted:true})));await expect(page.locator('#display-status')).toContainText('Page 1 of');await expect(page.getByRole('timer')).toHaveText('Countdown complete');await advance(page,demo,30000);await expect(page.locator('#display-status')).toContainText('Page 2 of');
});
test('offline/reduced-motion recovery cannot revive an old page or leave playback paused',async({page,demo,context})=>{
  seed(demo);await page.emulateMedia({reducedMotion:'reduce'});await page.goto('/display');await expect(page.locator('#announcement')).toBeVisible();await advance(page,demo,30000);await expect(page.locator('#display-status')).toContainText('Page 2 of');
  await context.setOffline(true);await expect(page.locator('#holding')).toBeVisible();await expect(page.locator('#announcement-body')).toHaveText('');await context.setOffline(false);
  await expect(page.locator('#display-status')).toContainText('Page 1 of');await advance(page,demo,30000);await expect(page.locator('#display-status')).toContainText('Page 2 of');
});
test('resize clamps selected page and keeps playback automatic',async({page,demo})=>{
  seed(demo);await page.goto('/display');await expect(page.locator('#announcement')).toBeVisible();await advance(page,demo,30000);await page.setViewportSize({width:1920,height:1080});
  await expect(page.locator('#display-status')).toContainText('Page 2 of');await geometry(page);await refresh(page);await expect(page.locator('#display-status')).toContainText('Page 2 of');await expect(page.locator('#display-status')).toContainText('Automatic rotation enabled');
});
test('hidden return refreshes and resumes a full dwell automatically',async({page,demo})=>{
  seed(demo);await page.goto('/display');await expect(page.locator('#announcement')).toBeVisible();await advance(page,demo,30000);const before=await page.locator('#display-status').textContent();
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:true});document.dispatchEvent(new window.Event('visibilitychange'));});await advance(page,demo,60000);await expect(page.locator('#display-status')).toHaveText(before);
  await page.evaluate(()=>{Object.defineProperty(document,'hidden',{configurable:true,value:false});document.dispatchEvent(new window.Event('visibilitychange'));});await expect(page.locator('#display-stage')).toHaveAttribute('aria-busy','false');
  await advance(page,demo,29999);await expect(page.locator('#display-status')).toHaveText(before);await advance(page,demo,1);await expect(page.locator('#display-status')).not.toHaveText(before);
});
test('rendered grapheme/combining/emoji pages reconstruct exactly under unattended rotation',async({page,demo})=>{
  const body='👩🏽‍💻e\u0301🇺🇸\n'.repeat(100);seed(demo,{...text,body});await page.goto('/display');const chunks=await readContentPages(page,async()=>{await geometry(page);return page.locator('#announcement-body').textContent();});expect(chunks.length).toBeGreaterThan(1);expect(chunks.join('')).toBe(body.trim());
});
async function login(page){await page.goto('/auth/sign-in');await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeEnabled();await page.getByLabel('Demo username',{exact:true}).fill(username);await page.getByLabel('Demo password',{exact:true}).fill(password);await page.getByRole('button',{name:'Sign in',exact:true}).click();await page.getByRole('link',{name:'Open announcement drafts',exact:true}).click();await expect(page.getByRole('button',{name:'Save draft',exact:true})).toBeEnabled();}
async function publish(page){await page.getByRole('button',{name:'Review publication',exact:true}).click();await expect(page.getByLabel('I want to publish this saved version.',{exact:true})).not.toBeChecked();await page.getByLabel('I want to publish this saved version.',{exact:true}).check();await page.getByRole('button',{name:'Publish reviewed version',exact:true}).click();await expect(page.locator('#editor-message')).toContainText('published as a separate copy');}
test('protected editor/review/private edits/republication/priority/archive/restore still drive unattended output',async({page,browser,demo})=>{
  const context=await browser.newContext({baseURL:demo.origin});try{const staff=await context.newPage();await login(staff);await staff.getByLabel('Title',{exact:true}).fill(text.title);await staff.getByLabel('Announcement text',{exact:true}).fill('W'.repeat(2000));await staff.getByRole('button',{name:'Save draft',exact:true}).click();await expect(staff.locator('#editor-message')).toContainText('Draft saved');await publish(staff);
    await page.goto('/display');await expect(page.locator('#announcement')).toBeVisible();await advance(page,demo,30000);const chunk=await page.locator('#announcement-body').textContent();
    await staff.getByLabel('Announcement text',{exact:true}).fill('Private revised introduction.');await staff.getByRole('button',{name:'Save changes',exact:true}).click();await expect(staff.locator('#editor-message')).toContainText('Draft saved');await refresh(page);await expect(page.locator('#announcement-body')).toHaveText(chunk);await expect(page.locator('#display-status')).toContainText('Page 2 of');
    await publish(staff);await refresh(page);await expect(page.locator('#announcement-body')).toHaveText('Private revised introduction.');await expect(page.locator('#display-status')).toContainText('Page 1 of 1');
    await staff.getByRole('link',{name:'Playlist ordering and archive',exact:true}).click();await staff.locator('#manage-list button').click();await staff.getByLabel('Display priority (lower first)',{exact:true}).fill('22');await staff.getByRole('button',{name:'Apply display priority',exact:true}).click();await expect(staff.locator('#manage-message')).toContainText('Display priority applied');
    staff.once('dialog',(d)=>d.accept());await staff.getByRole('button',{name:'Archive saved record…',exact:true}).click();await expect(staff.locator('#manage-message')).toContainText('Record archived');await refresh(page);await expect(page.locator('#holding')).toBeVisible();await expect(page.locator('#announcement-body')).toHaveText('');
    await staff.getByLabel('View',{exact:true}).selectOption('true');await staff.locator('#manage-list button').click();await staff.getByRole('button',{name:'Restore private draft',exact:true}).click();await expect(staff.locator('#manage-message')).toContainText('Nothing republished');await refresh(page);await expect(page.locator('#holding')).toBeVisible();
    await staff.getByLabel('View',{exact:true}).selectOption('false');await staff.locator('#manage-list button').click();await staff.getByRole('link',{name:'Open this saved record in the draft editor',exact:true}).click();await publish(staff);await refresh(page);await expect(page.locator('#announcement-body')).toHaveText('Private revised introduction.');await geometry(page);
  }finally{await context.close();}
});
