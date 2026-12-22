import test from 'node:test';
import assert from 'node:assert/strict';
import {renewDrive,driveAccount,keepAlive} from '../google-session.mjs';
import {DRIVE_SCOPE} from '../drive-online.mjs';
const client='test.apps.googleusercontent.com',back='https://id.chromiumapp.org/';
const api=answer=>({calls:[],identity:{getRedirectURL:()=>back,launchWebAuthFlow(o){this.last=o;return answer(new URL(o.url));}}});
const fine=u=>back+'#'+new URLSearchParams({access_token:'t',expires_in:'3600',token_type:'Bearer',scope:DRIVE_SCOPE,state:u.searchParams.get('state')});
const settle=async()=>{for(let i=0;i<5;i++)await null;};
function clock(){const jobs=[];return {jobs,setTimeout:(fn,ms)=>jobs.push({fn,ms}),clearTimeout:id=>{if(id)jobs[id-1]=null;},run(){const i=jobs.findLastIndex(Boolean),j=jobs[i];jobs[i]=null;return j.fn();}};}

test('Google : renouvellement sans fenêtre, en lecture seule',async()=>{
 const a=api(fine),s=await renewDrive(a,client,{account:'x@example.com'}),u=new URL(a.identity.last.url);
 assert.equal(s.token,'t');assert.equal(a.identity.last.interactive,false);assert.equal(u.searchParams.get('prompt'),'none');assert.equal(u.searchParams.get('login_hint'),'x@example.com');assert.equal(u.searchParams.get('scope'),DRIVE_SCOPE);
 await assert.rejects(renewDrive(api(u=>back+'#error=interaction_required&state='+u.searchParams.get('state')),client));
 await assert.rejects(renewDrive(api(u=>fine(u).replace(/state=\w+/,'state=x')),client),/non reconnue/);
});
test('Google : compte absent sans bloquer',async()=>{
 assert.equal(await driveAccount({token:'t'},async()=>new Response('{"user":{"emailAddress":"x@example.com"}}')),'x@example.com');assert.equal(await driveAccount({token:'t'},async()=>new Response('',{status:403})),'');
});
test('Google : renouvelle avant la fin, réessaie une fois, puis prévient',async()=>{
 const timers=clock(),seen=[];let ok=true;
 const k=keepAlive({timers,now:()=>0,renew:async()=>{if(!ok)throw Error('non');return {token:'n',expiresAt:36e5};},onSession:s=>seen.push(s.token),onLost:()=>seen.push('perdu')});
 k.watch({expiresAt:36e5});assert.equal(timers.jobs[0].ms,55*6e4);await timers.run();assert.deepEqual(seen,['n']);
 ok=false;await timers.run();assert.deepEqual(seen,['n']);await timers.run();assert.deepEqual(seen,['n','perdu']);assert.equal(timers.jobs.filter(Boolean).length,0);
});
test('Google : une déconnexion pendant le renouvellement reste une déconnexion',async()=>{
 const seen=[];let done;const k=keepAlive({timers:clock(),renew:()=>new Promise(r=>{done=r;}),onSession:()=>seen.push('ouvert'),onLost:()=>seen.push('perdu')});
 const p=k.restore();k.stop();done({expiresAt:Date.now()+36e5});assert.equal(await p,false);await settle();assert.deepEqual(seen,[]);
});
