/* Site-wide search. Pagefind is primary; a generated section index is the offline-build fallback. */
(() => {
  'use strict';
  const source = document.currentScript && document.currentScript.src;
  const header = document.querySelector('.site-header .nav-wrap');
  if (!source || !header || header.querySelector('.portfolio-search')) return;
  const base = new URL('../../', source);
  const root = document.createElement('div');
  root.className = 'portfolio-search';
  root.setAttribute('data-pagefind-ignore', '');
  root.innerHTML = `<form class="portfolio-search-form" role="search" aria-label="Search professional portfolio">
    <svg class="portfolio-search-icon" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m16 16 5 5"/></svg>
    <label class="portfolio-search-sr" for="portfolio-search-input">Search projects, skills and credentials</label>
    <input class="portfolio-search-input" id="portfolio-search-input" type="search" placeholder="Search portfolio…" autocomplete="off" spellcheck="false" aria-controls="portfolio-search-panel" />
    <button type="button" class="portfolio-search-clear" aria-label="Clear search" hidden>×</button>
    </form><div class="portfolio-search-panel" id="portfolio-search-panel" hidden>
    <p class="portfolio-search-status" role="status" aria-live="polite" aria-atomic="true"></p>
    <div class="portfolio-search-suggestions"></div><ul class="portfolio-search-list" aria-label="Search results"></ul>
    <button type="button" class="portfolio-search-more" hidden>Show more results</button></div>`;
  // The existing header and mobile menu stay intact; search sits after the nav.
  header.append(root);
  const $ = s => root.querySelector(s);
  const input = $('input'), panel = $('.portfolio-search-panel'), status = $('.portfolio-search-status');
  const list = $('.portfolio-search-list'), suggestions = $('.portfolio-search-suggestions');
  const clear = $('.portfolio-search-clear'), more = $('.portfolio-search-more');
  let revision = 0, timer, matches = [], shown = 0, activeQuery = '';
  let pagefindPromise, fallbackPromise;
  const BATCH = 15;
  const terms = ['Databricks', 'Python', 'Azure', 'Agentic AI', 'Data Governance', 'Machine Learning'];
  const openPanel = () => { panel.hidden = false; };
  function closePanel() {
    revision++; clearTimeout(timer); panel.hidden = true;
  }
  const normalize = value => String(value || '').normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
  const words = q => normalize(q).split(/\s+/).filter(Boolean);
  function safeURL(value) {
    try {
      const url = new URL(value, base);
      return url.origin === base.origin && ['http:', 'https:'].includes(url.protocol) ? url.href : null;
    } catch (_) { return null; }
  }
  function category(url, title) {
    const u = new URL(url, base);
    if (u.hash.startsWith('#credential-')) return 'Credential';
    if (/\/projects\//.test(u.pathname)) return 'Project';
    if (/\/portfolio\.html$/.test(u.pathname)) return 'Project listing';
    if (/\/about\.html$/.test(u.pathname)) return 'Expertise';
    return 'Page';
  }
  function pagefind() {
    if (!pagefindPromise) pagefindPromise = import(new URL('pagefind/pagefind.js',base).href)
      .then(async engine => { await engine.init(); return engine; })
      .catch(() => null);
    return pagefindPromise;
  }
  function fallback() {
    if (!fallbackPromise) fallbackPromise = fetch(new URL('assets/js/search-index.json',base))
      .then(r => { if (!r.ok) throw Error('Index unavailable'); return r.json(); })
      .catch(e => { fallbackPromise = undefined; throw e; });
    return fallbackPromise;
  }
  function shortExcerpt(text, query) {
    const q = words(query), body = String(text || '');
    const lower = normalize(body), positions = q.map(t=>lower.indexOf(t)).filter(i=>i>=0);
    let start = Math.max(0, (positions.length ? Math.min(...positions) : 0) - 45);
    if (start > 0) { const next = body.indexOf(' ',start); if (next >= 0 && next < start+25) start=next+1; }
    let end = Math.min(body.length,start+210);
    if (end < body.length) { const prev = body.lastIndexOf(' ',end); if (prev>start+130) end=prev; }
    return (start?'…':'')+body.slice(start,end)+(end<body.length?'…':'');
  }
  async function localSearch(query) {
    const tokens = words(query), phrase = normalize(query);
    return (await fallback()).map(item => {
      const title = normalize(item.title), body = normalize(item.text), content = title+' '+body;
      if (!tokens.every(t=>content.includes(t))) return null;
      let score = tokens.reduce((n,t)=>n+(title.includes(t)?12:0)+(body.includes(t)?2:0),0);
      if (title.includes(phrase)) score+=20;
      if (body.includes(phrase)) score+=5;
      if (item.type==='Credential') score+=1;
      return {...item, url:new URL(item.url,base).href, excerpt:shortExcerpt(item.text,query), score};
    }).filter(Boolean).sort((a,b)=>b.score-a.score || a.title.localeCompare(b.title));
  }
  async function search(query) {
    const engine = await pagefind();
    if (engine) {
      try {
        const response = await engine.search(query);
        const pages = await Promise.all(response.results.map(result => result.data()));
        const found = pages.flatMap(page => {
          const subs = page.sub_results?.length ? page.sub_results : [{title:page.meta?.title,url:page.url,excerpt:page.excerpt}];
          return subs.map(sub => ({title:sub.title || page.meta?.title || 'Portfolio page',
            page:page.meta?.title || '', url:new URL(sub.url || page.url,base).href,
            type:category(sub.url || page.url, sub.title), excerptHTML:sub.excerpt || page.excerpt || ''}));
        });
        if (found.length) return found;
      } catch (e) { console.warn('Pagefind unavailable; using local portfolio index.',e); }
    }
    return localSearch(query);
  }
  function highlight(target, text, query) {
    const tokens = words(query).sort((a,b)=>b.length-a.length);
    if (!tokens.length) {target.textContent=text;return;}
    const escaped = tokens.map(t=>t.replace(/[.*+?^${}()|[\]\\]/g,'\\$&'));
    const regex = new RegExp('('+escaped.join('|')+')','gi');
    String(text).split(regex).forEach((part,i)=>{
      if (i%2) {const mark=document.createElement('mark');mark.textContent=part;target.append(mark);}
      else target.append(document.createTextNode(part));
    });
  }
  function safeExcerpt(target, html) {
    // Keep text and Pagefind's highlighting only; never inject arbitrary result HTML.
    const parsed = new DOMParser().parseFromString(html,'text/html');
    function walk(node, out) {
      if (node.nodeType===Node.TEXT_NODE) {out.append(document.createTextNode(node.textContent));return;}
      if (node.nodeName==='MARK') {const mark=document.createElement('mark');mark.textContent=node.textContent;out.append(mark);return;}
      if (['SCRIPT','STYLE','IFRAME'].includes(node.nodeName)) return;
      node.childNodes.forEach(child=>walk(child,out));
    }
    walk(parsed.body,target);
  }
  function appendResults() {
    for (const item of matches.slice(shown, shown+BATCH)) {
      const url = safeURL(item.url); if (!url) continue;
      const li=document.createElement('li'), link=document.createElement('a');
      link.className='portfolio-search-result';link.href=url;
      const meta=document.createElement('span');meta.className='portfolio-search-type';
      meta.textContent=item.type+(item.page && item.page!==item.title?' · '+item.page:'');
      const title=document.createElement('span');title.className='portfolio-search-title';highlight(title,item.title,activeQuery);
      const excerpt=document.createElement('span');excerpt.className='portfolio-search-excerpt';
      if (item.excerptHTML) safeExcerpt(excerpt,item.excerptHTML); else highlight(excerpt,item.excerpt || '',activeQuery);
      link.append(meta,title); if (excerpt.textContent.trim()) link.append(excerpt);
      link.addEventListener('click',closePanel);li.append(link);list.append(li);
    }
    shown=Math.min(shown+BATCH,matches.length);more.hidden=shown>=matches.length;
    more.textContent=`Show more results (${matches.length-shown} remaining)`;
  }
  function showSuggestions() {
    list.replaceChildren(); suggestions.replaceChildren(); more.hidden=true;
    status.textContent='Explore projects, expertise and credentials';
    terms.forEach(term=>{const b=document.createElement('button');b.type='button';b.textContent=term;
      b.addEventListener('click',()=>{input.value=term;input.focus();queue(true);});suggestions.append(b);});
  }
  function queue(immediate=false) {
    const q=input.value.trim();clearTimeout(timer);const id=++revision;
    clear.hidden=!input.value;openPanel();
    if (!q) {showSuggestions();return;}
    suggestions.replaceChildren();list.replaceChildren();more.hidden=true;
    if (q.length<2) {status.textContent='Enter at least 2 characters.';return;}
    status.textContent='Searching portfolio…';
    timer=setTimeout(async()=>{
      try {
        const result=await search(q);if(id!==revision || panel.hidden)return;
        const seen=new Set();matches=result.filter(item=>{const u=safeURL(item.url);if(!u||seen.has(u))return false;seen.add(u);return true;});
        shown=0;activeQuery=q;
        status.textContent=matches.length?`${matches.length} matching section${matches.length===1?'':'s'} for “${q}”`:`No results for “${q}”. Try a different keyword.`;
        appendResults();
      } catch (_) {if(id===revision&&!panel.hidden)status.textContent='Search is temporarily unavailable. Please refresh or browse Projects and About & Expertise.';}
    },immediate?0:180);
  }
  input.addEventListener('focus',()=>{pagefind();queue();});
  input.addEventListener('input',()=>queue());
  clear.addEventListener('click',()=>{input.value='';input.focus();queue(true);});
  $('form').addEventListener('submit',e=>{e.preventDefault();const first=list.querySelector('a');if(first&&!panel.hidden)first.focus();else queue(true);});
  more.addEventListener('click',()=>{const old=shown;appendResults();list.querySelectorAll('a')[old]?.focus();});
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();e.stopPropagation();input.focus();closePanel();return;}
    if(!['ArrowDown','ArrowUp'].includes(e.key)||panel.hidden)return;
    const targets=[...suggestions.querySelectorAll('button'),...list.querySelectorAll('a'),...(!more.hidden?[more]:[])];
    if(!targets.length)return;e.preventDefault();const index=targets.indexOf(document.activeElement);
    if(e.key==='ArrowDown')targets[(index+1)%targets.length].focus();
    else if(index<=0)input.focus();else targets[index-1].focus();
  });
  document.addEventListener('pointerdown',e=>{if(!root.contains(e.target))closePanel();});
  root.addEventListener('focusout',e=>{if(e.relatedTarget&&!root.contains(e.relatedTarget))closePanel();});
})();
