import {families} from './theme.js?v=ink1';

export const presetNames={fonts:'font',colors:'colour',sizes:'size',radii:'radius',dimensions:'dimension',insets:'margin'};
const sides=['top','right','bottom','left'];

export function presetEditor(group,value,save,existing=null) {
  const dialog=document.createElement('dialog');
  dialog.className='preset-editor';
  const form=document.createElement('form');
  const heading=document.createElement('strong');
  heading.textContent=(existing?'Edit ':'Add ')+presetNames[group];
  dialog.setAttribute('aria-label',heading.textContent);
  form.append(heading);
  function field(title,kind,initial,min,max) {
    const label=document.createElement('label');
    label.textContent=title;
    const el=document.createElement(kind==='select'?'select':'input');
    if(kind==='select') {
      for(const family of families) el.add(new Option(family.split(',')[0],family));
    } else el.type=kind;
    el.required=true;
    if(min!=null) {el.min=min;el.max=max;}
    el.value=initial;
    label.append(el);
    form.append(label);
    return el;
  }
  const name=field('Preset name','text',existing?.name||'');
  name.maxLength=32;
  name.placeholder='Optional';
  name.required=false;
  const controls=[];
  if(group==='fonts') controls.push(field('Font','select',value));
  else if(group==='colors') controls.push(field('Colour','color',value));
  else if(group==='insets') {
    for(const side of sides) controls.push(field(side[0].toUpperCase()+side.slice(1)+' (px)','number',value[side],0,999));
  } else {
    const min=group==='radii'?0:1;
    controls.push(field('Value (px)','number',Math.round(value),min,{sizes:256,radii:999,dimensions:8192}[group]));
  }
  const actions=document.createElement('div');
  const cancel=document.createElement('button');
  cancel.type='button';
  cancel.textContent='Cancel';
  cancel.onclick=()=>dialog.close();
  const submit=document.createElement('button');
  submit.textContent=existing?'Save':'Add';
  actions.append(cancel,submit);
  form.append(actions);
  form.onsubmit=e=>{
    e.preventDefault();
    const values=controls.map(c=>c.type==='number'?c.valueAsNumber:c.value);
    const value=group==='insets'?Object.fromEntries(sides.map((s,i)=>[s,values[i]])):values[0];
    const fallback=group==='insets'?values.join(' / '):typeof value==='number'?value+' px':value.split(',')[0];
    dialog.close();
    save({id:existing?.id||crypto.randomUUID(),name:name.value.trim()||fallback,value});
  };
  dialog.append(form);
  dialog.onclose=()=>dialog.remove();
  document.body.append(dialog);
  dialog.showModal();
  name.focus();
}
