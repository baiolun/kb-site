#!/usr/bin/env node
// Run against the local Astro preview. Each test uses a new browser context.
// PW_CORE and PW_CHROME can point to an existing Playwright and Chromium installation.
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const require=createRequire(import.meta.url);
const {chromium}=require(process.env.PW_CORE||'playwright-core');
const root=new URL((process.argv[2]||'http://127.0.0.1:4321/kb-site').replace(/\/+$/,'')+'/');
assert(['localhost','127.0.0.1','[::1]'].includes(root.hostname),'Run the usability test on a local build.');
const browser=await chromium.launch(process.env.PW_CHROME?{executablePath:process.env.PW_CHROME}:{channel:process.env.PW_CHANNEL||'chrome'});
const errors=[];
async function createPage(){
  const page=await browser.newPage({locale:'zh-CN',viewport:{width:1366,height:768},reducedMotion:'reduce'});
  page.setDefaultTimeout(9000);
  page.on('pageerror',e=>errors.push(e.message));
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url());});
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    if(url.origin===root.origin||['data:','blob:'].includes(url.protocol))return route.continue();
    errors.push('Unexpected request outside the local build');
    return route.abort();
  });
  return page;
}

try{
  const p=await createPage();
  const $=s=>p.locator(s);
  const go=route=>p.goto(new URL(route,root).href);
  const press=key=>p.keyboard.press(key);
  const wait=selector=>$(selector).first().waitFor();
  const key='wenye:questions:1';
  const stored=async(name)=>p.evaluate(k=>JSON.parse(localStorage.getItem(k)??'[]'),name);
  await go('');
  await $('.home-feature .home-section').first().click();
  await wait('#note-body');
  await p.waitForFunction(()=>document.querySelector('.note-meta [aria-current]')?.textContent.includes('为什么需要EUV'));
  const chosen=$('#note-body li').filter({hasText:'多重曝光'}).first();
  await chosen.evaluate(el=>{
    const range=document.createRange();
    range.selectNodeContents(el);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
  });
  await $('#selection-question').click();
  assert.match(await $('#ask-quote').innerText(),/多重曝光/);
  await $('#ask-form textarea').first().fill('为什么要多重曝光？');
  await press('Escape');
  assert.equal((await stored(key)).length,0);
  await chosen.evaluate(el=>{
    const range=document.createRange();
    range.selectNodeContents(el);
    window.getSelection().removeAllRanges();
    window.getSelection().addRange(range);
    el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));
  });
  await $('#selection-question').click();
  assert.equal(await $('#ask-form textarea').first().inputValue(),'为什么要多重曝光？');
  await press('Control+Enter');
  await wait('#related-questions a');
  assert.equal((await stored(key)).length,1);
  await $('.studio-header nav a[href*="questions"]').click();
  await $('#personal-questions .q-source').click();
  await wait('#note-body li.wy-located');
  assert.match(await $('#note-body li.wy-located').innerText(),/多重曝光/);
  assert(!decodeURI(p.url()).includes('多重曝光'));
  await $('.mermaid-figure').first().click();
  await $('#zoom-up').click();
  assert(await $('#figure-stage').evaluate(n=>n.scrollHeight>n.clientHeight||n.scrollWidth>n.clientWidth));
  await press('Escape');
  await $('#immersive-btn').click();
  await $('[data-reader-dialog="reading-options"]').click();
  await $('#size-up').click();
  await press('Escape');
  assert.equal(await $('html[data-immersive]').count(),1);
  await press('Escape');
  assert.equal(await $('html[data-immersive]').count(),0);
  await $('[data-save-id]').click();
  await $('#rc-mark').click();
  await $('.studio-brand').click();
  await wait('#home-reading');
  await p.waitForFunction(()=>document.querySelector('#home-list-title')?.textContent==='稍后读');
  await $('#home-list-link').click();
  await wait('.lib-row:visible');
  assert.equal(await $('.lib-row:visible').count(),1);
  await $('[data-view="read"]').click();
  assert.equal(await $('.lib-row:visible').count(),1);
  console.log('PASS reading, quoted question, precise return, focus, zoom, bookmarks, manual read');

  await press('Control+k');
  await $('#search-query').fill('为什么要多重曝光');
  await wait('#search-results a');
  await press('Enter');
  await wait('#personal-questions .q-highlight');
  await $('#personal-questions .q-footer-actions button').nth(1).click();
  await $('#ask-answer textarea').fill('只在测试浏览器保存的回答');
  await $('#ask-done').check();
  await press('Control+Enter');
  await $('[data-tab="done"]').click();
  await wait('#personal-questions .q-entry');
  const [markdown]=await Promise.all([p.waitForEvent('download'),$('#wy-export').click()]);
  assert.match(await readFile(await markdown.path(),'utf8'),/只在测试浏览器保存的回答/);
  await $('#personal-questions .q-footer-actions button').last().click();
  await $('[data-tab="open"]').click();
  assert.equal((await stored(key))[0].done,false);
  await go('learn/');
  await $('.review-item button:visible').first().click();
  await $('#manage-backup').click();
  const [download]=await Promise.all([p.waitForEvent('download'),$('#backup-save').click()]);
  const backup=await download.path();
  const other=await createPage();
  await other.goto(new URL('learn/',root).href);
  await other.locator('#manage-backup').click();
  await other.locator('#backup-file').setInputFiles(backup);
  await other.locator('#backup-confirm').click();
  assert.deepEqual(await other.evaluate(k=>JSON.parse(localStorage.getItem(k)),key),await stored(key));
  await other.locator('#backup-file').setInputFiles(backup);
  await other.waitForFunction(()=>document.querySelector('#backup-status')?.textContent.includes('可导入 0 条'));
  await other.close();
  await press('Escape');
  console.log('PASS personal search, editing, resolving, reopening, Markdown export, backup and merge');

  await go('library/?domain='+encodeURIComponent('07-学习路径'));
  await p.waitForFunction(()=>document.querySelector('[data-area="07-学习路径"]')?.hasAttribute('aria-current'));
  const row=$('.lib-row:visible a').nth(21);
  await row.scrollIntoViewIfNeeded();
  const y=await p.evaluate(()=>scrollY);
  await row.click();
  await wait('#note-body');
  await p.goBack();
  await wait('#lib-rows');
  await p.waitForFunction(y=>Math.abs(scrollY-y)<4,y);
  assert.equal(await $('#lib-area').inputValue(),'07-学习路径');
  await press('Control+k');
  await $('#search-query').fill('单台售价');
  await wait('#search-results a');
  assert.match(await $('#search-results a').first().innerText(),/光刻技术/);
  await press('Escape');
  await go('#shelf');
  await wait('#shelf-title');
  await go('#threads');
  await wait('#note-prompts');
  console.log('PASS list state, back navigation, full text and legacy links');

  for(const route of ['', 'library/', 'questions/', 'learn/', 'notes/01-知识笔记/光学工程/Zemax软件操作指南/']){
    await go(route);
    await p.evaluate(()=>document.fonts.ready);
    for(const [width,height] of [[1920,1080],[1536,864],[1366,768],[1093,614],[768,1024],[390,844],[320,640]]){
      await p.setViewportSize({width,height});
      assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),route+' overflows at '+width);
    }
  }
  assert.deepEqual(errors,[]);
  console.log('PASS seven viewport sizes and no failed requests');
}finally{
  await browser.close();
}
