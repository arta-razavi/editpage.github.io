// Each write is create-only. Committing the stylesheet first keeps the entry page usable as soon as it appears.
export function starterFiles(title, folder) {
  const escaped=title.replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const prefix=folder==='docs'?'docs/':'';
  const css='* { box-sizing: border-box; }\nbody { margin: 0; background: #fff; color: #202433; font: 1rem/1.6 system-ui, sans-serif; }\nmain { max-width: 64rem; margin-inline: auto; padding: clamp(2rem, 8vw, 7rem) 1.5rem; }\nh1 { line-height: 1.15; }\n';
  const html=`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${escaped}</title>
  <link rel="stylesheet" href="./editpage-starter.css">
</head>
<body>
  <main>
    <h1>${escaped}</h1>
    <p>Welcome to my website.</p>
  </main>
</body>
</html>
`;
  return [{path:prefix+'editpage-starter.css',text:css},{path:prefix+'index.html',text:html}];
}
function encode(text){
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}
export async function pushStarter({files,branch,defaultBranch,request}) {
  let initial=false;
  const branchCheck=await request('/branches/'+encodeURIComponent(branch));
  if(!branchCheck.ok){
    if(branch!==defaultBranch || ![404,409].includes(branchCheck.status))
      throw Error('Choose an existing branch, or the default branch of an empty repository.');
    const branches=await request('/branches?per_page=1');
    if(!branches.ok || (await branches.json()).length!==0)
      throw Error('Could not verify that this is an empty repository.');
    initial=true;
  }
  const pending=[];
  // Check every path before writing. GitHub also rejects a create without a SHA if another writer wins.
  for(const file of files) {
    const api='/contents/'+file.path;
    if(initial){pending.push({...file,api});continue;}
    const response=await request(api+'?ref='+encodeURIComponent(branch));
    if(response.status===404){pending.push({...file,api});continue;}
    if(!response.ok)throw Error('Could not check '+file.path+' ('+response.status+').');
    const remote=await response.json();
    if(remote.type!=='file'||remote.encoding!=='base64'||remote.content?.replace(/\s/g,'')!==encode(file.text))
      throw Error(file.path+' already exists. Pull the existing site to edit it.');
  }
  if(!pending.length)return;
  for(const file of pending){
    const body={message:'Create '+file.path+' with EditPage',content:encode(file.text)};
    if(!initial)body.branch=branch;
    const response=await request(file.api,{method:'PUT',body:JSON.stringify(body)});
    if(!response.ok){
      const detail=await response.json().catch(()=>({}));
      throw Error('Could not create '+file.path+' ('+response.status+'). '+(detail.message||'Check repository write access and retry.'));
    }
    initial=false;
  }
}
