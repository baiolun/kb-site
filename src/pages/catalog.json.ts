import { getCollection, render } from 'astro:content';
import {topic} from '../lib/study';
import { domainName } from '../lib/catalog';
import type { APIRoute } from 'astro';

// Static headings and aliases keep precise links available even without the full-text index.
export const GET:APIRoute=async()=>{
  const entries=await getCollection('vault',e=>e.data.collection==='notes');
  const notes=await Promise.all(entries.map(async n=>{
    const {headings}=await render(n);
    return {
      id:n.id,title:n.data.title,domain:domainName(topic(n.id,n.data.domain)),
      keys:[...n.data.aliases,...n.data.tags].join(' '),
      sections:headings.filter(h=>h.depth===2||h.depth===3).map(h=>[h.text,h.slug]),
      // Pagefind is only built for production.
      body:import.meta.env.DEV ? n.body?.replace(/<!--[^]*?-->|<[^>]+>/g,' ').replace(/\[([^\]]+)\]\([^)]+\)/g,'$1').replace(/\]\([^)]*\)/g,']').replace(/[*#|`>_]/g,'').replace(/\s+/g,' ') : undefined
    };
  }));
  return new Response(JSON.stringify(notes),{headers:{'Content-Type':'application/json; charset=utf-8'}});
};
