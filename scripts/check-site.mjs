import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {fileURLToPath} from 'node:url';
const root=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const config=JSON.parse(fs.readFileSync(path.join(root,'site.config.json'),'utf8'));
const source=fs.readFileSync(path.join(root,'i18n.js'),'utf8'),ctx={};
const documentHTML=p=>fs.readFileSync(p,'utf8').replace(/<!-- INLINE-JS:START -->[\s\S]*?<!-- INLINE-JS:END -->/g,'');
const escapeHTML=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const downloadHref=escapeHTML(new URL(config.downloadUrl).href);
const downloadLabel=escapeHTML(`${config.downloadVersion.trim()} · ${Math.round(config.downloadSizeBytes/1_000_000)} MB`);
const googleTag='<script async src="https://www.googletagmanager.com/gtm.js?id=GTM-P2BVRCM9"></script>';
function checkGoogleTag(html){
 assert.ok(html.includes(`<head>\n  ${googleTag}`));
 assert.deepEqual(html.match(/<script[^>]+src=[^>]*><\/script>/g),[googleTag]);
 assert.equal(html.split("gtag('js', new Date());").length,2);
}
function checkDownloads(html,file){
 const links=[...html.matchAll(/<a\b[^>]*\bdata-download-link="[^"]*"[^>]*>/g)];
 assert.equal(links.length,3,`${file}: expected three static download links`);
 for(const [tag] of links)assert.equal(tag.match(/\bhref="([^"]*)"/)?.[1],downloadHref,`${file}: inconsistent download URL`);
 assert.ok(html.includes(`<p class="download-version">${downloadLabel}</p>`),`${file}: inconsistent download label`);
}
vm.runInNewContext(source.split('const languageAliases')[0].replace('const messages =','messages ='),ctx);
for(const language of config.languages){
 assert.deepEqual(Object.keys(ctx.messages[language]).sort(),Object.keys(ctx.messages[config.defaultLanguage]).sort());
 const html=documentHTML(path.join(root,language.toLowerCase(),'index.html'));
 assert.ok(html.includes(`<html lang="${language}"`));
 assert.ok(html.includes(ctx.messages[language].productDefinition));
 assert.ok(html.includes(ctx.messages[language].seoDescription));
 assert.ok(html.includes(`href="${config.baseUrl}${language.toLowerCase()}/"`));
 assert.equal((html.match(/rel="canonical"/g)||[]).length,1);
 assert.equal((html.match(/id="site-schema"/g)||[]).length,1);
 const schema=JSON.parse(html.match(/<script type="application\/ld\+json" id="site-schema">([\s\S]*?)<\/script>/)[1]);
 assert.equal(schema['@graph'][1].operatingSystem,'macOS');
 assert.equal(schema['@graph'][1].inLanguage,language);
 assert.ok(!schema['@graph'][1].aggregateRating);
 for(const match of html.matchAll(/(?:src|href)="(\/(?!\/)[^"#]*)"/g)){
  const relative=match[1].split(/[?#]/)[0];
  const file=path.join(root,relative.endsWith('/')?relative+'index.html':relative);
  assert.ok(fs.existsSync(file),`${language}: missing ${relative}`);
 }
 for(const other of config.languages)assert.ok(html.includes(`hreflang="${other}"`));
 for(const match of html.matchAll(/<img[^>]*data-screenshot[^>]*>/g)){
  const tag=match[0],src=tag.match(/src="([^"]+)"/)[1];
  const data=fs.readFileSync(path.join(root,src.split('?')[0]));
  assert.equal(Number(tag.match(/width="(\d+)"/)[1]),data.readUInt32BE(16));
  assert.equal(Number(tag.match(/height="(\d+)"/)[1]),data.readUInt32BE(20));
  assert.ok(tag.includes('data-dimensions='));
 }
 assert.ok(html.includes('class="site-footer"'));
 assert.ok(!html.includes('class="footer-information shell"'));
 assert.equal((html.match(/<h1\b/g)||[]).length,1);
}
// Exercise URL selection including legacy query links without a browser.
const routing=source.slice(source.indexOf('const languageAliases'),source.indexOf('const screenshotLabels'));
for(const [href,expected]of [
 ['https://vostlinx.dekuan.org/en-us/','en-US'],
 ['https://vostlinx.dekuan.org/ja-jp/','ja-JP'],
 ['https://vostlinx.dekuan.org/?lang=ja','ja-JP'],
 ['https://vostlinx.dekuan.org/es/','es'],
 ['https://vostlinx.dekuan.org/?lang=es-ES','es'],
 ['https://vostlinx.dekuan.org/?lang=es-419','es'],
 ['https://vostlinx.dekuan.org/fr/','fr'],
 ['https://vostlinx.dekuan.org/?lang=fr-CA','fr'],
 ['https://vostlinx.dekuan.org/de/','de'],
 ['https://vostlinx.dekuan.org/?lang=de-AT','de'],
 ['https://vostlinx.dekuan.org/pt/','pt-PT'],
 ['https://vostlinx.dekuan.org/pt-pt/','pt-PT'],
 ['https://vostlinx.dekuan.org/pt-br/','pt-BR'],
 ['https://vostlinx.dekuan.org/it/','it'],
 ['https://vostlinx.dekuan.org/ru/','ru'],
 ['https://vostlinx.dekuan.org/?lang=ru-RU','ru'],
 ['https://vostlinx.dekuan.org/tr/','tr'],
 ['https://vostlinx.dekuan.org/?lang=tr-TR','tr'],
 ['https://vostlinx.dekuan.org/ko/','ko'],
 ['https://vostlinx.dekuan.org/?lang=ko-KR','ko'],
 ['https://vostlinx.dekuan.org/?lang=it-IT','it'],
 ['https://vostlinx.dekuan.org/?lang=pt-BR','pt-BR'],
 ['https://vostlinx.dekuan.org/?lang=pt-PT','pt-PT'],
 ['https://vostlinx.dekuan.org/zh-hant-tw/','zh-Hant-TW'],
 ['https://vostlinx.dekuan.org/','zh-Hans-CN'],
 ['https://vostlinx.dekuan.org/?lang=zh-TW','zh-Hant-TW']]){
 const context={URL,location:{href},document:{documentElement:{lang:'zh-Hans-CN'},body:{dataset:{}}}};
 vm.createContext(context);vm.runInContext(routing,context);
 assert.equal(context.languageFromURL(),expected);
 assert.equal(context.languagePath(expected),`/${expected.toLowerCase()}/`);
}
for(const page of ['','faq','privacy','support','about','accessibility','404']){
 const html=documentHTML(path.join(root,'pt',page,'index.html'));
 const target=`/pt-pt/${page ? page+'/' : ''}`;
 assert.ok(html.includes(`rel="canonical" href="${config.baseUrl.slice(0,-1)}${target}"`));
 assert.ok(html.includes(`location.replace(${JSON.stringify(target)} + location.search + location.hash)`));
}
console.log(`PASS: ${config.languages.length} crawlable static pages, shared assets, metadata, structured data and legacy/new language routing.`);

for(const language of config.languages)for(const page of ['faq','privacy','support','about','accessibility']){
 const html=documentHTML(path.join(root,language.toLowerCase(),page,'index.html'));
 assert.ok(html.includes(`data-page="${page}"`));
 assert.ok(html.includes(`href="${config.baseUrl}${language.toLowerCase()}/${page}/"`));
 assert.equal((html.match(/<h1\b/g)||[]).length,1);
 assert.ok(!html.includes('class="hero-shot"'));
 for(const match of html.matchAll(/(?:src|href)="(\/(?!\/)[^"#]*)"/g)){
  const relative=match[1].split(/[?#]/)[0];
  assert.ok(fs.existsSync(path.join(root,relative.endsWith('/')?relative+'index.html':relative)),relative);
 }
}
console.log(`PASS: ${5 * config.languages.length} information pages, localized footer links, canonical URLs and shared assets.`);

for(const language of config.languages)for(const page of ['', 'faq','privacy','support','about','accessibility','404']){
 const file=path.join(root,language.toLowerCase(),page,'index.html'),raw=fs.readFileSync(file,'utf8'),html=documentHTML(file);
 checkGoogleTag(html);
 checkDownloads(html,file);
 assert.ok(!/<link[^>]+rel="stylesheet"/.test(html));
 assert.equal((html.match(/<style id="site-styles">/g)||[]).length,1);
 const code=raw.match(/<script id="site-runtime">([\s\S]*?)<\/script>/)[1];new vm.Script(code);
 const expected=page==='404'?ctx.messages[language].error404Body:page?ctx.messages[language][page+'Description']:ctx.messages[language].seoDescription;
 assert.ok(html.includes(`<meta name="description" content="${expected}">`));
 if(page==='404')assert.ok(html.includes('noindex, follow'));
 for(const match of html.matchAll(/<source[^>]+srcset="([^"]+)"/g))for(const candidate of match[1].split(', '))assert.ok(fs.existsSync(path.join(root,candidate.split(' ')[0])));
}
for(const page of ['index.html','404.html']){
 const html=documentHTML(path.join(root,page));
 checkGoogleTag(html);
 checkDownloads(html,page);
}
assert.ok(!fs.readFileSync(path.join(root,'sitemap.xml'),'utf8').includes('/404/'));
console.log(`PASS: Google Tag Manager on all ${7 * config.languages.length + 2} pages; inline JS syntax, unique descriptions, responsive images and noindex 404.`);

// Product positioning must reach metadata, structured data and the optional AI guide.
const aiGuide=fs.readFileSync(path.join(root,'llms.txt'),'utf8');
for(const language of config.languages){
 const copy=ctx.messages[language],locale=language.toLowerCase();
 const html=documentHTML(path.join(root,locale,'index.html'));
 const schema=JSON.parse(html.match(/<script type="application\/ld\+json" id="site-schema">([\s\S]*?)<\/script>/)[1]);
 assert.ok(html.includes(`<title>${escapeHTML(copy.seoTitle)}</title>`));
 for(const attribute of ['name="description"','property="og:description"','name="twitter:description"']){
  assert.ok(html.includes(`${attribute} content="${escapeHTML(copy.seoDescription)}"`),`${language}: stale metadata ${attribute}`);
 }
 assert.equal(schema['@graph'][1].description,copy.seoDescription);
 assert.ok(schema['@graph'][1].featureList.includes(copy.relayBody));
 const faq=documentHTML(path.join(root,locale,'faq/index.html'));
 for(const key of ['faqRelayQ','faqRelayA','faqDocumentQ','faqDocumentA']) assert.ok(faq.includes(copy[key]),`${language}: missing ${key}`);
 for(const key of ['tagline','productDefinition','relayBody','faqRelayA','faqDocumentA'])assert.ok(aiGuide.includes(copy[key]),`${language}: stale AI guide ${key}`);
 assert.ok(aiGuide.includes(`${config.baseUrl}${locale}/`));
}
const robots=fs.readFileSync(path.join(root,'robots.txt'),'utf8');
assert.ok(robots.includes('User-agent: *\nAllow: /'));
assert.ok(robots.includes(`Sitemap: ${config.baseUrl}sitemap.xml`));
console.log('PASS: current positioning in multilingual search/social metadata, structured features, FAQ and generated llms.txt; crawling allowed.');

// Initial HTML must reserve translated intro heights before delayed JS executes.
for(const language of config.languages){
 const html=documentHTML(path.join(root,language.toLowerCase(),'index.html'));
 assert.equal((html.match(/class="intro-title intro-measure"/g)||[]).length,config.languages.length);
 assert.equal((html.match(/ intro-measure"/g)||[]).length,3 * config.languages.length);
 assert.ok(html.indexOf('<!-- INTRO-MEASURE:START -->') < html.indexOf('class="hero-shot"'));
}
assert.ok(!source.includes('reserveIntroSpace();'));
console.log('PASS: translated intro heights reserved in initial HTML without runtime layout insertion.');

// Accessibility support must be discoverable and consistent in every locale.
const sitemapText=fs.readFileSync(path.join(root,'sitemap.xml'),'utf8');
for(const language of config.languages){
 const copy=ctx.messages[language],locale=language.toLowerCase();
 const home=documentHTML(path.join(root,locale,'index.html'));
 const guide=documentHTML(path.join(root,locale,'accessibility/index.html'));
 const schema=JSON.parse(home.match(/<script type="application\/ld\+json" id="site-schema">([\s\S]*?)<\/script>/)[1]);
 assert.equal(schema['@graph'][1].accessibilitySummary,copy.accessibilitySummary);
 assert.ok(home.includes(`data-page-link="accessibility"`));
 for(const key of ['pageAccessibilityTitle','a11yScopeBody','a11yEnableBody','a11yLanguageBody','a11yStep1','a11yStep2','a11yStep3'])assert.ok(guide.includes(escapeHTML(copy[key])),`${language}: missing ${key}`);
 assert.ok(sitemapText.includes(`<loc>${config.baseUrl}${locale}/accessibility/</loc>`));
 assert.ok(aiGuide.includes(`${config.baseUrl}${locale}/accessibility/`));
 assert.ok(aiGuide.includes(copy.accessibilitySummary));
 assert.ok(!guide.includes('undefined'));
}
console.log('PASS: localized accessibility guides, homepage/footer links, software summaries, sitemap and llms.txt.');
