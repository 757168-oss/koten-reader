import {readStudentJSON,prepareOffline} from './student-data.js?v=935c03e4de4b2ba4';
import {startReader} from './app.js?v=935c03e4de4b2ba4';
import {createLearnerStorage} from './learner-storage.js?v=935c03e4de4b2ba4';
const mode=document.querySelector('meta[name="reader-mode"]').content;
async function json(url){const response=await fetch(url,{cache:'no-store'});if(!response.ok)throw Error('教材を読み込めませんでした。');return response.json();}
async function boot(){
 if(mode==='teacher'){
  const [{createTeacherServices},books,settings]=await Promise.all([import('./teacher.js'),json('/api/works'),json('/api/settings')]);
  startReader(books,createTeacherServices(books,settings));return;
 }
 prepareOffline();
 const requested=new URLSearchParams(location.hash.slice(1)).get('work');let id=requested;
 if(!id){
  const index=await readStudentJSON('works/index.json');id=index.works[0]?.id;
  if(!id){const main=document.querySelector('main');main.replaceChildren();const title=document.createElement('h1'),message=document.createElement('p');title.textContent='教材はまだ公開されていません';message.textContent='先生から案内された教材のURLを開いてください。';main.append(title,message);document.querySelector('.library').hidden=true;document.querySelector('.reading-dock').hidden=true;document.title='しるべ — 生徒用';return;}
 }
 if(!/^[-a-zA-Z0-9_]{1,120}$/.test(id))throw Error('教材のURLを確認してください。');
 const work=await readStudentJSON('works/'+encodeURIComponent(id)+'.json');
 if(work.id!==id)throw Error('教材のURLを確認してください。');
 let unavailable=false,storage;
 try{storage=localStorage;}catch{unavailable=true;storage={getItem(){return null;},setItem(){throw Error('Storage disabled');}};}
 const learner=createLearnerStorage(storage,()=>{unavailable=true;const label=document.getElementById('storage-label');if(label)label.textContent='このブラウザでは学習リストを保存できません。画面を開いている間だけ利用できます。';});
 startReader([work],{mode:'student',loadReviews:()=>learner.load(id),saveReviews:entries=>learner.save(id,entries),saveWork(){},previewUrl:workId=>'#work='+encodeURIComponent(workId)});
 if(!unavailable)document.getElementById('storage-label').textContent='学習リストは、この端末のブラウザに保存します。';
}
boot().catch(error=>{const main=document.querySelector('main');main.replaceChildren();const title=document.createElement('h1'),message=document.createElement('p');title.textContent='教材を開けませんでした';message.textContent=error.message;main.append(title,message);console.error(error);});
