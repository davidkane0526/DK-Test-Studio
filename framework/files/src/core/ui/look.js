(()=>{
 'use strict';
 // The appearance a plugin stylesheet may ask for. A plugin writes
 //   --dkds-look:soft line-bottom
 // and Core puts its own colours, lines and type there when the sheet is loaded. The plugin keeps
 // its layout; the values below belong to Core. --dkds-tone is the colour of the data shown.
 const LOOK=Object.freeze({
  'soft':'background:var(--surface-secondary)',
  'plain':'background:var(--surface-primary)',
  'sidebar':'background:var(--surface-sidebar)',
  'hover':'background:var(--surface-hover)',
  'grip':'background:var(--border-strong)',
  'ink':'background:var(--text-primary)',
  'clear':'background:transparent',
  'fill-current':'background:currentColor',
  'icon-current':'background-color:currentColor',
  'tone-fill':'background:var(--dkds-tone)',
  'accent-soft':'background:color-mix(in srgb,var(--accent-primary) 9%,var(--surface-primary))',
  'accent-select':'background:color-mix(in srgb,var(--accent-primary,#3666bf) 16%,transparent)',
  'help-fill':'background:linear-gradient(rgb(180 184 190 / 42%),rgb(180 184 190 / 42%)),var(--surface-primary)',
  'help-blend':'background-blend-mode:multiply',
  'danger-fill':'background:#b42335',
  'danger-fill-hover':'background:#99192a',
  'danger-edge':'border-color:#b42335',
  'danger-edge-hover':'border-color:#99192a',
  'on-fill':'color:#fff',
  'header-tint':'background-image:var(--dkds-unit-header-tint,none)',
  'header-half':'background-color:color-mix(in srgb,var(--dkui-component-panel-header-surface,var(--surface-secondary)) 50%,var(--surface-primary))',
  'no-border':'border:0',
  'line':'border:1px solid color-mix(in srgb,var(--divider-subtle) 55%,var(--border-strong))',
  'line-danger':'border:1px solid var(--danger)',
  'line-bottom':'border-bottom:1px solid color-mix(in srgb,var(--divider-subtle) 55%,var(--border-strong))',
  'line-bottom-faint':'border-bottom:1px solid var(--divider-subtle)',
  'no-line-bottom':'border-bottom:0',
  'line-top':'border-top:1px solid color-mix(in srgb,var(--divider-subtle) 55%,var(--border-strong))',
  'no-line-top':'border-top:0',
  'line-right':'border-right:1px solid color-mix(in srgb,var(--divider-subtle) 55%,var(--border-strong))',
  'line-start':'border-inline-start:1px solid color-mix(in srgb,var(--divider-subtle) 55%,var(--border-strong))',
  'no-line-start':'border-inline-start:0',
  'tab-line':'border-bottom:2px solid transparent',
  'tab-line-on':'border-bottom-color:var(--accent-primary)',
  'stroke-top':'border-block-start:2px solid var(--text-primary)',
  'stroke-start':'border-inline-start:2px solid var(--text-primary)',
  'caret-end':'border-inline-end:1.5px solid currentColor',
  'caret-bottom':'border-block-end:1.5px solid currentColor',
  'edge':'border-color:color-mix(in srgb,var(--divider-subtle) 55%,var(--border-strong))',
  'edge-danger':'border-color:var(--danger)',
  'edge-clear':'border-color:transparent',
  'edge-accent':'border-color:color-mix(in srgb,var(--accent-primary) 37%,color-mix(in srgb,var(--divider-subtle) 55%,var(--border-strong)))',
  'outline-danger':'outline:1px solid var(--danger)',
  'no-outline':'outline:0',
  'square':'border-radius:0',
  'radius-3':'border-radius:3px',
  'radius-4':'border-radius:4px',
  'radius-5':'border-radius:5px',
  'round':'border-radius:50%',
  'flat':'box-shadow:none',
  'surface-shadow':'box-shadow:var(--surface-shadow)',
  'header-shadow':'box-shadow:0 2px 5px light-dark(color-mix(in srgb,var(--text-primary) 15%,transparent),rgb(0 0 0 / 35%))',
  'accent-bar':'box-shadow:inset 3px 0 var(--accent-primary,#3666bf)',
  'tone-text-shadow':'text-shadow:0 1px 2px color-mix(in srgb,var(--dkds-tone) 45%,#000)',
  'text':'color:var(--text-primary)',
  'text-muted':'color:var(--text-secondary)',
  'text-danger':'color:var(--danger)',
  'text-accent':'color:var(--accent-primary)',
  'text-accent-deep':'color:color-mix(in srgb,var(--accent-primary) 60%,var(--text-primary))',
  'text-clear':'color:transparent',
  'tone-text':'color:color-mix(in srgb,var(--dkds-tone) 55%,var(--text-primary))',
  'no-text':'font-size:0',
  'help-font':'font:700 9px/1 system-ui,sans-serif',
  'font-symbol':'font-family:system-ui,sans-serif',
  'font-inherit':'font-family:inherit',
  'weight-600':'font-weight:600',
  'weight-650':'font-weight:650',
  'spaced':'letter-spacing:.055em',
  'size-11':'font-size:11px',
  'size-12':'font-size:12px',
  'size-13':'font-size:13px',
  'size-14':'font-size:14px',
  'size-15':'font-size:15px',
  'size-16':'font-size:16px',
  'size-24':'font-size:24px'
 });
 function expand(css){
  return String(css).replace(/--dkds-look:([^;}]*)/g,(_,names)=>names.trim().split(/\s+/).map(name=>{
   if(!Object.hasOwn(LOOK,name))throw Error('Unknown look: '+name);
   return LOOK[name];
  }).join(';'));
 }
 const api=Object.freeze({expand,names:Object.freeze(Object.keys(LOOK))});
 if(typeof window!=='undefined')window.DKDSLook=api;
 if(typeof module!=='undefined'&&module.exports)module.exports=api;
})();
