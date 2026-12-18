// Shared image inspector. All source URLs are resolved by the caller from trusted case assets.
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
export function imageViewer({id,title,source,alt,caption,kind='portrait'}){
 const label=kind==='portrait'?'Close portrait':'Close image';
 return `<div class="portrait-overlay dt-image-overlay" data-action="closePortrait" data-id="${esc(id)}" role="presentation"><div class="portrait-dialog dt-image-dialog" role="dialog" aria-modal="true" aria-labelledby="portraitTitle" data-action="portraitNoop"><header class="portrait-dialog-header"><h2 id="portraitTitle">${esc(title)}</h2><button id="closePortrait" type="button" class="portrait-close" data-action="closePortrait" data-id="${esc(id)}" aria-label="${label}">✕ Close</button></header><div class="dt-image-controls" aria-label="Image zoom controls"><button type="button" data-zoom="out" aria-label="Zoom out" disabled>−</button><button type="button" data-zoom="fit">Fit</button><button type="button" data-zoom="in" aria-label="Zoom in" disabled>+</button><output class="dt-image-scale" aria-live="polite">100%</output></div><div class="dt-image-viewport" tabindex="0" aria-label="Image viewing area. Drag to pan when zoomed."><div class="dt-image-stage"><img class="portrait-full" src="${esc(source)}" alt="${esc(alt)}" draggable="false"></div></div><p class="dt-image-status" role="status">Loading image…</p><p class="portrait-caption">${esc(caption)}</p></div></div>`;
}
export function fittedSize(width,height,viewportWidth,viewportHeight,zoom=1){
 if(![width,height,viewportWidth,viewportHeight,zoom].every(x=>Number.isFinite(x)&&x>0))return null;
 const scale=Math.min(viewportWidth/width,viewportHeight/height);return {width:width*scale*zoom,height:height*scale*zoom};
}
export function bindImageViewer(overlay,{win=overlay.ownerDocument.defaultView}={}){
 const vp=overlay.querySelector('.dt-image-viewport'),stage=overlay.querySelector('.dt-image-stage'),img=stage.querySelector('img'),status=overlay.querySelector('.dt-image-status'),scale=overlay.querySelector('.dt-image-scale');
 const minus=overlay.querySelector('[data-zoom=out]'),plus=overlay.querySelector('[data-zoom=in]');
 let zoom=1,ready=false,disposed=false,observer=null,loadTimer=null;const pointers=new Map(),listeners=[];let gesture=null;
 const on=(el,type,fn,options)=>{el.addEventListener(type,fn,options);listeners.push(()=>el.removeEventListener(type,fn,options))};
 function layout(next=zoom,anchor=null){if(!ready||disposed)return;const w=vp.clientWidth,h=vp.clientHeight,oldW=stage.offsetWidth,oldH=stage.offsetHeight;const ax=anchor?.x??w/2,ay=anchor?.y??h/2;const relX=(vp.scrollLeft+ax-Math.max(0,(w-oldW)/2))/Math.max(1,oldW),relY=(vp.scrollTop+ay-Math.max(0,(h-oldH)/2))/Math.max(1,oldH);zoom=Math.max(1,Math.min(5,next));const fit=fittedSize(img.naturalWidth,img.naturalHeight,w,h,zoom);if(!fit)return;
 stage.style.width=`${fit.width}px`;stage.style.height=`${fit.height}px`;scale.textContent=`${Math.round(zoom*100)}%`;minus.disabled=zoom<=1;plus.disabled=zoom>=5;vp.scrollLeft=zoom===1?0:Math.max(0,relX*fit.width-ax+Math.max(0,(w-fit.width)/2));vp.scrollTop=zoom===1?0:Math.max(0,relY*fit.height-ay+Math.max(0,(h-fit.height)/2));}
 function loaded(){if(disposed)return;if(!img.naturalWidth||!img.naturalHeight)return failed();clearTimeout(loadTimer);ready=true;status.textContent='Drag to pan. Pinch or use + / − to zoom.';layout(1);}
 function failed(){if(disposed)return;clearTimeout(loadTimer);ready=false;minus.disabled=plus.disabled=true;status.textContent='Image unavailable. Close to return to the original record.';}
 on(img,'load',loaded);on(img,'error',failed);if(img.complete){if(img.naturalWidth)loaded();else failed()}else loadTimer=setTimeout(failed,15000);
 on(overlay,'click',e=>{const action=e.target.closest('[data-zoom]')?.dataset.zoom;if(!action)return;e.preventDefault();e.stopPropagation();layout(action==='fit'?1:action==='in'?zoom*1.5:zoom/1.5)});
 on(vp,'wheel',e=>{if(!ready||!e.ctrlKey)return;e.preventDefault();const r=vp.getBoundingClientRect();layout(zoom*(e.deltaY<0?1.2:1/1.2),{x:e.clientX-r.left,y:e.clientY-r.top})},{passive:false});
 const pair=()=>{const [a,b]=[...pointers.values()];return b?{distance:Math.hypot(a.x-b.x,a.y-b.y),x:(a.x+b.x)/2,y:(a.y+b.y)/2}:null};
 on(vp,'pointerdown',e=>{if(!ready||e.button>0||pointers.size>=2)return;pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});try{vp.setPointerCapture(e.pointerId)}catch{}const p=pair();gesture=p?{...p,zoom}:null});
 on(vp,'pointermove',e=>{const old=pointers.get(e.pointerId);if(!old)return;const p0=pair();pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});const p=pair();if(p&&gesture?.distance>0){const r=vp.getBoundingClientRect();layout(gesture.zoom*p.distance/gesture.distance,{x:p.x-r.left,y:p.y-r.top});if(p0){vp.scrollLeft+=p0.x-p.x;vp.scrollTop+=p0.y-p.y}}else if(!p){vp.scrollLeft+=old.x-e.clientX;vp.scrollTop+=old.y-e.clientY}});
 const end=e=>{pointers.delete(e.pointerId);gesture=null};for(const t of ['pointerup','pointercancel','lostpointercapture'])on(vp,t,end);
 if(win?.ResizeObserver){observer=new win.ResizeObserver(()=>layout());observer.observe(vp)}
 return {dispose(){disposed=true;clearTimeout(loadTimer);observer?.disconnect();for(const off of listeners)off();pointers.clear()},get ready(){return ready},get zoom(){return zoom}};
}
