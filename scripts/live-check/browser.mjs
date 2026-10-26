import { spawn } from 'node:child_process';
import { chromium } from '../../web/admin-ui/node_modules/playwright-core/index.mjs';
const browser = await chromium.launch({headless:true,args:['--no-sandbox']});
const page = await browser.newPage();
let accessToken;
let originalVersion;
let published = false;
let publishedVersion;
const api = process.env.EDGE_API_URL;
async function request(path,method='GET',body,revision){
 // Runs inside the page so the browser enforces CORS exactly as for a real operator.
 return page.evaluate(async ({url,method,token,body,revision})=>{
  const response=await fetch(url,{method,headers:{authorization:`Bearer ${token}`,'content-type':'application/json',...(revision?{'if-match':String(revision)}:{})},...(body?{body:JSON.stringify(body)}:{})});
  return {status:response.status,data:await response.json()};
 },{url:api+path,method,token:accessToken,body,revision});
}
function assert(ok,name){if(!ok)throw new Error(name);console.log(`PASS ${name}`)}
try{
 page.on('response',async response=>{if(response.url().includes('/oauth2/token')&&response.status()===200){const json=await response.json();accessToken=json.access_token;}});
 await page.goto(process.env.EDGE_UI_URL,{waitUntil:'networkidle'});
 await page.getByRole('button',{name:'Iniciar sesión',exact:true}).click();
 await page.locator('input[name="username"]:visible').fill(process.env.EDGE_TEST_USER);
 await page.locator('input[name="password"]:visible').fill(process.env.EDGE_TEST_PASSWORD);
 await page.locator('input[name="signInSubmitButton"]:visible, button[type="submit"]:visible').first().click();
 await page.waitForURL('**/rules',{timeout:45000});
 await page.waitForTimeout(1000);
 assert(Boolean(accessToken),'Cognito Hosted UI + PKCE returns access token');
 await page.waitForLoadState('networkidle');await page.waitForTimeout(2000);
 assert(await page.getByText('No se pudo cargar la información').count()===0,'rules screen loads data from Admin API in the browser');
 const draft=await request('/v1/draft');assert(draft.status===200,'authenticated draft loads');
 if(process.env.EDGE_TEST_ROLE==='viewer'){
  const denied=await request('/v1/draft/global','PUT',draft.data.config.global,draft.data.revision);
  assert(denied.status===403,'viewer cannot mutate');
 }else{
  const simulated=await request('/v1/simulate','POST',{ip:'192.0.2.1',method:'GET',path:'/products',headers:{},target:'active'});
  assert(simulated.status===200&&simulated.data.status_code===200,'simulator evaluates real config');
  const invalid=structuredClone(draft.data.config.global);invalid.ip={mode:'denylist',allow:[],deny:['bad-cidr']};
  const rejected=await request('/v1/draft/global','PUT',invalid,draft.data.revision);assert(rejected.status===422,'invalid CIDR rejected with 422');
  if(!draft.data.has_unpublished_changes){
   originalVersion=draft.data.based_on_version;
   const nextGlobal=structuredClone(draft.data.config.global);
   if(process.env.EDGE_LOAD_TEST==='true'){nextGlobal.rate_limit.limit=1000000;nextGlobal.rate_limit.burst=0;}
   const saved=await request('/v1/draft/global','PUT',nextGlobal,draft.data.revision);assert(saved.status===200,'draft update with optimistic revision');
   const conflict=await request('/v1/draft/global','PUT',draft.data.config.global,draft.data.revision);assert(conflict.status===409,'stale revision rejected');
   const publication=await request('/v1/versions','POST',{comment:'Automated integration check - unchanged policy'},saved.data.revision);assert(publication.status===200,'publish audited version');published=true;publishedVersion=publication.data.version;
   const versions=await request('/v1/versions');assert(versions.status===200&&versions.data.some(v=>v.version===publication.data.version&&v.active),'history marks active publication');
   if(process.env.EDGE_LOAD_TEST==='true'){
    let ready=false;
    for(let i=0;i<12;i++){const status=await request('/v1/status');if(status.data.instances.length>=2&&status.data.instances.every(x=>x.healthy&&x.config_version===publishedVersion)){ready=true;break};await page.waitForTimeout(5000);}
    assert(ready,'configuration propagated to all healthy instances within 60 seconds');
    await new Promise((resolve,reject)=>{const child=spawn('build/load',[],{env:process.env,stdio:'inherit'});child.on('exit',code=>code===0?resolve():reject(new Error('load generator failed')))});
   }
  }
 }
 console.log(`PASS live ${process.env.EDGE_TEST_ROLE} flow`);
}catch(error){console.error('FAIL live browser check:',error.name, String(error.message).split('\n')[0].replace(/https?:\/\/\S+/g,'[URL omitted]'));process.exitCode=1}
finally{
 if(published){const current=await request('/v1/status');assert(current.data.active_version===publishedVersion,'restore only when no concurrent publication exists');const restored=await request(`/v1/versions/${originalVersion}/rollback`,'POST',{comment:'Automated integration check - restore initial policy'});assert(restored.status===200,'rollback creates audited restored version');}
 await browser.close();
}
