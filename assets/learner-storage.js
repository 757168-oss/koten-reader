const prefix='shiru:reviews:v1:';
export function createLearnerStorage(storage,onError=()=>{}){
 let reported=false;const error=()=>{if(!reported){reported=true;onError();}};
 return {
  load(workId){try{const value=JSON.parse(storage.getItem(prefix+workId)||'[]');if(!Array.isArray(value))return [];const seen=new Set();return value.filter(item=>item&&item.bookId===workId&&typeof item.noteId==='string'&&typeof item.key==='string'&&!seen.has(item.key)&&seen.add(item.key)).slice(0,10000);}catch{error();return [];}},
  save(workId,entries){try{storage.setItem(prefix+workId,JSON.stringify(entries.filter(item=>item.bookId===workId)));return true;}catch{error();return false;}}
 };
}
