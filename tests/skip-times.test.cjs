const assert=require('node:assert/strict');
const {normalize,active,createClient}=require('../skip-times');
const row=(type,start,end,length=1400)=>({skipType:type,interval:{startTime:start,endTime:end},episodeLength:length});
(async()=>{
  const rows=normalize({found:true,results:[row('op',35,125),row('ed',1250,1340),row('mixed-ed',600,700),row('op',0,90,1300),row('ed',1350,1500),row('op',-1,60)]},1400);
  assert.equal(rows.length,2);assert.equal(active(rows,35).end,125);assert.equal(active(rows,125),null);assert.equal(active(rows,1300).end,1340);assert.equal(active(rows,1345),null);
  assert.deepEqual(normalize({found:false,results:[row('op',0,90)]},1400),[]);
  let calls=0;const client=createClient(async url=>{calls++;assert(url.includes('types=op&types=ed'));return {ok:true,json:async()=>({found:true,results:[row('op',35,125)]})};});
  await Promise.all([client(21,1,1400),client(21,1,1400)]);assert.equal(calls,1);await client(21,1,1400);assert.equal(calls,1);
  assert.deepEqual(await client(21,1.5,1400),[]);assert.deepEqual(await client(null,1,1400),[]);assert.equal(calls,1);
  await client(21,2,1400);assert.equal(calls,2);await client(21,2,1401);assert.equal(calls,3);
  assert.deepEqual(await createClient(async()=>{throw Error('offline');})(21,1,1400),[]);
  console.log('PASS exact OP/ED boundaries, post-credit preservation, invalid/mixed/version mismatch filtering, episode cache/dedup and offline fallback');
})().catch(error=>{console.error(error);process.exitCode=1;});
