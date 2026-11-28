const {Readable}=require('stream');
// net.fetch rejects manual redirects. Expose each hop so MediaGateway can
// validate its destination before issuing the next request.
function mediaFetch(net,url,options={}){
  return new Promise((resolve,reject)=>{
    if(options.signal?.aborted){reject(options.signal.reason);return;}
    const request=net.request({url,method:options.method || 'GET',redirect:'manual',credentials:'omit'});
    const headers=new Headers(options.headers || {});if(options.referrer)headers.set('Referer',options.referrer);
    headers.forEach((value,name)=>request.setHeader(name,value));
    const abort=()=>{request.abort();reject(options.signal.reason || new Error('Médium bylo zrušeno.'));};
    options.signal?.addEventListener('abort',abort,{once:true});
    request.on('close',()=>options.signal?.removeEventListener('abort',abort));
    request.on('error',reject);
    request.on('redirect',(status,_method,location,rawHeaders)=>{
      const resultHeaders=new Headers();for(const [name,values] of Object.entries(rawHeaders))for(const value of values)resultHeaders.append(name,value);
      resultHeaders.set('Location',location);resolve(new Response(null,{status,headers:resultHeaders}));request.abort();
    });
    request.on('response',response=>{
      const resultHeaders=new Headers();for(const [name,values] of Object.entries(response.headers))for(const value of Array.isArray(values)?values:[values])resultHeaders.append(name,value);
      const empty=options.method==='HEAD' || [204,205,304].includes(response.statusCode);
      if(empty)response.resume();
      resolve(new Response(empty?null:Readable.toWeb(response),{status:response.statusCode,headers:resultHeaders}));
    });
    request.end();
  });
}
module.exports={mediaFetch};
