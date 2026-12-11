#!/usr/bin/env node
// Generate crawlable language pages from index.html and the shared message catalog.
// No dependencies; all output is committed and GitHub Pages serves it directly.
import fs from 'node:fs';
import {generatePad} from './generate-pad.mjs';
import path from 'node:path';
import vm from 'node:vm';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const config=JSON.parse(fs.readFileSync(path.join(root,'site.config.json'),'utf8'));
const origin=new URL(config.baseUrl);
if(origin.protocol!=='https:' || origin.pathname!=='/' || origin.search || origin.hash) throw Error('baseUrl must be an HTTPS site origin ending in /.');
const downloadUrl=new URL(config.downloadUrl);
if(downloadUrl.protocol!=='https:' || downloadUrl.username || downloadUrl.password) throw Error('downloadUrl must be a public HTTPS URL.');
if(typeof config.downloadVersion!=='string' || !config.downloadVersion.trim()) throw Error('downloadVersion must be a nonempty string.');
if(!Number.isSafeInteger(config.downloadSizeBytes) || config.downloadSizeBytes<=0) throw Error('downloadSizeBytes must be a positive integer.');
const downloadLabel=`${config.downloadVersion.trim()} · ${Math.round(config.downloadSizeBytes/1_000_000)} MB`;
const context={};
vm.runInNewContext(fs.readFileSync(path.join(root,'i18n.js'),'utf8').split('const languageAliases')[0].replace('const messages =','messages ='),context);
const messages=context.messages;
function writeFile(file,content){
 if(!fs.existsSync(file)||fs.readFileSync(file,'utf8')!==content)fs.writeFileSync(file,content);
}
const source=fs.readFileSync(path.join(root,'index.html'),'utf8')
 .replace(/<!-- INTRO-MEASURE:START -->[\s\S]*?<!-- INTRO-MEASURE:END -->/g,'')
 .replace(/<!-- INLINE-CSS:START -->[\s\S]*?<!-- INLINE-CSS:END -->\s*/g,'')
 .replace(/<!-- INLINE-JS:START -->[\s\S]*?<!-- INLINE-JS:END -->\s*/g,'')
 .replace(/<link[^>]+rel="stylesheet"[^>]*>\s*/g,'')
 .replace(/<script[^>]+src="\/?(?:app|i18n)\.js"[^>]*><\/script>\s*/g,'')
 .replace(/<picture class="responsive-shot"[^>]*>|<source type="image\/webp"[^>]*>|<\/picture>/g,'');
execFileSync(process.execPath,[path.join(root,'scripts/prepare-images.mjs')],{stdio:'inherit'});
const images=JSON.parse(fs.readFileSync(path.join(root,'assets/image-manifest.json'),'utf8'));
const css=fs.readFileSync(path.join(root,'style.css'),'utf8');
const javascript=['app.js','i18n.js'].map(name=>fs.readFileSync(path.join(root,name),'utf8').replace(/<\/script/gi,'<\\/script')).join('\n');
const escape=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const url=p=>new URL(p,origin).href;
const languagePath=(l,page="")=>`/${l.toLowerCase()}/${page ? page+"/" : ""}`;
const labels={link:'heroImageLabel',groups:'groupsCaption',pdf:'pdfCaption',files:'filesCaption',reading:'readingCaption',search:'searchCaption',mcp:'mcpCaption','ai-relay':'relayCaption',import:'importCaption',sharing:'sharingCaption',recipient:'recipientCaption',backup:'backupCaption'};
const names={'zh-Hans-CN':'简体中文','zh-Hant-TW':'繁體中文','en-US':'English','ja-JP':'日本語',es:'Español',fr:'Français',de:'Deutsch','pt-PT':'Português·PT','pt-BR':'Português·BR',it:'Italiano',ru:'Русский',tr:'Türkçe',ko:'한국어'};
const openGraphLocales={'en-US':'en_US','zh-Hans-CN':'zh_CN','zh-Hant-TW':'zh_TW','ja-JP':'ja_JP',es:'es_ES',fr:'fr_FR',de:'de_DE','pt-PT':'pt_PT','pt-BR':'pt_BR',it:'it_IT',ru:'ru_RU',tr:'tr_TR',ko:'ko_KR'};
const socialImages=Object.fromEntries(config.languages.map(language=>[language,images[language].link.src]));
function imageDimensions(name){
 return Object.fromEntries(config.languages.map(language=>{
  const data=fs.readFileSync(path.join(root,'assets',language.toLowerCase(),name+'.png'));
  if(data.subarray(1,4).toString()!=='PNG')throw Error('Expected PNG: '+name);
  return [language,[data.readUInt32BE(16),data.readUInt32BE(20)]];
 }));
}
function renderImage(tag,name,language,copy){
 const dimensions=imageDimensions(name),resources=Object.fromEntries(config.languages.map(l=>[l,images[l][name]]));
 for(const l of config.languages){
  const actual=dimensions[l],item=resources[l];
  if(item.width!==actual[0] || item.height!==actual[1])throw Error('Run prepare-images.mjs after replacing screenshots.');
 }
 const item=resources[language],sizes=name==='link'?'(max-width: 700px) calc(100vw - 56px), (max-width: 1000px) calc(100vw - 96px), (max-width: 1500px) calc(100vw - 160px), 1320px'
  :(name==='search'||name==='ai-relay')?'(max-width: 700px) calc(100vw - 72px), 760px':'(max-width: 700px) calc(100vw - 72px), (max-width: 1000px) 50vw, 620px';
 const img=tag.replace(/src="[^"]+"/,`src="${item.src}"`)
  .replace(/alt="[^"]*"/,`alt="${escape(copy[labels[name]])}"`)
  .replace(/width="[^"]*"/,`width="${item.width}"`).replace(/height="[^"]*"/,`height="${item.height}"`)
  .replace(/ data-(?:dimensions|resources)="[^"]*"/g,'')
  .replace(/>$/,` data-dimensions="${escape(JSON.stringify(dimensions))}" data-resources="${escape(JSON.stringify(resources))}">`);
 return `<picture class="responsive-shot" data-loading="true"><source type="image/webp" srcset="${item.srcset}" sizes="${sizes}">${img}</picture>`;
}
const pages=['','faq','privacy','support','about','accessibility','404'];
const pageKeys={faq:'pageFaqTitle',privacy:'pagePrivacyTitle',support:'pageSupportTitle',about:'pageAboutTitle',accessibility:'pageAccessibilityTitle','404':'page404Title'};
function information(copy,page){
 const p=key=>`<p data-i18n="${key}">${escape(copy[key])}</p>`;
 const pair=key=>`<h2 data-i18n="${key}Q">${escape(copy[key+'Q'])}</h2>`+p(key+'A');
 const contact='<p><a href="mailto:vostlinx@icloud.com">vostlinx@icloud.com</a></p>';
 const privacy=()=>`<p class="policy-updated"><time datetime="2026-11-30" data-i18n="policyUpdated">${escape(copy.policyUpdated)}</time></p>`
  +p('policyIntro')+['policyCollection','policyLocal','policyPermissions','policyNetwork'].map(pair).join('')
  +p('policyExternalAI')+['policySharing','policyBackup','policyRetention'].map(pair).join('')
  +'<ul class="policy-actions">'+['policyDeleteLocal','policyDeleteBackup','policyDeleteShared']
   .map(key=>`<li data-i18n="${key}">${escape(copy[key])}</li>`).join('')+'</ul>'
  +pair('policyContact')+contact;
 const accessibility=()=>{
  const sections=[['scope','a11yScopeTitle','a11yScopeBody'],['enable','a11yEnableTitle','a11yEnableBody'],['start','a11yStartTitle','a11yModifier'],['languages','a11yLanguageTitle','a11yLanguageBody'],['reading','a11yReadingTitle','a11yReadingBody'],['feedback','a11yFeedbackTitle','a11yFeedbackBody']];
  return p('accessibilityHomeBody')+'<nav class="a11y-toc" aria-label="'+escape(copy.a11yContents)+'" data-i18n-aria="a11yContents"><ul>'+sections.map(([id,key])=>`<li><a href="#${id}" data-i18n="${key}">${escape(copy[key])}</a></li>`).join('')+'</ul></nav>'
   +sections.map(([id,title,body])=>`<section id="${id}"><h2 data-i18n="${title}">${escape(copy[title])}</h2>`+p(body)+(id==='start'?'<ol>'+['a11yStep1','a11yStep2','a11yStep3'].map(key=>`<li data-i18n="${key}">${escape(copy[key])}</li>`).join('')+'</ol>':'')+(id==='feedback'?contact:'')+'</section>').join('')
   +'<p><a href="https://support.apple.com/guide/voiceover/vo4be8816d70/mac" target="_blank" rel="noopener" data-i18n="a11yAppleLink">'+escape(copy.a11yAppleLink)+'</a></p>';
 };
 const body=page==='404' ? p('error404Body') : page==='faq' ? ['faqRelay','faqDocument','faqLocal','faqModels','faqStart','faqSystem','faqShare','faqBackup'].map(pair).join('')+p('backupRoadmap')
  :page==='accessibility' ? accessibility()
  :page==='privacy' ? privacy()
  :page==='support' ? '<section id="contact">'+pair('supportContact')+'<p><span data-i18n="supportEmailLabel">'+escape(copy.supportEmailLabel)+'</span>：<br><a href="mailto:vostlinx@icloud.com">vostlinx@icloud.com</a></p>'+'<p class="support-social"><span data-i18n="supportXLabel">'+escape(copy.supportXLabel)+'</span>：<br><a href="https://x.com/vostlinx" target="_blank" rel="noopener noreferrer">X · @vostlinx</a></p></section>'+pair('supportDownload')+p('supportRecommended')+'<h2 data-i18n="footerLicense">'+escape(copy.footerLicense)+'</h2>'+p('licenseBody')+'<p><a href="https://www.apple.com/legal/internet-services/itunes/dev/stdeula/" data-i18n="licenseLink">'+escape(copy.licenseLink)+'</a></p>'
  :'<h2 data-i18n="aboutTitle">'+escape(copy.aboutTitle)+'</h2>'+p('aboutBody')+p('productDefinition')+'<p class="about-company"><span data-i18n="aboutCompanyPrefix">'+escape(copy.aboutCompanyPrefix)+'</span><a href="https://www.dekuan.org/" target="_blank" rel="noopener noreferrer" data-i18n="footerCompany">'+escape(copy.footerCompany)+'</a><span data-i18n="aboutCompanySuffix">'+escape(copy.aboutCompanySuffix)+'</span></p>';
 return `<main class="information-page shell"><a class="back-home" href="/zh-hans-cn/" data-page-link="" data-i18n="backHome">${escape(copy.backHome)}</a><h1 data-i18n="${pageKeys[page]}">${escape(copy[pageKeys[page]])}</h1><article>${body}</article></main>`;
}
function render(language,page=''){
 const copy=messages[language],canonical=url(languagePath(language,page));
 let template=source;
 if(page)template=template.replace(/<main>[\s\S]*?<\/main>/,information(copy,page)).replace('<body>',`<body data-page="${page}">`);
 let html=template.replace(/<!-- SEO:START -->[\s\S]*?<!-- SEO:END -->\s*/,'')
  .replace(/\s*<title>[\s\S]*?<\/title>/,'')
  .replace(/\s*<meta name="description"[^>]*>/,'')
  .replace(/<html lang="[^"]+"/,`<html lang="${language}"`)
  .replace(/(<([a-z][a-z0-9]*)\b[^>]*\bdata-i18n="([^"]+)"[^>]*>)[\s\S]*?(<\/\2>)/gi,(_,open,tag,key,close)=>{
    if(copy[key]===undefined)throw Error(`Missing ${language}/${key}`);
    return open+(Array.isArray(copy[key])?copy[key]:[copy[key]]).map((line,index)=>key==='heroTitle' && index===1 ? escape(line).replace(/连接|連結|Link|つなぐ|Conéctalos|Reliez-les|Verknüpfen|Ligue-os|Conecte-os|Collegali|Связывайте|bağlayın|연결하세요/,word=>'<span class="hero-link-highlight">'+word+'</span>') : escape(line)).join('<br>')+close;
  })
  .replace(/<[^>]+data-i18n-aria="([^"]+)"[^>]*>/g,(tag,key)=>tag.replace(/aria-label="[^"]*"/,`aria-label="${escape(copy[key])}"`))
  .replace(/(<span id="language-current">)[\s\S]*?(<\/span>)/,`$1${names[language]}$2`)
  .replace(/(<div id="language-menu"[^>]*>)[\s\S]*?(<\/div>)/,(_,open,close)=>open+'\n'+config.languages.map(l=>`<a href="${languagePath(l,page)}" role="menuitemradio" aria-checked="${l===language}" data-language="${l}" lang="${l}" tabindex="-1">${names[l]}</a>`).join('')+'\n'+close)
  .replace(/(<nav class="no-script-languages")[^>]*>[\s\S]*?(<\/nav>)/,(_,open,close)=>open+` aria-label="${escape(copy.languageLabel)}">`+config.languages.map(l=>`<a href="${languagePath(l,page)}" lang="${l}">${names[l]}</a>`).join('')+close)
  .replace(/<a[^>]+data-page-link="([^"]*)"[^>]*>/g,(tag,target)=>tag.replace(/href="[^"]+"/,`href="${languagePath(language,target)}"`))
  .replace(/<a[^>]+data-download-link="[^"]*"[^>]*>/g,tag=>tag.replace(/href="[^"]*"/,()=>`href="${escape(downloadUrl.href)}"`))
  .replace(/(<p class="download-version">)[^<]*(<\/p>)/,(_,open,close)=>open+escape(downloadLabel)+close)
  .replace(/<img[^>]+data-screenshot="([^"]+)"[^>]*>/g,(tag,name)=>renderImage(tag,name,language,copy))
  .replace(/(src|href)="(assets\/[^" ]+|(?:app|i18n)\.js|(?:base|canvas|layout|style)\.css)"/g,'$1="/$2"');
 // Reserve the largest translated text rows before the first paint, not at runtime.
 if(!page){
  const peers=config.languages.flatMap(l=>[
   ['heroTitle','intro-title'],['heroCopy','intro-copy'],['productDefinition','product-definition']
  ].map(([key,cls])=>{
   const value=messages[l][key],lines=Array.isArray(value)?value:[value];
   const text=lines.map((line,index)=>key==='heroTitle' && index===1 ? escape(line).replace(/连接|連結|Link|つなぐ|Conéctalos|Reliez-les|Verknüpfen|Ligue-os|Conecte-os|Collegali|Связывайте|bağlayın|연결하세요/,word=>'<span class="hero-link-highlight">'+word+'</span>') : escape(line)).join('<br>');
   return `<div class="${cls} intro-measure" lang="${l}" aria-hidden="true" inert>${text}</div>`;
  })).join('');
  html=html.replace(/(<section\b[^>]*class="intro[^" ]*[^"]*"[^>]*>)([\s\S]*?)(<\/section>)/,(_,open,content,close)=>open+content+'<!-- INTRO-MEASURE:START -->'+peers+'<!-- INTRO-MEASURE:END -->'+close);
 }
 const title=page ? copy[pageKeys[page]]+" | Vostlinx" : copy.seoTitle,description=page==='404'?copy.error404Body:page?copy[page+'Description']:copy.seoDescription,image=url(images[language].link.src);
 const schema={'@context':'https://schema.org','@graph':[
  {'@type':'WebSite','@id':url('/#website'),name:'Vostlinx',url:url(languagePath(language)),inLanguage:language},
  {'@type':'SoftwareApplication','@id':url('/#software'),name:'Vostlinx',url:canonical,operatingSystem:'macOS',applicationCategory:'UtilitiesApplication',description,inLanguage:language,screenshot:image,accessibilitySummary:copy.accessibilitySummary,featureList:['relayBody','mcpBody','groupsBody','searchBody','pdfBody','readingBody','filesBody','backupBody'].map(key=>Array.isArray(copy[key])?copy[key].join(' '):copy[key])}
 ]};
 if(page) schema['@graph'][1]={'@type':'WebPage','@id':canonical+'#page',name:copy[pageKeys[page]],url:canonical,inLanguage:language,description};
 const meta=[`<title>${escape(title)}</title>`,`<meta name="description" content="${escape(description)}">`,`<meta name="robots" content="${page==='404'?'noindex, follow':'index, follow'}">`,`<link rel="canonical" href="${canonical}">`,
 ...config.languages.map(l=>`<link rel="alternate" hreflang="${l}" href="${url(languagePath(l,page))}">`),`<link rel="alternate" hreflang="x-default" href="${page ? url(languagePath(config.defaultLanguage,page)) : url('/')}">`,
 ...Object.entries({'og:type':'website','og:site_name':'Vostlinx','og:title':title,'og:description':description,'og:url':canonical,'og:locale':openGraphLocales[language]}).map(([property,content])=>`<meta property="${property}" content="${escape(content)}">`),
 `<meta property="og:image" content="${escape(image)}" data-screenshot-resources="${escape(JSON.stringify(socialImages))}">`,
 ...Object.entries({'twitter:card':'summary_large_image','twitter:title':title,'twitter:description':description,'twitter:image':image}).map(([name,content])=>`<meta name="${name}" content="${escape(content)}">`),
 `<script type="application/ld+json" id="site-schema">${JSON.stringify(schema).replaceAll('<','\\u003c')}</script>`];
 html=html.replace('</head>',`<!-- INLINE-CSS:START -->\n<style id="site-styles">${css}</style>\n<noscript><style>.responsive-shot[data-loading]::before,.responsive-shot[data-loading]::after{display:none}.responsive-shot[data-loading] img{opacity:1}</style></noscript>\n<!-- INLINE-CSS:END -->\n</head>`).replace('</body>',`<!-- INLINE-JS:START -->\n<script id="site-runtime">${javascript}</script>\n<!-- INLINE-JS:END -->\n</body>`);
 return html.replace('</head>',`<!-- SEO:START -->\n  ${meta.join('\n  ')}\n  <!-- SEO:END -->\n</head>`);
}
for(const page of pages)for(const language of config.languages){
 const dir=path.join(root,language.toLowerCase(),page);fs.mkdirSync(dir,{recursive:true});writeFile(path.join(dir,'index.html'),render(language,page));
}
for(const page of pages){
 const target=languagePath('pt-PT',page);
 const dir=path.join(root,'pt',page);
 fs.mkdirSync(dir,{recursive:true});
 writeFile(path.join(dir,'index.html'),`<!doctype html>
<html lang="pt-PT">
<meta charset="utf-8">
<title>Vostlinx — Português (Portugal)</title>
<link rel="canonical" href="${url(target)}">
<meta http-equiv="refresh" content="0; url=${target}">
<script>location.replace(${JSON.stringify(target)} + location.search + location.hash);</script>
<a href="${target}">Continuar para Vostlinx em português</a>
</html>
`);
}
writeFile(path.join(root,'index.html'),render(config.defaultLanguage));
writeFile(path.join(root,'404.html'),render(config.defaultLanguage,'404'));
const sitemap=`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${pages.filter(page=>page!=='404').flatMap(page=>config.languages.map(l=>`  <url>\n    <loc>${url(languagePath(l,page))}</loc>\n${config.languages.map(other=>`    <xhtml:link rel="alternate" hreflang="${other}" href="${url(languagePath(other,page))}"/>`).join('\n')}\n  </url>`)).join('\n')}\n</urlset>\n`;
fs.writeFileSync(path.join(root,'sitemap.xml'),sitemap);
fs.writeFileSync(path.join(root,'robots.txt'),`User-agent: *\nAllow: /\n\nSitemap: ${url('/sitemap.xml')}\n`);
console.log(`Generated inline HTML for ${pages.length * config.languages.length} localized pages + root + 404, sitemap.xml and robots.txt.`);

const aiGuide=['# Vostlinx','', '> '+messages['en-US'].seoDescription,'',
 'Official website: '+url('/'),'',
 '## Language pages',...config.languages.map(l=>`- [${names[l]}](${url(languagePath(l))}): ${messages[l].seoDescription}`),''];
for(const language of config.languages){
 const copy=messages[language];
 aiGuide.push(`## ${names[language]}`, '', copy.tagline, '', copy.productDefinition, '',
 `### ${copy.relayKicker}`,copy.relayBody, '', copy.faqRelayA, '',
 `### ${copy.mcpKicker}`,...(Array.isArray(copy.mcpBody)?copy.mcpBody:[copy.mcpBody]),'',copy.faqDocumentA,'',
 `### ${copy.accessibilityLabel}`,copy.accessibilitySummary,'',`### ${copy.footerMore}`,
 ...['faq','about','privacy','support','accessibility'].map(page=>`- [${copy[pageKeys[page]]}](${url(languagePath(language,page))})`),'');
}
writeFile(path.join(root,'llms.txt'),aiGuide.join('\n')+'\n');

// Use the actual release timestamp only when the update feed matches this download.
const releaseFeedPath=path.join(root,'update.json');
const releaseFeed=fs.existsSync(releaseFeedPath)?JSON.parse(fs.readFileSync(releaseFeedPath,'utf8')):null;
const releaseDate=config.pad?.releaseDate??(releaseFeed?.url===config.downloadUrl&&Number.isFinite(releaseFeed.timestamp)?new Date(releaseFeed.timestamp*1000).toISOString():'');
writeFile(path.join(root,'pad.xml'),generatePad(config,messages['en-US'],images['en-US'].link.src,releaseDate));
console.log('Generated pad.xml from the current download configuration and English product copy.');
