import { noteHref } from '../lib/noteHref';
import { withBase } from '../lib/base';

export type Place = {
  note: string; title: string; heading: string; label: string;
  block?: number; offset?: number; sample?: string; item?:string; gap?:number; time?: number;
};
export type Question = {
  id: string; text: string; place?: Place; quote?: string; answer?: string;
  done: boolean; created?: number; updated?: number;
};

export const keys = {
  recent: 'wenye:recent:1', questions:'wenye:questions:1', saved:'wenye:saved:1'
};
export const get = <T extends HTMLElement = HTMLElement>(id:string) => document.getElementById(id) as T | null;
export const elem = <K extends keyof HTMLElementTagNameMap>(tag:K, label?:string) => {
  const el=document.createElement(tag);
  if (label) el.textContent=label;
  return el;
};

let timeout:number;
export function toast(message:string) {
  const box=get('wy-toast');
  if (!box) return;
  box.hidden=false;
  box.textContent=message;
  window.clearTimeout(timeout);
  timeout=window.setTimeout(()=>box.hidden=true,2400);
}

export function list<T>(key:string):T[] {
  try {
    const items=JSON.parse(localStorage.getItem(key) ?? '[]');
    if (Array.isArray(items)) return items;
  } catch { /* A failed read must not prevent navigation. */ }
  return [];
}

export function save(key:string, value:unknown[]) {
  try {
    const old=localStorage.getItem(key);
    if (old!==null && !Array.isArray(JSON.parse(old))) return false;
    localStorage.setItem(key,JSON.stringify(value));
    document.dispatchEvent(new CustomEvent('wy:change',{detail:key}));
    return true;
  } catch { return false; }
}

export const questions = () => list<Question>(keys.questions).filter(q=>
  typeof q?.id==='string' && typeof q.text==='string'
);
export const recent = () => list<Place>(keys.recent).filter(p=>p && typeof p.note==='string');
export const saved = () => list<string>(keys.saved);
export const isRead = (id:string) => {
  try {return !!localStorage.getItem('kb-done-'+id);} catch{return false;}
};
export const questionHref = (id:string) => withBase('/questions/?question='+encodeURIComponent(id));
export const jumpTo = (id:string) => id ? '#'+encodeURIComponent(id) : '';
export function placeHref(place:Place) {
  const params=new URLSearchParams();
  if (place.block !== undefined) {
    params.set('at',String(place.block));
    if (place.offset) params.set('offset',String(place.offset));
    if (place.sample) params.set('ref',place.sample);
    if (place.item) params.set('part',place.item);
    if (place.gap) params.set('dy',String(place.gap));
  }
  return noteHref(place.note)+(params.size?'?'+params.toString():'')+jumpTo(place.heading);
}
export const sourceLabel = (p:Place) => [p.title,p.label].filter(Boolean).join(' · ');

export function listenForChanges(refresh:()=>void) {
  const controller=new AbortController();
  const signal=controller.signal;
  document.addEventListener('wy:change',refresh,{signal});
  window.addEventListener('storage',e=>{
    if (!e.key || e.key.startsWith('wenye:') || e.key.startsWith('kb-done-')) refresh();
  },{signal});
  window.addEventListener('pageshow',e=>{ if (e.persisted) refresh(); },{signal});
  document.addEventListener('astro:before-swap',()=>controller.abort(),{once:true});
  refresh();
}

export function toggleSaved(id:string) {
  const current=saved();
  const exists=current.includes(id);
  if (save(keys.saved, exists ? current.filter(n=>n!==id) : [id,...current])) {
    toast(exists?'已从稍后读移除':'已加入稍后读');
  } else toast('浏览器未能保存，请检查存储设置');
}
export function syncSaved() {
  const ids=new Set(saved());
  document.querySelectorAll<HTMLButtonElement>('[data-save-id]').forEach(btn=>{
    const active=ids.has(btn.dataset.saveId!);
    btn.setAttribute('aria-pressed',String(active));
    btn.title=active?'从稍后读移除':'加入稍后读';
    btn.setAttribute('aria-label',btn.title+(btn.dataset.noteTitle?'　'+btn.dataset.noteTitle:''));
  });
}

document.addEventListener('click',e=>{
  const hit=e.target instanceof Element && e.target.closest<HTMLElement>('[data-save-id]');
  if (hit && hit.dataset.saveId) toggleSaved(hit.dataset.saveId);
});
