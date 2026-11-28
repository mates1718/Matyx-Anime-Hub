(function(root,factory){const api=factory();if(typeof module==='object')module.exports=api;else root.MatyxFeedback=api;})(typeof globalThis!=='undefined'?globalThis:this,()=>{
  function createStore(storage,getScope){
    const key=()=>`matyx-feedback-${getScope()}`;
    function all(){try{const value=JSON.parse(storage.getItem(key()) || '{}');return value && typeof value==='object' && !Array.isArray(value)?value:{};}catch{return {};}}
    function set(id,patch){
      if(!Number.isSafeInteger(id) || id<=0)return null;
      const entries=all(),previous=entries[id] || {},next={...previous};
      if('rating' in patch){if(patch.rating===null)delete next.rating;else if(Number.isInteger(patch.rating) && patch.rating>=1 && patch.rating<=10)next.rating=patch.rating;}
      if('sentiment' in patch){if(patch.sentiment===null)delete next.sentiment;else if(['like','dislike'].includes(patch.sentiment))next.sentiment=patch.sentiment;}
      if(patch.seen)next.seen=true;
      entries[id]=next;storage.setItem(key(),JSON.stringify(entries));return next;
    }
    function signature(){return JSON.stringify(Object.entries(all()).map(([id,row])=>[id,row.rating || null,row.sentiment || null]).filter(([,rating,sentiment])=>rating || sentiment).sort((a,b)=>Number(a[0])-Number(b[0])));}
    return {all,set,signature,key};
  }
  return {createStore};
});
