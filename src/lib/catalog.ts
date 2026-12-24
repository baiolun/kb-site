import {topic} from './study';
import { withBase } from './base';
import type { CollectionEntry } from 'astro:content';

export function domainName(domain: string) {
  return domain === '90-MoC' ? '主题索引' : domain.replace(/^\d+-/, '');
}

export const libraryHref = (domain: string) => withBase('/library/?domain=' + encodeURIComponent(domain));

export type Note = { id: string; domain: string; title: string; date: string };

export function catalog(entries: CollectionEntry<'vault'>[]): Note[] {
  return entries.map(({ id, data }) => ({
    id, domain: topic(id,data.domain), title: data.title, date: data.created || '',
  })).sort((a,b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title,'zh-CN'));
}

export function coverFor(domain: string) {
  switch (domain) {
    case '芯片半导体': return 'wafer';
    case '光学工程': return 'lens';
    case '大模型': return 'network';
    default: return 'book';
  }
}

export function encodeData(data: unknown) {
  return JSON.stringify(data).replace(/</g, '\\u003c');
}

export const cleanQuestion = (s:string) => s.replace(/^q-/, '').replace('KVCache','KV Cache').replace(/(\d+)bit/g, '$1 bit').replace(/[?？]?$/, '？');
