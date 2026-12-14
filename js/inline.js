import {paintText,editColours,setOffsets} from './textColours.js';
import {bulleted,formatLines} from './bullets.js?v=ink1';
import {labels, linkedText} from './components.js?v=icononly1';

export const editingCSS=`
[data-editpage-type=divider] {position:relative!important;cursor:move}
[data-editpage-type=divider]::after {content:"";position:absolute;inset:-4px}
/* Edit mode already draws the hover overlay. */
[data-ep-darken]:hover {box-shadow:none!important}
[data-editpage-id] {touch-action:none;user-select:none;cursor:pointer}
[data-editpage-text] {cursor:default}
html[data-ep-move],html[data-ep-move] * {cursor:move!important}
[data-editpage-main],[data-editpage-region] {user-select:none}
[data-editpage-text]:empty {display:inline-block;min-width:1ch;min-height:1.4em}
[data-editpage-text]:empty::before {content:attr(data-placeholder);opacity:.5}
[data-ep-editor] {user-select:text!important;white-space:pre-wrap;display:inline-block;min-width:1ch;
  min-height:1.4em;max-width:100%;outline:none;cursor:text;vertical-align:top}
`;
export const settings=el=>JSON.parse(el.dataset.editpageOptions);
export function labelIndex(el,target) {
  return el?.dataset.editpageType==='toolbar' ?
    Math.max(0,[...el.children].indexOf(target.closest('button,a'))) : 0;
}

// Support earlier drafts without wrapping a container's children in an editor.
// Only the text slot is editable, never the region, list or nested controls.
function slotFor(el,target,index,field) {
  const doc=el.ownerDocument,type=el.dataset.editpageType;
  const clicked=target?.closest('[data-editpage-text]');
  if(clicked) return clicked;
  let host=el;
  if(type==='toolbar') host=el.children[index];
  else if(type==='header'||type==='sidebar') {
    if(el.matches('details')) host=el.querySelector('summary');
    else {
      const body=el.querySelector(':scope > div:not([data-editpage-id])');
      if(field==='body'||body?.contains(target)) {
        host=body || doc.createElement('div');
        if(!body) el.insertBefore(host,el.querySelector(':scope > [data-editpage-id]'));
        field='body';
      } else {
        host=el.querySelector(':scope > strong') || doc.createElement('strong');
        if(!host.parentElement) el.insertBefore(host,el.querySelector(':scope > :not([data-ep-collapse])'));
      }
    }
  } else if(type==='toggle') {
    const body=el.querySelector(':scope > div');
    if(field==='body'||body?.contains(target)) {host=body;field='body';}
    else host=el.querySelector(':scope > summary');
  } else if(!['button','text'].includes(type)) return;
  if(!host) return;
  let slot=host.querySelector(':scope > [data-editpage-text],:scope > [data-editpage-description]');
  if(!slot) {
    slot=doc.createElement('span');
    while(host.firstChild && !host.firstChild.matches?.('[data-editpage-id]')) slot.append(host.firstChild);
    host.prepend(slot);
  }
  slot.dataset.editpageText=field;
  return slot;
}

// A history entry must not retain a live Range or an iframe document.
export function textSelection(slot) {
  if(!slot?.hasAttribute('data-ep-editor')) return;
  const selection=slot.ownerDocument.getSelection();
  if(!selection.rangeCount || !slot.contains(selection.anchorNode)) return;
  const range=selection.getRangeAt(0);
  const prefix=slot.ownerDocument.createRange();
  prefix.selectNodeContents(slot);
  prefix.setEnd(range.startContainer,range.startOffset);
  const start=prefix.toString().length;
  return {field:slot.dataset.editpageText,start,end:start+range.toString().length};
}

export function editText(el,{target,point,index=0,field='label',selectAll=false,caret,save,redraw,listState}) {
  const slot=slotFor(el,target,index,field);
  if(!slot || slot.isContentEditable) return;
  const doc=el.ownerDocument, type=el.dataset.editpageType;
  field=slot.dataset.editpageText;
  const autoLink=(type==='text' && el.matches('p')) || ['sidebar','header'].includes(type) || field==='body';
  const content=slot.textContent;
  slot.textContent=content;
  if(type==='text') paintText(slot,settings(el));
  slot.contentEditable='plaintext-only';
  slot.dataset.epEditor='';
  slot.setAttribute('role','textbox');
  slot.setAttribute('aria-label',field==='body'?'Description':'Text');
  slot.setAttribute('aria-multiline','true');
  slot.focus({preventScroll:true});
  const selection=doc.getSelection();
  const range=doc.createRange();
  range.selectNodeContents(slot);
  if(caret && slot.firstChild) {
    setOffsets(slot,range,caret);
  } else if(!selectAll) {
    range.collapse(false);
    const caret=point && (doc.caretPositionFromPoint?.(point.clientX,point.clientY) ||
      doc.caretRangeFromPoint?.(point.clientX,point.clientY));
    const node=caret?.offsetNode || caret?.startContainer;
    if(node && slot.contains(node)) {
      range.setStart(node,caret.offset ?? caret.startOffset);
      range.collapse(true);
    }
  }
  if(point && range.startContainer.nodeType===Node.TEXT_NODE && Intl.Segmenter) {
    const node=range.startContainer, offset=range.startOffset;
    // Select a word on entry. Subsequent clicks and drags use native editing.
    const words=new Intl.Segmenter(undefined,{granularity:'word'}).segment(node.data);
    const word=words.containing(Math.min(offset,node.length-1));
    if(word?.isWordLike) {
      range.setStart(node,word.index);
      range.setEnd(node,word.index+word.segment.length);
    }
  }
  selection.removeAllRanges();
  selection.addRange(range);
  let before,edits;
  function repaint(o,value,caret) {
    slot.textContent=value;
    paintText(slot,o);
    if(value.endsWith('\n')) slot.append(doc.createElement('br'));
    if(!caret) return;
    const next=doc.createRange();
    next.selectNodeContents(slot);
    setOffsets(slot,next,caret);
    selection.removeAllRanges();
    selection.addRange(next);
  }
  slot.onbeforeinput=()=>{before=textSelection(slot);};
  slot.oninput=event=>{
    const o=settings(el), value=slot.textContent;
    if(type==='text' && o.colorRuns) {
      editColours(o,value,before,edits);
      slot.style.color=el.style.color=o.color;
      if(!event?.isComposing) repaint(o,value,textSelection(slot));
    }
    edits=undefined;
    if(type==='toolbar') {
      o.labels=labels(o);o.labels[index]=value;
      o.label=o.labels.join(' | ');
    } else o[field]=value;
    save(o,before);
  };
  const refreshList=()=>listState(bulleted(slot.textContent,textSelection(slot)));
  if(type==='text') {
    doc.addEventListener('selectionchange',refreshList);
    slot.toggleBullets=(key='toggle')=>{
      const value=slot.textContent;
      const current=textSelection(slot) || {start:0,end:value.length};
      const result=formatLines(value,current,key);
      if(!result) return false;
      before=current;
      edits=result.edits;
      slot.replaceChildren(doc.createTextNode(result.text));
      // A trailing newline needs a final line box for the browser caret.
      if(result.text.endsWith("\n")) slot.append(doc.createElement("br"));
      slot.focus({preventScroll:true});
      selection.setBaseAndExtent(slot.firstChild,result.start,slot.firstChild,result.end);
      slot.oninput();
      refreshList();
      return true;
    };
  }
  slot.onkeydown=e=>{
    if(type==='text' && !e.isComposing) {
      const key=e.shiftKey && e.key==='Tab'?'outdent':e.key;
      if(['Tab','outdent','Backspace','Enter'].includes(key) && !(e.shiftKey && key==='Enter') &&
         slot.toggleBullets(key)) {
        e.preventDefault();
        return;
      }
    }
    if(e.isComposing || (e.key!=='Enter' && e.key!=='Escape')) return;
    e.preventDefault();
    if(e.key==='Enter' && e.shiftKey) doc.execCommand('insertText',false,'\n');
    else slot.blur();
  };
  slot.onblur=()=>{
    doc.removeEventListener('selectionchange',refreshList);
    if(type==='text') listState(bulleted(slot.textContent));
    delete slot.toggleBullets;
    slot.onbeforeinput=slot.oninput=slot.onkeydown=slot.onblur=null;
    const value=slot.textContent;
    for(const name of ['contenteditable','data-ep-editor','role','aria-label','aria-multiline']) slot.removeAttribute(name);
    slot.replaceChildren();
    if(autoLink) linkedText(slot,value);
    else slot.textContent=value;
    if(type==='text') paintText(slot,settings(el));
    if(!value) slot.dataset.placeholder=field==='body'?'Description':'Text';
    if(!value && (field==='body'||type==='header'||type==='sidebar')) {
      if(type==='toggle') slot.remove();
      else if(slot.parentElement.matches('strong,div')) slot.parentElement.remove();
    }
    redraw();
  };
  redraw();
}
