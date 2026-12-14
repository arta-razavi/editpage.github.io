// Store markers in the plain-text label so copying, undo and links still work.
const marker=/^( *)([•◦▪]) /;
const prefix=depth=>'  '.repeat(depth)+'•◦▪'[depth%3]+' ';

function linesAt(text,{start,end}) {
  const first=text.slice(0,start).lastIndexOf('\n')+1;
  const next=text.indexOf('\n',Math.max(start,end-1));
  const last=next<0?text.length:next;
  return {first,last,lines:text.slice(first,last).split('\n')};
}

export function bulleted(text,range) {
  return (range?linesAt(text,range).lines:text.split('\n')).every(line=>marker.test(line));
}

export function formatLines(text,range,key='toggle') {
  const {first,last,lines}=linesAt(text,range);
  const match=lines[0].match(marker);
  const {start,end}=range;
  if(key!=='toggle' && !match) return;
  if(key==='Enter' && lines[0].trim()!==match[2]) {
    const insert='\n'+match[0];
    const pos=start+insert.length;
    return {text:text.slice(0,start)+insert+text.slice(end),start:pos,end:pos};
  }
  if(key==='Backspace' && (start!==end || start!==first+match[0].length)) return;
  const remove=key==='toggle' && lines.every(line=>marker.test(line));
  const edits=[];
  let offset=first, a=start, b=end;
  const updated=lines.map(line=>{
    const old=line.match(marker)?.[0] || '';
    const depth=Math.floor(old.length/2);
    let next='';
    if(key==='toggle') next=remove?'':old||prefix(0);
    else if(key==='Tab') next=prefix(depth);
    else if(depth>1) next=prefix(depth-2);
    if(old!==next) edits.push({start:offset,end:offset+old.length,length:next.length});
    const shift=pos=>pos<offset?0:next.length-Math.min(old.length,pos-offset);
    a+=shift(start); b+=shift(end);
    offset+=line.length+1;
    return next+line.slice(old.length);
  }).join('\n');
  return {text:text.slice(0,first)+updated+text.slice(last),start:a,end:b,edits};
}
