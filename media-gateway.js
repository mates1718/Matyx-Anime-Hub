const { randomUUID } = require('crypto');
const dns = require('dns').promises;
const { isIP } = require('net');
function mediaPortAllowed(url){
  return !url.port || url.port==='443' || ((url.hostname==='vidcache.net' || url.hostname.endsWith('.vidcache.net')) && ['8161','8166'].includes(url.port));
}
// Převod ASS/SSA → WebVTT. Vynechává karaoke, vektorové kresby a duplicitní
// vrstvy (obrys/záře), které jinak rozbíjejí titulky; \an7-9 posouvá nahoru.
const DIALOGUE_STYLE=/default|main|dial|italic|flash|narr|thought|overlap|top|alt|internal|speech|text|sub/i;
const NOISE_STYLE=/song|karaoke|kfx|romaji|kanji|lyric|insert|^(?:op|ed)(?:[\s_-]|$)|opening|ending|^ts\b|title/i;
function assToVtt(body){
  let events=false,columns=[],cues=[];
  const stamp=value=>{const match=String(value).trim().match(/^(\d+):(\d{2}):(\d{2})[.,](\d{1,3})$/);return match?`${match[1].padStart(2,'0')}:${match[2]}:${match[3]}.${match[4].padEnd(3,'0')}`:null;};
  for(const line of body.replace(/^﻿/,'').split(/\r?\n/)){
    if(/^\[/.test(line)){events=/^\[Events\]/i.test(line);continue;}
    if(!events)continue;
    if(/^Format:/i.test(line)){columns=line.slice(line.indexOf(':')+1).split(',').map(value=>value.trim().toLowerCase());continue;}
    if(!/^Dialogue:/i.test(line) || columns.at(-1)!=='text')continue;
    const parts=line.slice(line.indexOf(':')+1).split(','),values=parts.slice(0,columns.length-1);values.push(parts.slice(columns.length-1).join(','));
    const field=name=>String(values[columns.indexOf(name)] ?? '').trim();
    const start=stamp(field('start')),end=stamp(field('end')),style=field('style'),raw=String(values.at(-1) || '');
    if(!start || !end || start>=end)continue;
    if(/\\p[1-9]/.test(raw))continue;                                  // vektorová kresba
    const dialogueStyle=DIALOGUE_STYLE.test(style) && !NOISE_STYLE.test(style);
    if(NOISE_STYLE.test(style) && !dialogueStyle)continue;               // písně / karaoke
    if(!dialogueStyle && (/\\(?:k|kf|ko|K)\d/.test(raw) || field('effect')))continue;
    if(!dialogueStyle && /\\(?:pos|move|org|clip|iclip)\(/.test(raw) && /\\(?:fr[xyz]?|fa[xy]|t)\b|\\(?:fr[xyz]?|fa[xy])-?\d/.test(raw))continue; // animované nápisy
    const top=/\\an[789]/.test(raw);
    const text=raw.replace(/\{[^}]*\}/g,'').replace(/\\N/g,'\n').replace(/\\n/g,' ').replace(/\\h/g,' ').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/-->/g,'→').split('\n').map(part=>part.trim()).filter(Boolean).join('\n');
    if(text)cues.push({start,end,text,top});
  }
  if(!cues.length)throw new Error('Titulky ASS neobsahují platné dialogy.');
  const seen=new Set();
  cues=cues.sort((a,b)=>a.start.localeCompare(b.start) || a.end.localeCompare(b.end)).filter(cue=>{const key=`${cue.start}|${cue.end}|${cue.text}`;if(seen.has(key))return false;seen.add(key);return true;});
  return 'WEBVTT\n\n'+cues.map(cue=>`${cue.start} --> ${cue.end}${cue.top?' line:6%':''}\n${cue.text}\n`).join('\n');
}
// SRT → WebVTT (tolerantní k 1místným hodinám, BOM a ASS značkám uvnitř SRT).
function srtToVtt(body){
  const text=body.replace(/^﻿/,'').replace(/\r\n?/g,'\n');
  if(!/\d{1,2}:\d{2}:\d{2}[,.]\d{1,3}\s*-->/.test(text))throw new Error('Nepodporovaný formát titulků.');
  const blocks=text.split(/\n{2,}/).map(block=>{
    const lines=block.split('\n').filter(line=>line.trim()!=='');const index=lines.findIndex(line=>line.includes('-->'));if(index<0)return null;
    const timing=lines[index].replace(/(\d{1,2}):(\d{2}):(\d{2})[,.](\d{1,3})/g,(_m,h,m,s,ms)=>`${h.padStart(2,'0')}:${m}:${s}.${ms.padEnd(3,'0')}`).replace(/\s+X1:.*$/,'');
    const raw=lines.slice(index+1).join('\n');const top=/\{\\an[789]\}/.test(raw);
    const body=raw.replace(/\{\\[^}]*\}/g,'').replace(/<\/?font[^>]*>/gi,'').replace(/-->/g,'→').trim();
    return body?`${timing}${top?' line:6%':''}\n${body}`:null;
  }).filter(Boolean);
  return 'WEBVTT\n\n'+blocks.join('\n\n')+'\n';
}

function isPublicAddress(address) {
  if (isIP(address) === 4) {
    const [a,b] = address.split('.').map(Number);
    return !(a===0 || a===10 || a===127 || a>=224 || (a===169 && b===254) || (a===172 && b>=16 && b<=31) || (a===192 && b===168) || (a===100 && b>=64 && b<=127) || (a===198 && (b===18 || b===19)));
  }
  if (isIP(address) === 6) return /^2[0-9a-f]{3}:/i.test(address);
  return false;
}

class MediaGateway {
  constructor(fetcher, lookup = hostname => dns.lookup(hostname, { all: true })) {
    this.fetcher=fetcher; this.lookup=lookup; this.entries=new Map(); this.cache=new Map();
  }
  clear() { this.entries.clear(); this.cache.clear(); }
  register(url, headers = {}, kind = '') {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' || parsed.username || parsed.password || !mediaPortAllowed(parsed)) throw new Error('Zdroj vrátil nepodporovanou adresu videa.');
    const key = `${url}|${JSON.stringify(headers)}|${kind}`;
    if(this.cache.has(key)) return this.cache.get(key);
    const token=randomUUID();
    this.entries.set(token, {url,headers,kind});
    const local=`matyx-media://stream/${token}`;
    this.cache.set(key,local); return local;
  }
  async publicUrl(value) {
    const url=new URL(value);
    if(url.protocol!=='https:' || url.username || url.password || !mediaPortAllowed(url)) throw new Error('Nepovolená adresa média.');
    const hostname=url.hostname.replace(/^\[|\]$/g,'');
    const addresses = isIP(hostname) ? [{address:hostname}] : await this.lookup(hostname);
    if(!addresses.length || addresses.some(item=>!isPublicAddress(item.address))) throw new Error('Nepovolený síťový cíl média.');
  }
  async handle(request) {
    const token = new URL(request.url).pathname.slice(1);
    const entry = this.entries.get(token);
    if(!entry || !['GET','HEAD'].includes(request.method)) return new Response('Médium již není dostupné.',{status:404});
    try {
      const headers={};
      for(const [name,value] of Object.entries(entry.headers)) if(/^(referer|origin|user-agent)$/i.test(name) && typeof value==='string') headers[name]=value;
      const range=request.headers.get('range'); if(range) headers.Range=range;
      let url=entry.url, response;
      for(let hop=0;hop<5;hop++) {
        await this.publicUrl(url);
        const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),25000);
        const referrer=headers.Referer || headers.referer;
        const forwarded={...headers}; delete forwarded.Referer;delete forwarded.referer;
        try { response=await this.fetcher(url,{method:request.method,headers:forwarded,...(referrer?{referrer}:{}),redirect:'manual',signal:AbortSignal.any([request.signal,controller.signal])}); }
        finally {clearTimeout(timer);}
        if([301,302,303,307,308].includes(response.status)) {
          const next=response.headers.get('location'); await response.body?.cancel();
          if(!next) throw new Error('Přesměrování média nemá cílovou adresu.');
          url=new URL(next,url).href; continue;
        }
        break;
      }
      if(!response?.ok) { await response?.body?.cancel(); return new Response('Zdroj videa neodpovídá.',{status:502}); }
      const output=new Headers({'Access-Control-Allow-Origin':'*','Cache-Control':'no-store'});
      for(const name of ['content-type','content-length','content-range','accept-ranges']) if(response.headers.has(name)) output.set(name,response.headers.get(name));
      if(request.method==='HEAD') return new Response(null,{status:response.status,headers:output});
      const type=response.headers.get('content-type') || '';
      if(entry.kind==='hls' || /mpegurl/i.test(type) || /\.m3u8(?:\?|$)/i.test(url)) {
        const manifest=await response.text();
        if(!manifest.trimStart().startsWith('#EXTM3U')) throw new Error('Zdroj nevrátil platný HLS playlist.');
        const rewrite=value=>this.register(new URL(value,url).href,entry.headers);
        const body=manifest.split(/\r?\n/).map(line=>{
          if(line.trim() && !line.startsWith('#')) return rewrite(line.trim());
          return line.replace(/URI="([^"]+)"/g,(_,uri)=>`URI="${rewrite(uri)}"`);
        }).join('\n');
        output.set('content-type','application/vnd.apple.mpegurl'); output.delete('content-length');
        return new Response(body,{headers:output});
      }
      if(entry.kind==='subtitle') {
        let body=(await response.text()).replace(/^\uFEFF/,'');
        if(/^\[Script Info\]|\[Events\]/im.test(body))body=assToVtt(body);
        else if(!body.trimStart().startsWith('WEBVTT'))body=srtToVtt(body);
        output.set('content-type','text/vtt; charset=utf-8');output.delete('content-length');
        return new Response(body,{headers:output});
      }
      return new Response(response.body,{status:response.status,headers:output});
    } catch(error) { return new Response(error.message,{status:502}); }
  }
}

module.exports={MediaGateway,isPublicAddress,assToVtt,srtToVtt};
