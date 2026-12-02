'use strict';
// Faults of the shared host: status polling, LAN web paths, toolbar overflow, narrow web header.
const fs=require('node:fs'),path=require('node:path');
function hookShell(root,replaceExact){
 // R-20261201-013: the native status bar only read the LAN web state at mount
 // and on resume, so stopping the service from the WebView panel left it
 // showing 「已开启」. Poll the cheap native status while the app is open.
 if(fs.existsSync(path.join(root,'mobile/src/services/useWebServiceController.ts'))){
  replaceExact('mobile/src/services/useWebServiceController.ts',
   '  useEffect(() => { void refresh(); }, [refresh]);',
   '  useEffect(() => { void refresh(); const timer = setInterval(() => { void refresh(); }, 2000); return () => clearInterval(timer); }, [refresh]);');
 }
 // The LAN browser loads the Core renderer at /app/. Its SDK scripts and
 // brand image resolve against the origin, outside the /app/ static tree.
 if(fs.existsSync(path.join(root,'desktop/lan-web-server.js'))){
  replaceExact('desktop/lan-web-server.js',
   "    if (clean === '/app' || clean === '/app/') return path.join(this.root, 'src', 'index.html');",
   [ "    if (clean === '/app/') return path.join(this.root, 'src', 'index.html');",
     "    if (['/assets/dkds-icon.png', '/sdk/platform-presentation-contract.js',",
     "      '/sdk/theme-contract.js', '/sdk/theme-coverage-contract.js'].includes(clean))",
     "      return path.join(this.root, clean.slice(1));" ].join('\n'));
  replaceExact('desktop/lan-web-server.js',
   '    const filePath = this.safeStaticPath(u.pathname);',
   [ "    if (u.pathname === '/app') {",
     "      res.writeHead(302, { Location:'/app/' + u.search, 'Cache-Control':'no-store' });",
     "      res.end();",
     "      return;",
     "    }",
     '    const filePath = this.safeStaticPath(u.pathname);' ].join('\n'));
 }
 // The context overflow stores moved primary buttons. Clear the old projection
 // before rebuilding navigation, while keeping the scoped toolbar commands.
 const desktopNavigation='src/core/ui/modules/presentation/desktop-shell.js';
 if(fs.existsSync(path.join(root,desktopNavigation))){
  replaceExact(desktopNavigation,
   '    primary?.replaceChildren();secondary.replaceChildren();overflow?.replaceChildren();',
   [ '    primary?.replaceChildren();secondary.replaceChildren();overflow?.replaceChildren();',
     `    document.querySelector('#contextOverflowMenu')?.querySelectorAll(':scope > .activity-tab[data-dkds-context-overflow-activity="1"]')`,
     '      .forEach(node=>node.remove());' ].join('\n'));
 }
 // The Web host must leave room for the Core context overflow control.
 // Native mobile already projects these actions into its own header.
 const webShellStyles=path.join(root,'src/styles/structure/schema-and-plugin-ui.css');
 if(fs.existsSync(webShellStyles))fs.appendFileSync(webShellStyles,`
@media (max-width:760px){
 html[data-dkds-host="web"] .topbar-primary{height:auto;min-height:0}
 html[data-dkds-host="web"] .topbar-primary{flex-wrap:wrap;gap:4px;padding:4px 5px}
 html[data-dkds-host="web"] .topbar-primary>.brand{display:none}
 html[data-dkds-host="web"] .topbar-primary>.global-commandbar{order:1}
 html[data-dkds-host="web"] .topbar-primary>.system-commandbar{order:2}
 html[data-dkds-host="web"] .topbar-primary>.workspace-commandbar{order:3;flex:1 1 100%}
 html[data-dkds-host="web"] .topbar-primary :is(.global-commandbar,.system-commandbar) .toolbar-btn{
  --dkds-command-padding-inline:5px;font-size:11px;min-width:0
 }
 html[data-dkds-host="web"] .topbar-primary #editMenuBtn{min-width:0}
}
`,'utf8');
 const navStyles=path.join(root,'src/styles/structure/shell-navigation.css');
 if(fs.existsSync(navStyles))fs.appendFileSync(navStyles,`
@media (max-width:760px){
 html[data-dkds-host="web"] .topbar{height:auto;min-height:0}
 html[data-dkds-host="web"] .context-commandbar{padding-left:0}
}
`,'utf8');
}
module.exports={hookShell};
