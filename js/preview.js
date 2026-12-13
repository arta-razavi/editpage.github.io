// Executable previews never use the editor's iframe or service-worker URL.
// Only the current page is copied. No session key, request proxy or bridge.
const permissions = ['camera','microphone','geolocation','display-capture','payment',
  'clipboard-read','clipboard-write','usb','serial','hid','fullscreen','publickey-credentials-get']
  .map(name=>name+" 'none'").join('; ');

export function pagesRoot(owner,repo) {
  if(!/^[a-z0-9-]+$/i.test(owner) || !/^[a-z0-9_.-]+$/i.test(repo)) return null;
  const host=owner.toLowerCase()+'.github.io';
  return 'https://'+host+'/'+(repo.toLowerCase()===host?'':encodeURIComponent(repo)+'/');
}

function previewSource(source,root,path) {
  const origin=root && new URL(root).origin;
  // Permit the site's own published modules, styles and assets (including
  // sibling projects on its Pages host). Unpublished previews are inline only.
  const site=origin || '';
  const policy=[
    "default-src 'none'", "object-src 'none'", "frame-src 'none'", "worker-src 'none'",
    "form-action 'none'", "base-uri "+(site || "'none'"),
    "script-src 'unsafe-inline' "+site, "style-src 'unsafe-inline' "+site,
    "img-src data: blob: "+site, "font-src data: "+site, "media-src data: blob: "+site,
    "connect-src "+(site || "'none'")
  ].join('; ');
  // The policy precedes even malformed page markup. Only a validated public
  // Pages URL may be used as a base, never the editor or a token-bearing URL.
  const base=root ? '<base href="'+root+path.split('/').map(encodeURIComponent).join('/')+'">' : '';
  return '<!doctype html><meta charset="utf-8"><meta name="referrer" content="no-referrer">'+
    '<meta http-equiv="Content-Security-Policy" content="'+policy+'">'+base+
    source.replace(/^\s*<!doctype\s+html\s*>/i,'');
}

export function scriptedPreview(canvas) {
  let run;
  function stop() {
    run?.remove();
    run=null;
  }
  function start(source,root,path) {
    stop();
    run=document.createElement('iframe');
    run.id='preview';
    run.title='Interactive preview';
    run.setAttribute('sandbox','allow-scripts');
    run.setAttribute('credentialless','');
    run.referrerPolicy='no-referrer';
    run.allow=permissions;
    run.srcdoc=previewSource(source,root,path);
    canvas.append(run);
  }
  return {start,stop};
}
