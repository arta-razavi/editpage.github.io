// Store only page content and view state, never repository credentials or the
// live preview DOM. Keep a bounded history for each page during this session.
export function pageHistory({key,capture,restore,undo,redo,report}) {
  const pages=new Map();
  let busy=false;
  function refresh() {
    const page=pages.get(key());
    undo.disabled=busy || !page?.past.length;
    redo.disabled=busy || !page?.future.length;
  }
  function ready() {
    busy=false;
    refresh();
  }
  function record(before,merge) {
    const k=key();
    const page=pages.get(k) || {past:[],future:[]};
    const now=performance.now();
    if(!merge || page.merge!==merge || now-page.time>1000) {
      page.past.push(before);
      let size=0;
      for(let i=page.past.length-1;i>=0;i--) {
        size+=page.past[i].html.length;
        if(page.past.length-i>60 || (size>8_000_000 && i<page.past.length-1)) {
          page.past.splice(0,i+1);
          break;
        }
      }
    } else if(before.theme) {
      // A colour picker can emit many values during one gesture.
      page.past.at(-1).theme.from=before.theme.from;
    }
    page.merge=merge;
    page.time=now;
    page.future=[];
    pages.set(k,page);
    refresh();
  }
  function step(forward) {
    const page=pages.get(key());
    if(!page || busy) return;
    const source=forward?page.future:page.past, dest=forward?page.past:page.future;
    if(!source.length) return;
    try {
      const current=capture();
      const target=source.at(-1);
      if(target.theme) current.theme={from:target.theme.to,to:target.theme.from};
      busy=true;
      restore(target);
      dest.push(current);
      source.pop();
      page.merge=null;
    } catch(error) {
      busy=false;
      report(error.message,true);
    }
    refresh();
  }
  function shortcut(e) {
    if(e.defaultPrevented || e.isComposing || e.altKey || !(e.ctrlKey || e.metaKey) ||
       e.target.closest?.('textarea,input:not([type=checkbox],[type=color],[type=radio])') ||
       (e.target.isContentEditable && !e.target.closest('[data-ep-editor]'))) return;
    const k=e.key.toLowerCase();
    if(k!=='z' && k!=='y') return;
    e.preventDefault();
    step(k==='y' || e.shiftKey);
  }
  function rebase(from,to) {
    if(from===to) return;
    if(pages.has(from)) pages.set(to,pages.get(from));
    pages.delete(from);
    refresh();
  }
  undo.onclick=()=>step(false);
  redo.onclick=()=>step(true);
  return {ready,refresh,record,shortcut,rebase};
}
