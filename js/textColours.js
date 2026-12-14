// Offsets use UTF-16, like DOM ranges. Uniform text keeps the original
// single-preset format. Mixed text stores the end of each consecutive run.
export function runs(o) {
  if(Array.isArray(o.colorRuns) && o.colorRuns.length) return o.colorRuns;
  return [{end:o.label?.length||0,id:o.presets?.color||'text',value:o.color}];
}
export function swatches(o) {
  return [...new Map(runs(o).map(r=>[r.value,r])).values()];
}

function pack(o,parts) {
  const result=[];
  for(const {end,id,value} of parts) {
    const last=result.at(-1);
    if(end<=(last?.end||0)) continue;
    if(last?.value===value) last.end=end;
    else result.push({end,id,value});
  }
  const first=result[0]||parts[0];
  if(first) {
    o.color=first.value;
    o.presets={...o.presets,color:first.id};
  }
  if(result.length>1) o.colorRuns=result;
  else delete o.colorRuns;
}

export function refreshColours(o,palette) {
  if(!o.colorRuns) return;
  pack(o,runs(o).map(r=>{
    const {id,value}=palette.find(p=>p.id===r.id)||palette[0];
    return {id,value,end:r.end};
  }));
}

function replaceRange(parts,start,end,length,colour) {
  const before=[],after=[];
  for(const r of parts) {
    if(!before.length || before.at(-1).end<start) before.push({...r,end:Math.min(start,r.end)});
    if(r.end>end) after.push({...r,end:r.end+length-(end-start)});
  }
  return [...before,{...colour,end:start+length},...after];
}

export function recolour(o,range,from,to) {
  const parts=runs(o);
  if(range && range.end>range.start) {
    pack(o,replaceRange(parts,range.start,range.end,range.end-range.start,to));
  } else {
    pack(o,parts.map(r=>r.value===from?{...to,end:r.end}:r));
  }
}

// Inserting or deleting text changes the offsets following the edit. Bullet
// commands can change several line prefixes in one operation.
export function editColours(o,text,selection,edits) {
  if(!o.colorRuns) return;
  const old=o.label;
  if(!edits) {
    let start=0,suffix=0;
    const limit=Math.min(old.length,text.length,selection?.start??Infinity);
    while(start<limit && old[start]===text[start]) start++;
    const max=Math.min(old.length-Math.max(start,selection?.end||0),text.length-start);
    while(suffix<max && old[old.length-1-suffix]===text[text.length-1-suffix]) suffix++;
    edits=[{start,end:old.length-suffix,length:text.length-suffix-start}];
  }
  let parts=runs(o);
  for(const {start,end,length} of edits.slice().reverse()) {
    const sample=Math.max(0,start-(end===start?1:0));
    const ink=parts.find(r=>r.end>sample)||parts.at(-1);
    parts=replaceRange(parts,start,end,length,ink);
  }
  pack(o,parts);
}

// Wrap only text nodes so automatic links stay intact across colour changes.
export function paintText(slot,o) {
  if(!o.colorRuns) return;
  const doc=slot.ownerDocument;
  const walker=doc.createTreeWalker(slot,NodeFilter.SHOW_TEXT);
  const nodes=[];
  while(walker.nextNode()) nodes.push(walker.currentNode);
  let offset=0,index=0;
  const parts=runs(o);
  for(const node of nodes) {
    const fragment=doc.createDocumentFragment();
    const limit=offset+node.length;
    let pos=0;
    while(offset<limit) {
      while(index<parts.length && parts[index].end<=offset) index++;
      const part=parts[index];
      const next=part && Number.isInteger(part.end)?Math.min(part.end,limit):limit;
      const span=doc.createElement('span');
      span.style.color=part?.value||o.color;
      span.textContent=node.data.slice(pos,pos+next-offset);
      fragment.append(span);
      pos+=next-offset;
      offset=next;
    }
    node.replaceWith(fragment);
  }
}

export function setOffsets(slot,range,{start,end}) {
  const walker=slot.ownerDocument.createTreeWalker(slot,NodeFilter.SHOW_TEXT);
  let offset=0,found=false;
  while(walker.nextNode()) {
    const node=walker.currentNode;
    if(!found && start<=offset+node.length) {
      range.setStart(node,start-offset);
      found=true;
    }
    if(end<=offset+node.length) {
      range.setEnd(node,end-offset);
      return;
    }
    offset+=node.length;
  }
}
