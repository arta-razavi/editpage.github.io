import {dropdown} from './dropdowns.js?v=menus1';
import {fonts,icons,license} from './iconData.js';

// Stable Lucide code points make icons behave like single characters during
// text selection, typing and undo. Export only the 48-glyph blocks in use.
const first=0xe038, block=48;
const faces=fonts.map((data,i)=>{
  const low=first+i*block,high=low+block-1;
  return `@font-face{font-family:EditPageIcons;src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:U+${low.toString(16)}-${high.toString(16)};font-display:swap}`;
});
export function iconStyles(text) {
  const used=new Set();
  for(const c of text.match(/[\ue038-\ue63f]/g)||[]) used.add(Math.floor((c.charCodeAt(0)-first)/block));
  return used.size?'/* '+license+' */\n'+[...used].sort((a,b)=>a-b).map(i=>faces[i]).join('\n'):'';
}
export function installIcons(doc) {
  const style=doc.createElement('style');
  style.dataset.epIconLibrary='';
  style.textContent=faces.join('\n');
  doc.head.append(style);
}

const aliases={house:'home',search:'find',settings:'gear cog',mail:'email envelope',user:'person profile account',heart:'like favourite favorite',star:'favorite favourite',menu:'hamburger navigation',phone:'call telephone',image:'picture photo',briefcase:'work portfolio',trash:'delete remove',check:'tick done',x:'close cancel',globe:'world website',car:'vehicle',pencil:'edit',graduation:'education'};
export function iconPicker(holder,title,prepare,insert) {
  const trigger=document.createElement('button');
  trigger.type='button';
  trigger.title=title;
  trigger.className='icon-trigger';
  trigger.setAttribute('aria-label',title);
  trigger.textContent=String.fromCharCode(icons.shapes);
  const popup=dropdown(trigger,'icon-menu');
  popup.setAttribute('aria-label',title+' choices');
  const search=document.createElement('input');
  search.type='search';
  search.placeholder='Search icons';
  search.setAttribute('aria-label','Search icons');
  const grid=document.createElement('div');
  grid.className='icon-grid';
  const footer=document.createElement('small');
  popup.append(search,grid,footer);
  holder.append(trigger,popup);
  let selection;
  trigger.onpointerdown=()=>{selection=prepare();};
  trigger.onkeydown=()=>{selection=prepare();};
  function showMatches() {
    const query=search.value.toLowerCase().trim().split(/[\s-]+/);
    const fragment=document.createDocumentFragment();
    for(const [name,code] of Object.entries(icons)) {
      const terms=name+' '+(aliases[name]||'');
      if(!query.every(q=>terms.includes(q))) continue;
      const button=document.createElement('button');
      button.type='button';
      button.textContent=String.fromCharCode(code);
      button.tabIndex=fragment.childElementCount?-1:0;
      button.title=name.replaceAll('-',' ');
      button.setAttribute('aria-label',button.title);
      button.onclick=()=>{
        popup.hidePopover();
        insert(button.textContent,selection);
      };
      fragment.append(button);
    }
    grid.replaceChildren(fragment);
    grid.scrollTop=0;
    footer.textContent=grid.childElementCount?grid.childElementCount+' icons · Lucide':'No matching icons';
  }
  popup.onbeforetoggle=e=>{
    if(e.newState!=='open') return;
    selection=prepare()??selection;
    search.value='';
    showMatches();
  };
  trigger.onclick=()=>requestAnimationFrame(()=>{if(popup.matches(':popover-open')) search.focus({preventScroll:true});});
  search.oninput=showMatches;
  popup.onkeydown=e=>{
    if(e.key==='Enter' && e.target===search) {
      e.preventDefault();
      grid.firstElementChild?.click();
    }
    const step={ArrowDown:10,ArrowUp:-10,ArrowRight:1,ArrowLeft:-1}[e.key];
    if(!step || e.target===search && e.key!=='ArrowDown') return;
    e.preventDefault();
    const i=e.target===search?0:[...grid.children].indexOf(e.target)+step;
    if(i<0) search.focus();
    else grid.children[i]?.focus();
  };
}
