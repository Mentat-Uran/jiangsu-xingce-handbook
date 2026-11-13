const { chromium } = require(process.env.STUDY_PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs');
(async () => {
 const browser = await chromium.launch({executablePath: process.env.STUDY_CHROMIUM_EXECUTABLE});
 try {
  const page = await browser.newPage();
  await page.evaluate(() => { window.MathJax = {startup:{typeset:false}, options:{enableMenu:false}}; });
  await page.addScriptTag({path: process.argv[2]});
  await page.evaluate(() => MathJax.startup.promise);
  const expressions = JSON.parse(fs.readFileSync(0,'utf8'));
  const out = await page.evaluate(expressions => expressions.map(([tex, display]) => {
   const core = MathJax._.core.MathItem.STATE;
   const tree = MathJax.startup.document.convert(tex, {display, end: core.CONVERT});
   const mml = MathJax.startup.toMML(tree);
   if (mml.includes('<merror')) throw new Error(tex + '\n' + mml);
   return mml;
  }), expressions);
  process.stdout.write(JSON.stringify(out));
 } finally { await browser.close(); }
})().catch(e => {console.error(e); process.exitCode=1;});
