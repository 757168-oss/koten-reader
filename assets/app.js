// 強調は太字と赤字だけを扱い、入力されたHTMLは文字として表示する。
export function parseInline(value){
 const source=String(value??''),atoms=[];
 const closeAt=(delimiter,from,end)=>{let at=source.indexOf(delimiter,from);while(at>=0&&at<end){let slashes=0;for(let i=at-1;i>=0&&source[i]==='\\';i--)slashes++;if(slashes%2===0&&at+delimiter.length<=end)return at;at=source.indexOf(delimiter,at+1);}return -1;};
 function walk(start,end,bold=false,red=false,depth=0){
  for(let i=start;i<end;){
   if(source[i]==='\\'&&i+1<end&&/[\\*\[]/.test(source[i+1])){atoms.push({text:source[i+1],rawStart:i,rawEnd:i+2,bold,red});i+=2;continue;}
   const open=depth<16?(source.startsWith('**',i)?'**':source.startsWith('[red]',i)?'[red]':null):null,close=open==='**'?'**':'[/red]',at=open?closeAt(close,i+open.length,end):-1;
   if(open&&at>i+open.length){walk(i+open.length,at,bold||open==='**',red||open==='[red]',depth+1);i=at+close.length;continue;}
   const char=String.fromCodePoint(source.codePointAt(i));atoms.push({text:char,rawStart:i,rawEnd:i+char.length,bold,red});i+=char.length;
  }
 }
 walk(0,source.length);let text='',runs=[];
 for(const atom of atoms){const start=text.length;text+=atom.text;const previous=runs[runs.length-1];if(previous&&previous.bold===atom.bold&&previous.red===atom.red)previous.end=text.length;else runs.push({start,end:text.length,bold:atom.bold,red:atom.red});}
 return {text,runs,atoms};
}
const inlineEscape=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export function formatInlineHTML(value,ranges){
 const parsed=ranges?{text:String(value??''),runs:ranges}:parseInline(value);let html='',position=0;
 for(const run of parsed.runs){if(run.start>position)html+=inlineEscape(parsed.text.slice(position,run.start));let content=inlineEscape(parsed.text.slice(run.start,run.end));if(run.bold)content='<strong class="explanation-bold">'+content+'</strong>';if(run.red)content='<span class="explanation-red">'+content+'</span>';html+=content;position=run.end;}
 return html+inlineEscape(parsed.text.slice(position));
}
export function applyInlineStyle(value,start,end,style){
 const parsed=parseInline(value),selected=parsed.atoms.filter(atom=>atom.rawEnd>start&&atom.rawStart<end);
 if(!selected.length||start===end)return {value,start,end,changed:false};
 const enabled=style==='plain'?false:!selected.every(atom=>atom[style]);
 for(const atom of selected){if(style==='plain'){atom.bold=false;atom.red=false;}else atom[style]=enabled;}
 let output='',selectionStart,selectionEnd;
 for(let i=0;i<parsed.atoms.length;){const atom=parsed.atoms[i];let last=i+1;
  while(atom.text!=='\n'&&last<parsed.atoms.length&&parsed.atoms[last].text!=='\n'&&parsed.atoms[last].bold===atom.bold&&parsed.atoms[last].red===atom.red)last++;
  const bold=atom.text!=='\n'&&atom.bold,red=atom.text!=='\n'&&atom.red;
  if(red)output+='[red]';if(bold)output+='**';
  for(let j=i;j<last;j++){const current=parsed.atoms[j],chosen=current.rawEnd>start&&current.rawStart<end;if(chosen&&selectionStart===undefined)selectionStart=output.length;output+=current.text.replace(/[\\*\[]/g,'\\$&');if(chosen)selectionEnd=output.length;}
  if(bold)output+='**';if(red)output+='[/red]';i=last;
 }
 return {value:output,start:selectionStart,end:selectionEnd,changed:true};
}
export function sliceFormattedPart(part,start,end){
 return {...part,text:part.text.slice(start,end),emphasis:(part.emphasis||[]).filter(run=>run.start<end&&run.end>start).map(run=>({...run,start:Math.max(run.start,start)-start,end:Math.min(run.end,end)-start}))};
}

// 確認問題でも、要約やリスト登録時の控えではなく現在の解説全体を使う。
export function renderQuizAnswer(note,item={}){
 const source=note??{meaning:item.meaning},sections=[];
 const section=(label,html)=>'<section class="quiz-answer-section"><h5>'+inlineEscape(label)+'</h5>'+html+'</section>';
 const paragraph=value=>'<p>'+formatInlineHTML(value)+'</p>';
 if(source.meaning)sections.push(section('この文での意味',paragraph(source.meaning)));
 if(source.detail)sections.push(section('読み解くポイント',paragraph(source.detail)));
 if(source.facts?.length)sections.push(section('文法・句法の情報','<dl class="facts quiz-answer-facts">'+source.facts.map(([label,value])=>'<dt>'+inlineEscape(label)+'</dt><dd>'+formatInlineHTML(value)+'</dd>').join('')+'</dl>'));
 if(source.otherMeanings?.length)sections.push(section('ほかの意味・用法',source.otherMeanings.map(alternative=>'<div class="quiz-other-meaning">'+(alternative.term?'<h6>構成語「'+inlineEscape(alternative.term)+'」</h6>':'')+paragraph(alternative.meaning)+(alternative.usage?'<p class="quiz-usage">'+formatInlineHTML(alternative.usage)+'</p>':'')+'</div>').join('')));
 if(source.evidence)sections.push(section('手がかり',paragraph(source.evidence)));
 return (item.kind==='grammar'&&item.title?'<p class="quiz-answer-title">'+inlineEscape(item.title)+'</p>':'')+(source.reading?'<p class="quiz-answer-reading">読み：'+inlineEscape(source.reading)+'</p>':'')+sections.join('');
}

// 範囲が重なる解説を一つの選択対象にする。隣接するだけの語句は結合しない。
export function studentNoteAt(notes,start,end=start+1){
 return notes.filter(note=>note.start<=start&&note.end>=end).sort((a,b)=>(a.end-a.start)-(b.end-b.start)||a.id.localeCompare(b.id))[0]||null;
}
export function groupStudentNotes(notes){
 const available=notes.filter(note=>note&&note.studentVisible!==false&&!['candidate','morph'].includes(note.analysis));
 const ordered=available.slice().sort((a,b)=>a.start-b.start||b.end-a.end||a.id.localeCompare(b.id)),groups=[];
 for(const note of ordered){const previous=groups[groups.length-1];if(previous&&note.start<previous.end){previous.end=Math.max(previous.end,note.end);previous.notes.push(note);}else groups.push({start:note.start,end:note.end,notes:[note]});}
 for(const group of groups)group.notes.sort((a,b)=>(b.end-b.start)-(a.end-a.start)||a.start-b.start||a.id.localeCompare(b.id));
 return groups;
}

export function startReader(books,services){
'use strict';
const $=id=>document.getElementById(id);
const esc=value=>String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const make=(id,quote,kind,reading,meaning,facts,detail,evidence,extra={})=>({id,quote,kind,reading,meaning,facts,detail,evidence,...extra});

const readingPageTarget=320;
let current=books[0],active=null,selected=null,pageIndex=0,sectionList=[],studentExplanationOpen=false;let toastTimer;
function toast(message){$('toast').textContent=message;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,3600);}
function ranges(book){for(const n of book.notes){if(!Number.isInteger(n.start))n.start=book.text.indexOf(n.quote);n.end=n.start+n.quote.length;}}
function registeredNote(note){return !!note&&!['candidate','morph'].includes(note.analysis);}
books.forEach(ranges);

// 持ち込み本文の区切りは仮設定。引用の途中や登録済み解説の範囲では切らない。
function sourcePagesFor(book){
 if(Array.isArray(book.paragraphs)&&book.paragraphs.length)return book.paragraphs;
 const candidates=[];let depth=0;
 for(let i=0;i<book.text.length;i++){const c=book.text[i];if(c==='「'||c==='『')depth++;if(c==='」'||c==='』')depth=Math.max(0,depth-1);if(!depth&&(/[。！？!?]/.test(c)||(c==='\n'&&book.text[i+1]==='\n')))candidates.push(i+1);}
 candidates.push(book.text.length);const pages=[];let start=0;
 for(const end of [...new Set(candidates)]){if(end<=start||end-start<readingPageTarget&&end!==book.text.length)continue;if(book.notes.some(n=>n.start<end&&n.end>end))continue;pages.push({start,end,label:'区切り '+(pages.length+1)});start=end;}
 if(start<book.text.length)pages.push({start,end:book.text.length,label:'区切り '+(pages.length+1)});
 if(!pages.length)pages.push({start:0,end:book.text.length,label:'本文'});
 if(pages.length===1){pages[0].translation=book.translation;pages[0].readingText=book.readingText;pages[0].label=book.subtitle||'本文';}
 return pages;
}
function currentSection(){return sectionList[pageIndex];}
function pageForNote(note){return sectionList.findIndex(p=>note.start>=p.start&&note.end<=p.end);}
function showSection(index,noteId){
 pageIndex=Math.max(0,Math.min(sectionList.length-1,index));panelMode='note';active=null;selected=null;selectionPending=false;studentExplanationOpen=false;
 const section=currentSection();
 $('page-select').innerHTML=sectionList.map((p,i)=>'<option value="'+i+'">'+(i+1)+'ページ</option>').join('');$('page-select').value=pageIndex;
 $('page-count').textContent=(pageIndex+1)+' / '+sectionList.length;$('page-prev').disabled=pageIndex===0;$('page-next').disabled=pageIndex===sectionList.length-1;
 $('section-caption').innerHTML='<span class="section-number">'+String(pageIndex+1).padStart(2,'0')+' / '+String(sectionList.length).padStart(2,'0')+'</span>';
 document.querySelector('.sentence-tools').hidden=!section.translation&&!section.readingText;$('translation-label').textContent=current.subject==='漢文'?'書き下し文・現代語訳を見る':'現代語訳を見る';$('translation-inline').hidden=true;$('translation-toggle').setAttribute('aria-expanded','false');$('translation-arrow').textContent='＋';$('modern-translation-label').hidden=!section.readingText;
 $('translation').textContent=section.translation||'この区切りの現代語訳は、まだ登録されていません。';
 $('reading-block').hidden=!section.readingText;$('reading-content').textContent=section.readingText||'';
 const localNotes=current.notes.filter(n=>n.start>=section.start&&n.end<=section.end);
 $('grammar-review-open').textContent=learningLabel('grammar');const initial=noteId?localNotes.find(n=>n.id===noteId):null;
 if(initial)choose(initial);else{paintText();renderNote();}syncTeacherViews();if(!verticalFitting)scheduleVerticalFit();
}
function moveSection(index){showSection(index);const card=document.querySelector('.reading-card');card.scrollIntoView({block:'start'});card.focus({preventScroll:true});}

function emptyView(){
 current=null;active=null;selected=null;sectionList=[];navigation();
 let empty=$('empty-materials');if(!empty){empty=document.createElement('section');empty.id='empty-materials';empty.className='empty-materials';empty.innerHTML='<h1>教材はまだありません</h1><p>右上の「教材を取り込む」から、授業で使う本文を登録してください。</p>';document.querySelector('main').prepend(empty);}empty.hidden=false;
 document.querySelector('.workspace').hidden=true;$('teacher-config').hidden=true;$('teacher-tools').hidden=true;document.querySelector('.reading-dock').hidden=true;$('source').textContent='';$('student-preview').hidden=true;
 for(const id of ['copy-student-link','edit-work-info','edit-kunten','prepare-analysis','analyze-classical','delete-work'])if($(id))$(id).disabled=true;
}
function navigation(){$('books').innerHTML=books.map(b=>'<button class="book '+(b.id===current?.id?'active':'')+'" data-book="'+esc(b.id)+'" '+(b.id===current?.id?'aria-current="page"':'')+'><span class="book-icon" aria-hidden="true">'+(b.subject==='古文'?'古':'漢')+'</span><span class="book-name">'+esc(b.title)+'</span></button>').join('');}
function paintText(){const section=currentSection();const paper=$('text');paper.dataset.subject=current.subject;paper.style.height=(section.extraHeight||current.verticalCache?.height)?(section.extraHeight||current.verticalCache.height)+'px':'';paper.replaceChildren(renderVerticalRange(current,section.start,section.end));}
function syncPreparationStatus(){
 const draft=current?.preparationStatus==='draft';
 if($('preparation-status'))$('preparation-status').hidden=!draft;
 if($('mark-work-ready'))$('mark-work-ready').hidden=!draft;
 if($('copy-student-link'))$('copy-student-link').disabled=!current||draft;
 if($('kanbun-preparation-hint'))$('kanbun-preparation-hint').hidden=!current||current.subject!=='漢文'||Object.keys(current.kunten||{}).length>0;
}
function openBook(id,noteId){services.saveReviews(reviewEntries);current=books.find(b=>b.id===id)||books[0];active=null;selected=null;if(!current){emptyView();return;}if(isTeacher()&&!current.notes.length)teacherView='text';if($('empty-materials'))$('empty-materials').hidden=true;$('student-preview').hidden=!isTeacher();document.querySelector('.reading-dock').hidden=false;for(const id of ['copy-student-link','edit-work-info','edit-kunten','prepare-analysis','analyze-classical','delete-work'])if($(id))$(id).disabled=false;if($('analyze-classical'))$('analyze-classical').hidden=current.subject!=='古文';syncPreparationStatus();sectionList=sourcePagesFor(current);synchronizeReviewRanges();navigation();$('reader-hint').textContent=isTeacher()?'本文の範囲を選んで、解説を追加・編集できます':'１回タップで選択、同じ語句をもう一度タップで解説';$('subject').textContent=current.subject;$('title').textContent=current.title;$('student-work-title').textContent=current.title;$('student-preview').href=services.previewUrl(current.id);$('meta').textContent=current.meta||'追加した本文 ／ 区切りは仮設定です';$('source').innerHTML=/^https?:\/\//.test(current.source||'')?'<span>原文：<a href="'+esc(current.source)+'" target="_blank" rel="noopener noreferrer">'+esc(current.title==='鴻門之会'?'史記':current.title)+' ↗</a>（字体・句読点を調整）</span>':'自分の教材';const targetNote=current.notes.find(n=>n.id===noteId);const targetPage=targetNote?pageForNote(targetNote):0;showSection(targetPage<0?0:targetPage,noteId);}
function choose(note,{reveal=true}={}){if(!isTeacher()&&!studentNoteEnabled(note)){closeNote();return;}panelMode='note';const targetPage=pageForNote(note);if(targetPage>=0&&targetPage!==pageIndex)showSection(targetPage);active=note;selected={start:note.start,end:note.end};studentExplanationOpen=!isTeacher()&&reveal;paintText();renderNote();}
function renderMorphTable(quote,parts){return '<div class="selected-label">選択した範囲の品詞分解</div><h3 class="selected-word range-word">'+esc(quote)+'</h3><div class="morph-table-wrap"><table class="morph-table"><thead><tr><th scope="col">単語</th><th scope="col">品詞・働き</th><th scope="col">活用形</th><th scope="col">意味</th></tr></thead><tbody>'+parts.map(n=>'<tr><td><button class="morph-word" data-note="'+esc(n.id)+'">'+esc(n.quote)+'</button></td><td>'+esc(n.pos==='漢文の語'?n.facts[0][1]:n.pos)+'</td><td>'+esc(n.form||'—')+'</td><td>'+formatInlineHTML(n.meaning)+'</td></tr>').join('')+'</tbody></table></div>';}
function renderLegacyNote(){const visible=!!selected||panelMode==='review'||panelMode==='quiz';$('explanation').hidden=!visible;document.querySelector('.workspace').classList.toggle('has-explanation',visible);if(!visible){$('note').replaceChildren();return;}if(panelMode==='review'){renderReview();return;}if(panelMode==='quiz'){renderQuiz();return;}$('panel-label').textContent='ことばの解説';$('note-close').setAttribute('aria-label','解説を閉じる');const n=active;$('note-footer').textContent=current.custom?'自分で登録した解説を表示します':'この本文のために用意した解説を表示しています';document.querySelectorAll('[data-note]').forEach(el=>el.setAttribute('aria-pressed',String(el.dataset.note===n?.id)));if(!n){const q=selected?current.text.slice(selected.start,selected.end):'';const parts=current.notes.filter(x=>x.analysis==='morph'&&x.start<selected.end&&x.end>selected.start).sort((a,b)=>a.start-b.start);if(parts.length){$('note').innerHTML=renderMorphTable(q,parts);appendReviewActions();return;}$('note').innerHTML=`<div class="selected-label">${q?'選択した箇所':'ことばを選ぶ'}</div><h3 class="selected-word">${q?esc(q):'どこが気になりますか？'}</h3><p class="empty-copy">${q?'この範囲に対応する解説は、まだ登録されていません。別の語句を選んでください。':'本文の語句をタップ、または範囲選択すると、ここに解説が表示されます。'}</p>${q&&isTeacher()?'<button class="btn primary" id="add-annotation">＋ この箇所に解説を登録</button>':''}`;appendReviewActions();return;}
const related=current.notes.find(x=>x.id===n.related);$('note').innerHTML=`<div class="selected-label">${n.analysis==='morph'?'選択した単語':n.kind==='grammar'?'文法・句法のまとまり':'選択した語句'}</div><h3 class="selected-word">${esc(n.quote)}</h3>${n.reading?`<div class="reading">${esc(n.reading)}</div>`:''}<div class="badges"><span class="badge">${esc(current.subject)}</span><span class="badge ${n.kind==='grammar'?'grammar':''}">${n.kind==='grammar'?'文法・句法':'語句の意味'}</span></div><div class="meaning-box"><div class="section-label">この文での意味</div><p class="meaning">${formatInlineHTML(n.meaning)}</p></div>${n.facts?.length?`<div class="section"><dl class="facts">${n.facts.map(([k,v])=>`<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>`:''}<div class="section"><div class="section-label">読み解くポイント</div><p>${formatInlineHTML(n.detail)}</p></div>${n.evidence?`<div class="section evidence"><div class="section-label">そう読める手がかり</div><p>${formatInlineHTML(n.evidence)}</p></div>`:''}${related?`<button class="related-button" data-note="${esc(related.id)}"><span>関連する${current.subject==='古文'?'文法':'句法'}：${esc(related.reading)}</span><span aria-hidden="true">→</span></button>`:''}`;appendReviewActions();}
function chooseRange(start,end,{studentTap=false}={}){
 panelMode='note';const raw=current.text.slice(start,end),trimmed=raw.trim();if(!trimmed)return;
 start+=raw.indexOf(trimmed);end=start+trimmed.length;
 // 教員の選んだ範囲を、その範囲を含む既存の句法へ勝手に広げない。
 if(!isTeacher()){
  const group=studentGroups().find(group=>group.start<=start&&group.end>=end);
  if(!group){closeNote();return;}
  const note=studentNoteAt(group.notes,start,end)||group.notes[0],same=active?.id===note.id;
  choose(note,{reveal:!studentTap||same});return;
 }
 const matches=current.notes.filter(n=>registeredNote(n)&&n.start===start&&n.end===end).sort((a,b)=>(a.end-a.start)-(b.end-b.start)||Number(b.analysis==='morph')-Number(a.analysis==='morph'));
 if(matches.length){const note=matches[0],same=active?.id===note.id&&selected?.start===note.start&&selected?.end===note.end;choose(note,{reveal:!studentTap||same});}else if(!isTeacher())closeNote();else{active=null;selected={start,end};paintText();renderNote();}
}
function selectDOM(){const s=window.getSelection();if(!s||s.isCollapsed||!s.rangeCount)return false;const r=s.getRangeAt(0),text=$('text');if(!text.contains(r.startContainer)||!text.contains(r.endContainer))return false;const start=sourceBoundary(r.startContainer,r.startOffset,false),end=sourceBoundary(r.endContainer,r.endOffset,true);if(end<=start)return false;s.removeAllRanges();rangeSelectionHandled=true;chooseRange(start,end,{studentTap:!isTeacher()});return true;}
$('text').addEventListener('pointerup',e=>{if(selectDOM()){e.preventDefault();}});
$('text').addEventListener('touchend',()=>setTimeout(selectDOM,100),{passive:true});
document.addEventListener('selectionchange',()=>{const s=window.getSelection();if(s&&!s.isCollapsed&&$('text').contains(s.anchorNode)&&$('text').contains(s.focusNode))selectionPending=true;});let selectionPending=false,rangeSelectionHandled=false;
$('text').addEventListener('pointerdown',()=>{rangeSelectionHandled=false;},{capture:true});
// 速いダブルタップを要求せず、同じ解説の範囲をもう一度選んだときに開く。
function activateStudentToken(token,target=token){const start=+token.dataset.start,end=+token.dataset.end,source=target.closest('.source-range'),focused=document.activeElement===token;chooseRange(source?+source.dataset.rangeStart:start,source?+source.dataset.rangeEnd:end,{studentTap:true});if(focused)$('text').querySelector('[data-start="'+start+'"][role="button"]')?.focus({preventScroll:true});}
$('text').addEventListener('click',e=>{if(rangeSelectionHandled){rangeSelectionHandled=false;selectionPending=false;e.stopImmediatePropagation();return;}if(selectionPending){selectionPending=false;if(selectDOM()){e.stopImmediatePropagation();return;}if(selected)return;}if(isTeacher())return;const token=e.target.closest('[data-start][role="button"]');if(token)activateStudentToken(token,e.target);});
function clearTextHover(){for(const el of $('text').querySelectorAll('.hovered-source'))el.classList.remove('hovered-source');for(const el of $('text').querySelectorAll('[data-hover-category]'))delete el.dataset.hoverCategory;}
$('text').addEventListener('pointermove',e=>{if(isTeacher()||e.pointerType==='touch')return;const token=e.target.closest('.token[role="button"]'),source=e.target.closest('.source-range');if(!token){clearTextHover();return;}const group=studentGroups().find(group=>group.start===+token.dataset.start),note=group&&(studentNoteAt(group.notes,source?+source.dataset.rangeStart:group.start,source?+source.dataset.rangeEnd:group.end)||group.notes[0]);clearTextHover();if(!note)return;token.dataset.hoverCategory=categoryFor(note);for(const cell of token.querySelectorAll('.source-range'))if(+cell.dataset.rangeStart>=note.start&&+cell.dataset.rangeEnd<=note.end)cell.classList.add('hovered-source');});
$('text').addEventListener('pointerleave',clearTextHover);
$('text').addEventListener('keyup',e=>{if(e.key==='Shift')selectDOM();});
$('text').addEventListener('keydown',e=>{if(!isTeacher()&&(e.key==='Enter'||e.key===' ')){const t=e.target.closest('[data-start][role="button"]');if(t){e.preventDefault();activateStudentToken(t);}}});
document.addEventListener('click',e=>{const book=e.target.closest('[data-book]');if(book){location.hash=(isTeacher()?'teacher&':'')+'work='+encodeURIComponent(book.dataset.book);return;}const note=e.target.closest('[data-note]');if(note){const n=current.notes.find(x=>x.id===note.dataset.note);if(n)choose(n);return;}if(e.target.closest('[data-close]'))e.target.closest('dialog').close();if(e.target.closest('#add-annotation')){if(!isTeacher()||!selected)return;$('annotation-selection').textContent='選択箇所：「'+current.text.slice(selected.start,selected.end)+'」';$('annotation-dialog').showModal();}});
function closeNote(){panelMode='note';active=null;selected=null;studentExplanationOpen=false;selectionPending=false;window.getSelection()?.removeAllRanges();paintText();renderNote();document.querySelector('.reading-card').focus({preventScroll:true});}
$('note-close').onclick=closeNote;
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&(selected||panelMode==='review'||panelMode==='quiz')&&!document.querySelector('dialog[open]')){e.preventDefault();closeNote();}});
$('translation-toggle').onclick=()=>{const open=$('translation-inline').hidden;$('translation-inline').hidden=!open;$('translation-toggle').setAttribute('aria-expanded',String(open));$('translation-arrow').textContent=open?'−':'＋';};
$('page-prev').onclick=()=>moveSection(pageIndex-1);$('page-next').onclick=()=>moveSection(pageIndex+1);$('page-select').onchange=e=>moveSection(+e.target.value);
function fontSize(large){$('text').classList.toggle('large',large);$('font-normal').setAttribute('aria-pressed',String(!large));$('font-large').setAttribute('aria-pressed',String(large));scheduleVerticalFit();}$('font-normal').onclick=()=>fontSize(false);$('font-large').onclick=()=>fontSize(true);
$('import-open').onclick=()=>{if(isTeacher())$('import-dialog').showModal();};
$('import-form').onsubmit=e=>{e.preventDefault();if(!isTeacher())return;const form=new FormData(e.target);const text=String(form.get('text')).trim(),title=String(form.get('title')).trim();if(!text||!title)return;const b={schemaVersion:1,revision:1,id:'work-'+crypto.randomUUID(),custom:true,subject:String(form.get('subject')),title,text,notes:[],chips:[]};books.push(b);services.saveWork(b);openBook(b.id);$('import-dialog').close();e.target.reset();toast('本文を追加しました。語句を選んで解説を登録できます。');};
$('annotation-form').onsubmit=e=>{e.preventDefault();if(!isTeacher()||!selected)return;const form=new FormData(e.target),meaning=String(form.get('meaning')).trim(),detail=String(form.get('detail')).trim();if(!meaning||!detail)return;const n=make('note-'+crypto.randomUUID(),current.text.slice(selected.start,selected.end),String(form.get('kind')),'',meaning,[],detail,'',{start:selected.start,end:selected.end});n.otherMeanings=String(form.get('otherMeanings')||'').split(/\r?\n/).map(meaning=>meaning.trim()).filter(Boolean).map(meaning=>({meaning}));const candidate=current.notes.find(x=>x.start===n.start&&x.end===n.end&&!registeredNote(x));if(candidate){n.id=candidate.id;current.notes[current.notes.indexOf(candidate)]=n;}else current.notes.push(n);ranges(current);services.saveWork(current);$('annotation-dialog').close();e.target.reset();openBook(current.id,n.id);toast('この箇所に解説を登録しました');};
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('click',e=>{if(e.target===d){const r=d.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)d.close();}}));
// 確認メモは明示的に追加した項目だけ。このページを開いている間だけ保持する。
const reviewEntries=services.loadReviews();let panelMode='note',reviewTab='grammar';
function reviewKey(kind){return current.id+'|'+(active?.id||selected.start+':'+selected.end);}
function reviewContext(start,end){
 const section=currentSection();let left=start,right=end;
 while(left>section.start&&!/[。！？]/.test(current.text[left-1]))left--;
 while(right<section.end&&!/[。！？]/.test(current.text[right]))right++;
 if(right<section.end)right++;
 return {text:current.text.slice(left,right).trim(),start:left};
}
function reviewTitle(kind,n){
 if(kind==='word')return n?.quote||current.text.slice(selected.start,selected.end);
 const fact=key=>n?.facts?.find(([label])=>label===key)?.[1];
 const grammar=fact('句法')||fact('文法');if(grammar)return grammar;
 if(n?.pos==='助動詞')return '助動詞「'+(fact('原形')||n.quote)+'」';
 if(n?.pos?.includes('助詞'))return n.pos+'「'+n.quote+'」';
 if(fact('活用の種類'))return fact('活用の種類')+'・'+(fact('活用形')||'');
 return n?.quote||current.text.slice(selected.start,selected.end);
}
function reviewActions(){
 if(!selected||!active)return '';
 if(isTeacher())return '<div class="teacher-note-category"><label>一覧の分類'+categoryControl(active,true)+'</label><label class="explanation-visibility-label">'+explanationVisibilityControl(active)+'生徒に解説を表示</label></div>';
 const kind=categoryFor(active),exists=reviewEntries.some(item=>item.key===reviewKey(kind));
 return '<div class="review-actions"><span>'+kindName(kind)+'</span><button type="button" class="btn small memo-add" data-review-add="'+kind+'"'+(exists?' disabled':'')+'>'+(exists?'リストに追加済み':'身についていない')+'</button></div>';
}
function appendReviewActions(){const actions=reviewActions();if(actions)$('note').insertAdjacentHTML('beforeend',actions);}
function addReview(kind){
 if(isTeacher()||!selected||!active)return;kind=categoryFor(active);
 const key=reviewKey(kind);if(reviewEntries.some(item=>item.key===key))return;
 const parts=current.notes.filter(n=>n.analysis==='morph'&&n.start<selected.end&&n.end>selected.start).sort((a,b)=>a.start-b.start);
 const meaning=active?.meaning||parts.map(n=>n.quote+'：'+n.meaning).join(' ／ ')||'この箇所を確認する';
 reviewEntries.push({key,bookId:current.id,kind,noteId:active?.id||null,start:selected.start,end:selected.end,page:pageIndex,quote:current.text.slice(selected.start,selected.end),title:reviewTitle(kind,active),meaning,context:reviewContext(selected.start,selected.end).text});
 services.saveReviews(reviewEntries);renderNote();toast(learningLabel(kind)+'に追加しました');
}
function renderReview(){
 $('panel-label').textContent=learningLabel(reviewTab);$('note-close').setAttribute('aria-label','一覧を閉じる');
 $('note-footer').textContent='この端末のブラウザに保存しています';
 const local=reviewEntries.filter(item=>item.bookId===current.id&&reviewItemEnabled(item));
 const entries=local.filter(item=>item.kind===reviewTab);
 const tab=(kind,label)=>'<button type="button" role="tab" id="review-tab-'+kind+'" aria-selected="'+(reviewTab===kind)+'" aria-controls="review-list" data-review-tab="'+kind+'">'+label+'<span>'+local.filter(item=>item.kind===kind).length+'</span></button>';
 $('note').innerHTML='<h3 class="review-work">'+esc(current.title)+'</h3><div class="review-tabs" role="tablist" aria-label="身についていない項目の種類">'+tab('grammar',kindName('grammar'))+tab('word','単語')+'</div><div id="review-list" role="tabpanel" aria-labelledby="review-tab-'+reviewTab+'">'+(entries.length?entries.map(item=>{
  const index=reviewEntries.indexOf(item);
  return '<article class="review-item"><div class="review-item-head"><span class="review-page">'+(item.page+1)+'ページ</span><button class="review-remove" type="button" data-review-remove="'+index+'" aria-label="'+esc(item.quote)+'を一覧から外す">外す</button></div><h4>'+esc(item.title)+'</h4>'+(item.title!==item.quote?'<div class="review-quote">'+esc(item.quote)+'</div>':'')+'<p class="review-meaning">'+formatInlineHTML(item.meaning)+'</p><blockquote class="review-context">'+esc(item.context)+'</blockquote><div class="review-item-actions"><button type="button" class="btn small" data-quiz-start="'+index+'">問題で確認</button><button type="button" class="btn small" data-review-open="'+index+'">本文と解説へ <span aria-hidden="true">→</span></button></div></article>';
 }).join(''):'<p class="review-empty">まだ追加されていません。<br>本文で気になる箇所を選び、解説の下の「身についていない」を押すと、ここに表示されます。</p>')+'</div>';
}
function openReview(kind='word'){if(isTeacher())return;reviewTab=kind;panelMode='review';active=null;selected=null;selectionPending=false;window.getSelection()?.removeAllRanges();paintText();renderNote();$('note').scrollTop=0;}
function openReviewEntry(index){
 const item=reviewEntries[index];if(!item||item.bookId!==current.id||!reviewItemEnabled(item))return;
 showSection(item.page);const note=current.notes.find(n=>n.id===item.noteId);
 if(note)choose(note);else chooseRange(item.start,item.end);
 document.querySelector('.reading-card').scrollIntoView({block:'start'});$('note').scrollTop=0;
}
$('review-open').onclick=()=>openReview('word');$('grammar-review-open').onclick=()=>openReview('grammar');
document.addEventListener('click',e=>{
 const add=e.target.closest('[data-review-add]');if(add){addReview(add.dataset.reviewAdd);return;}
 const tab=e.target.closest('[data-review-tab]');if(tab){reviewTab=tab.dataset.reviewTab;renderReview();document.getElementById('review-tab-'+reviewTab).focus();return;}
 const link=e.target.closest('[data-review-open]');if(link){openReviewEntry(+link.dataset.reviewOpen);return;}
 const remove=e.target.closest('[data-review-remove]');if(remove){const index=+remove.dataset.reviewRemove;if(reviewEntries[index]?.bookId===current.id){reviewEntries.splice(index,1);services.saveReviews(reviewEntries);renderReview();}}
});
document.addEventListener('keydown',e=>{
 if(!e.target.matches('[data-review-tab]'))return;
 if(['ArrowLeft','ArrowRight','Home','End'].includes(e.key)){e.preventDefault();reviewTab=e.key==='Home'?'grammar':e.key==='End'?'word':reviewTab==='grammar'?'word':'grammar';renderReview();document.getElementById('review-tab-'+reviewTab).focus();}
});

// 画面の分離を試すためのルーティング。認証・権限検証はサーバー実装時に行う。
let teacherView='text';
function routeParams(){return new URLSearchParams(location.hash.slice(1));}
function isTeacher(){return services.mode==='teacher';}
function kindName(kind){return kind==='word'?'単語':current.subject==='漢文'?'句法':'文法';}
function learningLabel(kind){return '身についていない'+kindName(kind);}
function categoryFor(note){return note?.reviewCategory||(note?.kind==='grammar'?'grammar':'word');}
function readingUnits(){const section=currentSection();return notesInRange(current,section.start,section.end);}
function teacherNotes(){
 const notes=notesInRange(current,0,current.text.length).filter(registeredNote);
 const unique=new Map();for(const n of notes.sort((a,b)=>Number(b.analysis==='morph')-Number(a.analysis==='morph'))){const key=n.start+':'+n.end;if(!unique.has(key))unique.set(key,n);}
 return [...unique.values()].sort((a,b)=>a.start-b.start||b.end-a.end);
}
function categoryControl(note,compact=false){
 const value=categoryFor(note);
 return '<select '+(compact?'class="category-select" ':'')+'data-category-note="'+esc(note.id)+'" aria-label="'+esc(note.quote)+'（'+(note.start+1)+'文字目）の分類"><option value="word"'+(value==='word'?' selected':'')+'>単語</option><option value="grammar"'+(value==='grammar'?' selected':'')+'>'+kindName('grammar')+'</option></select>';
}
function renderTeacherConfig(){
 if(!isTeacher())return;
 const notes=teacherNotes();
 $('teacher-config').innerHTML='<div class="teacher-config-head"><h2>'+esc(current.title)+'</h2>'+(current.subject==='古文'?'<p class="morphology-status">品詞分解は古文用辞書による候補です。語の境界・品詞・活用形を確認し、意味や解説を補ってから生徒に表示する箇所を選びます。</p>':'')+'<p>本文から登録した解説の一覧です。生徒への表示と、単語・文法・句法の分類をここで指定できます。</p><div class="explanation-settings"><span class="explanation-settings-count">生徒に解説を表示：'+notes.filter(studentNoteEnabled).length+' / '+notes.length+'箇所</span><div class="explanation-settings-actions"><button type="button" class="btn small" data-explanation-all="off">すべて外す</button><button type="button" class="btn small" data-explanation-all="on">すべて選ぶ</button></div></div></div>'+(notes.length?'<div class="teacher-table-wrap"><table class="teacher-table"><thead><tr><th scope="col" class="explanation-setting-head">生徒に解説を表示</th><th scope="col">本文の単語・まとまり</th><th scope="col">品詞・句法</th><th scope="col">活用形</th><th scope="col">この文での意味</th><th scope="col">一覧の分類</th></tr></thead><tbody>'+notes.map(n=>{
  const pos=n.pos==='漢文の語'?n.facts?.find(([key])=>key==='語の働き')?.[1]:n.pos||n.facts?.find(([key])=>['品詞','句法','文法'].includes(key))?.[1]||'解説';
  return '<tr><td class="explanation-setting-cell">'+explanationVisibilityControl(n)+'</td><td><button class="teacher-term" data-teacher-note="'+esc(n.id)+'">'+esc(n.quote)+'</button></td><td>'+esc(pos)+'</td><td>'+esc(n.form||n.facts?.find(([key])=>key==='活用形')?.[1]||'—')+'</td><td>'+formatInlineHTML(n.meaning||'未登録')+'</td><td>'+categoryControl(n,true)+'</td></tr>';
 }).join('')+'</tbody></table></div>':'<p class="empty-copy">まだ登録した解説はありません。「本文と解説」で本文の範囲を選んで登録すると、この一覧に追加されます。</p>');
}
function syncTeacherViews(){
 const teacher=isTeacher();
 document.querySelector('.workspace').hidden=teacher&&teacherView==='analysis';
 $('teacher-config').hidden=!teacher||teacherView!=='analysis';
 $('teacher-tools').hidden=!teacher;
 $('teacher-analysis').setAttribute('aria-pressed',String(teacherView==='analysis'));
 $('teacher-text').setAttribute('aria-pressed',String(teacherView==='text'));
 if(teacher)renderTeacherConfig();
}
function applyRole(){
 const teacher=isTeacher();document.body.dataset.role=teacher?'teacher':'student';
 document.title='しるべ — '+(teacher?'教員用':'生徒用');
 $('role-label').textContent=teacher?'教員用':'生徒用';
 $('import-open').hidden=!teacher;$('student-preview').hidden=!teacher;
 $('learning-controls').hidden=teacher;$('student-toolbar').hidden=teacher;document.querySelector('.library').hidden=!teacher;
 for(const dialog of document.querySelectorAll('dialog[open]'))dialog.close();
 if(!current){emptyView();return;}const routed=routeParams().get('work');if(routed&&routed!==current.id&&books.some(book=>book.id===routed))openBook(routed);else showSection(pageIndex);
}
function updateCategory(noteId,kind){
 if(!isTeacher()||!['word','grammar'].includes(kind))return;
 const note=current.notes.find(n=>n.id===noteId);if(!note)return;
 for(const n of current.notes)if(n.start===note.start&&n.end===note.end)n.reviewCategory=kind;
 for(const item of reviewEntries)if(item.bookId===current.id&&item.start===note.start&&item.end===note.end){item.kind=kind;item.key=current.id+'|'+item.noteId;item.title=reviewTitle(kind,note);}
 services.saveWork(current);renderTeacherConfig();if(active)renderNote();
}
$('teacher-analysis').onclick=()=>{teacherView='analysis';syncTeacherViews();};
$('teacher-text').onclick=()=>{teacherView='text';syncTeacherViews();};
document.addEventListener('change',e=>{const control=e.target.closest('[data-category-note]');if(control)updateCategory(control.dataset.categoryNote,control.value);});
document.addEventListener('click',e=>{const button=e.target.closest('[data-teacher-note]');if(!button||!isTeacher())return;teacherView='text';syncTeacherViews();const note=current.notes.find(n=>n.id===button.dataset.teacherNote);if(note)choose(note);document.querySelector('.reading-card').scrollIntoView({block:'start'});});
window.addEventListener('hashchange',()=>{const id=routeParams().get('work');if(!isTeacher()&&id&&id!==current.id){location.reload();return;}teacherView='text';applyRole();});
// 答えの照合は本人が行う。回答の正誤だけでリストから取り除かない。
let quizState=null;
function quizEntry(){return quizState&&reviewEntries.find(item=>item.key===quizState.key&&item.bookId===current.id&&reviewItemEnabled(item));}
function quizQuestion(item,note){
 if(item.kind==='word')return 'この文の「'+item.quote+'」は、どんな意味ですか？';
 if(current.subject==='漢文')return '「'+item.quote+'」は、どんな句法で、どう訳せますか？';
 if(note?.pos==='助動詞')return 'この文の「'+item.quote+'」の意味と、接続する形を答えてみましょう。';
 return '「'+item.quote+'」では、どんな文法が使われていますか？';
}
function renderStandardQuiz(){
 const item=quizEntry();if(!item){openReview(reviewTab);return;}
 const note=current.notes.find(n=>n.id===item.noteId);
 $('panel-label').textContent='問題で確認';$('note-close').setAttribute('aria-label','問題を閉じる');
 $('note-footer').textContent='リストから外すかどうかは、自分で選びます';
 const answer=renderQuizAnswer(note,item);
 $('note').innerHTML='<button type="button" class="quiz-back" data-quiz-back>← 一覧に戻る</button><div class="quiz-meta">'+esc(current.title)+' · '+(item.page+1)+'ページ · '+kindName(item.kind)+'</div><h3 class="quiz-question">'+esc(quizQuestion(item,note))+'</h3><blockquote class="review-context quiz-context">'+esc(item.context)+'</blockquote>'+(quizState.revealed?'<div class="quiz-response"><span>自分の答え</span><p>'+esc(quizState.answer||'頭の中で答えた')+'</p></div><div class="quiz-answer"><h4 class="quiz-answer-heading">答え・解説</h4>'+answer+'</div><div class="quiz-decision"><p>答えを確認して、自分で選んでください。</p><button type="button" class="btn primary" data-quiz-understood>もう大丈夫なのでリストから外す</button><button type="button" class="btn" data-quiz-keep>まだ残す</button></div>':'<form id="quiz-answer-form"><label class="quiz-input-label" for="quiz-answer-input">自分の答え（書かずに考えても大丈夫です）</label><textarea id="quiz-answer-input" name="answer" class="quiz-answer-input" maxlength="500" rows="3" placeholder="意味や文法を短く答えてみよう"></textarea><button type="submit" class="btn primary">答えを確認する</button></form>');
 $('note').scrollTop=0;
}
function startQuiz(index,random=false){
 if(isTeacher())return;const item=reviewEntries[index];if(!item||item.bookId!==current.id||!reviewItemEnabled(item))return;
 quizState={key:item.key,revealed:false,answer:'',random};panelMode='quiz';active=null;selected=null;paintText();renderNote();
}
document.addEventListener('submit',e=>{if(e.target.id!=='quiz-answer-form')return;e.preventDefault();if(!quizState||isTeacher())return;quizState.answer=String(new FormData(e.target).get('answer')||'').trim();quizState.revealed=true;renderQuiz();});
document.addEventListener('click',e=>{
 const button=e.target.closest('[data-quiz-start]');if(button){startQuiz(+button.dataset.quizStart);return;}
 if(handleRandomQuizClick(e))return;
 if(e.target.closest('[data-quiz-back]')||e.target.closest('[data-quiz-keep]')){const item=quizEntry();const kind=item?.kind||reviewTab;quizState=null;openReview(kind);return;}
 if(e.target.closest('[data-quiz-understood]')){const item=quizEntry();if(!item||isTeacher())return;const kind=item.kind;reviewEntries.splice(reviewEntries.indexOf(item),1);services.saveReviews(reviewEntries);quizState=null;openReview(kind);toast('リストから外しました');}
});

// 本文は縦書きを基本とし、実際に収まる段落数でページを組む。
let verticalFitTimer=null,verticalFitting=false;
function notesInRange(book,start,end){
 const notes=book.notes.filter(n=>n.start>=start&&n.end<=end&&(isTeacher()||studentNoteEnabled(n)));
 if(book.subject!=='漢文')return notes;
 const units=notes.filter(n=>n.readingUnit&&registeredNote(n));
 return notes.filter(n=>n.readingUnit||n.studentVisible===true||!units.some(u=>n.start>=u.start&&n.end<=u.end));
}
function studentGroups(){const section=currentSection();return groupStudentNotes(notesInRange(current,section.start,section.end));}
function alternativesFor(note){return studentGroups().find(group=>group.notes.some(option=>option.id===note?.id))?.notes||[];}
function renderVerticalRange(book,start,end,interactive=true){
 const available=notesInRange(book,start,end),groups=isTeacher()?available:groupStudentNotes(available),cuts=new Set([start,end]);for(const group of groups){cuts.add(group.start);cuts.add(group.end);}
 for(let pos=start;pos<end;pos++)if(/[、。「」『』\n]/.test(book.text[pos])&&(isTeacher()||!groups.some(group=>group.start<=pos&&group.end>pos))){cuts.add(pos);cuts.add(pos+1);}
 if(isTeacher()&&interactive&&selected){if(selected.start>start&&selected.start<end)cuts.add(selected.start);if(selected.end>start&&selected.end<end)cuts.add(selected.end);}
 const ordered=[...cuts].sort((a,b)=>a-b),fragment=document.createDocumentFragment();
 for(let i=0;i<ordered.length-1;i++){
  const from=ordered[i],to=ordered[i+1],value=book.text.slice(from,to),token=document.createElement('span');
  token.className='token';token.dataset.start=from;token.dataset.end=to;
  const chosen=interactive&&selected&&to>selected.start&&from<selected.end;
  if(chosen){token.classList.add('chosen');if(!isTeacher()&&active){token.dataset.selectionCategory=categoryFor(active);if(from<selected.start||to>selected.end)token.classList.add('selection-partial');}}
  if(interactive&&active?.related){const related=book.notes.find(n=>n.id===active.related);if(related&&to>related.start&&from<related.end&&!token.classList.contains('chosen'))token.classList.add('related');}
  if(book.kunten){
   let offset=from;
   for(const char of value){
    if(/[\s、。「」『』]/.test(char)){
     const last=token.lastElementChild;
     if(!isTeacher()&&/[、。]/.test(char)&&last?.classList.contains('kanbun-char')){const advance=parseFloat(last.style.getPropertyValue('--cell-advance'))||1.25,punctuation=document.createElement('span');punctuation.className='kanbun-punctuation';punctuation.textContent=char;punctuation.style.top=advance+'em';last.style.setProperty('--cell-advance',(advance+1)+'em');last.append(punctuation);}else token.append(document.createTextNode(char));
     offset+=char.length;continue;
    }
    const mark=book.kunten[offset]||{},cell=document.createElement('span');cell.className='kanbun-char source-range';cell.dataset.rangeStart=offset;cell.dataset.rangeEnd=offset+char.length;if(chosen&&offset>=selected.start&&offset<selected.end)cell.classList.add('selected-source');
    const base=document.createElement('span');base.className='source-letter';base.dataset.sourcePos=offset;base.textContent=char;cell.append(base);
    let advance=1.25;
    if(mark.okuri||mark.reading){
     const right=document.createElement('span');right.className='kunten-right'+(mark.reading?' has-reading':'');right.setAttribute('aria-hidden','true');
     if(mark.reading){const ruby=document.createElement('span');ruby.className='kunten-reading';ruby.textContent=mark.reading;right.append(ruby);}
     if(mark.okuri){const okuri=document.createElement('span');okuri.className='okurigana';okuri.textContent=mark.okuri;right.append(okuri);}
     cell.append(right);
     const readingLength=Array.from(mark.reading||'').length,okuriLength=Array.from(mark.okuri||'').length;
     advance=Math.max(advance,(readingLength?0:.55)+(readingLength+okuriLength)*.44*1.05+(readingLength&&okuriLength ? .1 : 0)+.12);
    }
    // 再読の読みと返り点は縦に積み、文字サイズに応じて間隔を確保する。
    let left=cell;
    if(mark.reread){left=document.createElement('span');left.className='kunten-left';left.setAttribute('aria-hidden','true');const reread=document.createElement('span');reread.className='kunten-reread';reread.textContent=mark.reread;left.append(reread);cell.append(left);advance=Math.max(advance,.1+Array.from(mark.reread).length*.43*1.1+(mark.kaeri ? Array.from(mark.kaeri).length*.44+.12 : 0)+.12);}
    if(mark.kaeri){const point=document.createElement('span');point.className='kaeriten'+(mark.kaeri.length>1?' compound-kaeriten':'');point.setAttribute('aria-hidden','true');point.dataset.kaeri=mark.kaeri;point.textContent=mark.kaeri.replace(/[㆐-㆟]/g,char=>'‐レ一二三四上中下甲乙丙丁天地人'[char.charCodeAt(0)-0x3190]);point.style.height=Array.from(mark.kaeri).length+'em';left.append(point);if(!mark.reread)advance=Math.max(advance,.75+Array.from(mark.kaeri).length*.44+.06);}
    cell.style.setProperty('--cell-advance',advance+'em');
    token.append(cell);offset+=char.length;
   }
  }else if(!isTeacher()){
   const bounds=[...new Set([from,to,...available.flatMap(note=>[note.start,note.end]).filter(pos=>pos>from&&pos<to)])].sort((a,b)=>a-b);
   for(let part=0;part<bounds.length-1;part++){const left=bounds[part],right=bounds[part+1],span=document.createElement('span');span.className='source-range';span.dataset.rangeStart=left;span.dataset.rangeEnd=right;span.textContent=book.text.slice(left,right);if(chosen&&left>=selected.start&&right<=selected.end)span.classList.add('selected-source');token.append(span);}
  }else token.textContent=value;
  if(interactive&&!isTeacher()&&groups.some(group=>group.start===from&&group.end===to)&&value.trim()&&!/^[、。「」『』\s]+$/.test(value)){const chosen=!!selected&&to>selected.start&&from<selected.end;token.tabIndex=0;token.setAttribute('role','button');token.setAttribute('aria-label',value.trim()+'の解説');token.setAttribute('aria-pressed',String(chosen));token.setAttribute('aria-expanded',String(chosen&&studentExplanationOpen));token.setAttribute('aria-haspopup','dialog');token.setAttribute('aria-controls','explanation');}
  // 句読点だけが次の列の先頭に送られないよう、直前の字と組む。
  const lastCell=fragment.lastChild?.lastElementChild;
  if(book.kunten&&/^[、。]+$/.test(value)&&lastCell?.classList.contains('kanbun-char')){
   const advance=parseFloat(lastCell.style.getPropertyValue('--cell-advance'))||1.25;
   token.classList.add('kanbun-punctuation');token.style.top=advance+'em';
   lastCell.style.setProperty('--cell-advance',(advance+Array.from(value).length)+'em');lastCell.append(token);
  }else fragment.append(token);
 }
 return fragment;
}
function sourceBoundary(node,offset,isEnd){
 const root=$('text');const element=node.nodeType===Node.ELEMENT_NODE?node:node.parentElement;
 const letter=element?.closest('.source-letter');if(letter&&root.contains(letter))return +letter.dataset.sourcePos+Math.min(offset,letter.textContent.length);
 const token=element?.closest('.token[data-start]');
 if(token&&root.contains(token)){
  if(token.querySelector('.source-letter'))return isEnd?+token.dataset.end:+token.dataset.start;
  const before=document.createRange();before.selectNodeContents(token);try{before.setEnd(node,offset);}catch{return isEnd?+token.dataset.end:+token.dataset.start;}
  return Math.min(+token.dataset.end,+token.dataset.start+before.toString().length);
 }
 if(node===root){const child=root.childNodes[offset];if(child?.dataset?.start!==undefined)return +child.dataset.start;return currentSection().end;}
 return isEnd?currentSection().end:currentSection().start;
}
function originalChunks(book){return sourcePagesFor(book);}
function splitVerticalChunk(book,part,measure,width,height){
 const pages=[];let start=part.start;
 const safe=end=>!book.notes.some(n=>registeredNote(n)&&n.readingUnit&&n.start<end&&n.end>end);
 while(start<part.end){
  const candidates=[];for(let end=start+1;end<=part.end;end++)if(safe(end)&&(/[。！？\n]/.test(book.text[end-1])||end===part.end))candidates.push(end);
  const test=(end,h=height)=>{measure.style.height=h+'px';measure.replaceChildren(renderVerticalRange(book,start,end,false));return measure.scrollWidth<=width+2&&measure.scrollHeight<=h+2;};
  let low=0,high=candidates.length-1,best=-1;
  while(low<=high){const mid=(low+high)>>1;if(test(candidates[mid])){best=mid;low=mid+1;}else high=mid-1;}
  let end=best>=0?candidates[best]:start,extraHeight;
  if(end===start){
   const words=[];for(let pos=start+1;pos<=part.end;pos++)if(safe(pos))words.push(pos);
   low=0;high=words.length-1;best=-1;
   while(low<=high){const mid=(low+high)>>1;if(test(words[mid])){best=mid;low=mid+1;}else high=mid-1;}
   if(best>=0)end=words[best];else{end=words[0]||part.end;extraHeight=height;while(!test(end,extraHeight)&&extraHeight<32000)extraHeight*=2;}
  }
  pages.push({start,end,label:part.label,translation:part.translation,readingText:part.readingText,extraHeight,partial:true});start=end;
 }
 return pages;
}
function buildVerticalPages(book,width,height){
 const measure=document.createElement('div');measure.className=$('text').className+' vertical-measure';measure.dataset.subject=book.subject;
 measure.style.width=width+'px';measure.style.height=height+'px';measure.setAttribute('aria-hidden','true');document.body.append(measure);
 const fits=(start,end)=>{measure.style.height=height+'px';measure.replaceChildren(renderVerticalRange(book,start,end,false));return measure.scrollWidth<=width+2&&measure.scrollHeight<=height+2;};
 const result=[];
 try{
  const chunks=originalChunks(book).map(p=>({...p}));
  // 段落間の改行も測定に含め、次ページの先頭には持ち越さない。
  chunks.forEach((p,i)=>{if(i===0)p.start=0;p.end=chunks[i+1]?.start??book.text.length;});
  for(const part of chunks){
   const previous=result[result.length-1];
   if(previous&&!previous.partial&&fits(previous.start,part.end)){previous.end=part.end;previous.translation=[previous.translation,part.translation].filter(Boolean).join('\n\n');previous.readingText=[previous.readingText,part.readingText].filter(Boolean).join('\n');}
   else if(fits(part.start,part.end))result.push({...part});
   else result.push(...splitVerticalChunk(book,part,measure,width,height));
  }
 }finally{measure.remove();}
 // 改行も原文の位置として保持し、範囲選択の位置をずらさない。
 if(result.length){result[0].start=0;for(let i=1;i<result.length;i++)result[i].start=result[i-1].end;result[result.length-1].end=book.text.length;}
 return result;
}
function fitVerticalPages(){
 clearTimeout(verticalFitTimer);verticalFitTimer=null;if(verticalFitting||!current)return;
 const paper=$('text');if(!paper.getClientRects().length||!paper.clientWidth)return;
 verticalFitting=true;
 try{
  const style=getComputedStyle(paper),width=paper.clientWidth,height=Math.floor(Math.min(620,Math.max(340,innerHeight*.58)));
  const key=[width,height,style.fontSize,style.lineHeight,current.notes.length].join('|');
  const anchor=selected?.start??currentSection()?.start??0,state={mode:panelMode,note:active,range:selected};
  let pages=current.verticalCache?.key===key?current.verticalCache.pages:buildVerticalPages(current,width,height);
  if(!pages.length)return;current.verticalCache={key,pages,height};sectionList=pages;
  const index=pages.findIndex(p=>anchor>=p.start&&anchor<p.end);showSection(index<0?0:index);
  panelMode=state.mode;active=state.note;selected=state.range;paintText();renderNote();
  for(const item of reviewEntries)if(item.bookId===current.id){const page=sectionList.findIndex(p=>item.start>=p.start&&item.start<p.end);if(page>=0)item.page=page;}
 }finally{verticalFitting=false;}
}
function scheduleVerticalFit(){clearTimeout(verticalFitTimer);verticalFitTimer=setTimeout(fitVerticalPages,70);}
const paperObserver=new ResizeObserver(scheduleVerticalFit);paperObserver.observe($('text'));
window.addEventListener('resize',scheduleVerticalFit);
// 語句の解説は本文の配置を変えず、その場で開く。
let bubbleKey='',bubbleExpanded=false,bubblePage=0,lastTextPoint=null,bubblePositionFrame=null;
function renderNote(){
 const waiting=panelMode==='note'&&!!selected&&!isTeacher()&&!studentExplanationOpen;
 const popup=panelMode==='note'&&!!selected&&!waiting,panel=$('explanation');
 panel.classList.toggle('reading-bubble',popup);
 document.querySelector('.workspace').classList.toggle('has-explanation',false);
 if(!popup){panel.style.removeProperty('left');panel.style.removeProperty('top');panel.style.removeProperty('width');panel.removeAttribute('role');if(waiting){panel.hidden=true;$('note').replaceChildren();return;}renderLegacyNote();return;}
 const key=current.id+'|'+selected.start+'|'+selected.end+'|'+(active?.id||'');
 if(key!==bubbleKey){bubbleKey=key;bubbleExpanded=false;bubblePage=0;}
 panel.hidden=false;panel.setAttribute('role','dialog');panel.setAttribute('aria-label','選択した語句の解説');
 $('panel-label').textContent=bubbleExpanded?'詳しい解説':'語句の解説';$('note-close').setAttribute('aria-label','解説を閉じる');
 const quote=current.text.slice(selected.start,selected.end),parts=[];
 if(active){
  parts.push({type:'title',text:quote});
  const facts=active.facts||[];
  const essential=facts.filter(([label])=>['品詞','句法','文法','形','活用形','接続'].includes(label)).slice(0,current.subject==='漢文'?1:2);
  if(bubbleExpanded){
   const alternatives=active.otherMeanings||[];
   alternatives.forEach((item,index)=>parts.push({label:(item.term?'構成語「'+item.term+'」の別の意味':'ほかの意味・用法')+(alternatives.length>1?' '+(index+1):''),text:item.meaning+(item.usage?'\n'+item.usage:'')}));
   if(active.detail)parts.push({label:'読み解くポイント',text:active.detail});
   for(const [label,value] of facts)parts.push({label,text:value});
   if(active.evidence)parts.push({label:'手がかり',text:active.evidence});
  }else{
   if(active.reading)parts.push({type:'reading',text:active.reading});
   parts.push({label:'この文での意味',text:active.meaning});
   for(const [label,value] of essential)parts.push({label,text:value});
  }
 }else{
  parts.push({type:'title',text:quote});
  const words=current.notes.filter(n=>n.analysis==='morph'&&n.start<selected.end&&n.end>selected.start).sort((a,b)=>a.start-b.start);
  if(words.length)for(const word of words)parts.push({label:word.quote,text:word.pos+(word.form?'・'+word.form:'')+'。'+word.meaning});
  else parts.push({text:isTeacher()?'この範囲に解説を登録できます。':'この範囲に対応する解説は、まだ登録されていません。'});
 }
 const options=!isTeacher()&&active?alternativesFor(active):[];
 const chooser=options.length>1?'<label class="bubble-note-chooser" data-category="'+categoryFor(active)+'">この箇所の解説（'+options.length+'件）<select id="bubble-note-choice" aria-label="表示する解説">'+options.map(note=>'<option value="'+esc(note.id)+'"'+(note.id===active.id?' selected':'')+'>'+esc(kindName(categoryFor(note))+'：'+note.quote)+'</option>').join('')+'</select></label>':'';
 const width=Math.min(364,innerWidth-24),height=Math.max(140,Math.min(280,innerHeight-(chooser?330:260)));
 panel.style.width=width+'px';
 $('note').innerHTML=chooser+'<div class="bubble-copy" style="height:'+height+'px"></div><div class="bubble-pager" hidden></div><div class="bubble-actions">'+(active?'<button type="button" class="btn small" id="bubble-detail" aria-expanded="'+bubbleExpanded+'">'+(bubbleExpanded?'要点に戻る':'詳しく見る')+'</button>':'')+(active?reviewActions():isTeacher()?'<button class="btn small" id="add-annotation">この箇所に解説を登録</button>':'')+'</div>';
 const richParts=parts.map(part=>{if(part.type==='title'||part.type==='reading')return part;const parsed=parseInline(part.text);return {...part,text:parsed.text,emphasis:parsed.runs.filter(run=>run.bold||run.red)};});
 const copy=panel.querySelector('.bubble-copy'),pages=paginateBubble(richParts,copy);
 bubblePage=Math.min(bubblePage,pages.length-1);copy.replaceChildren(bubbleFragment(pages[bubblePage]));
 const pager=panel.querySelector('.bubble-pager');
 if(pages.length>1){pager.hidden=false;pager.innerHTML='<button type="button" class="bubble-prev" aria-label="解説の前のページ"'+(bubblePage===0?' disabled':'')+'>前へ</button><span>'+(bubblePage+1)+' / '+pages.length+'</span><button type="button" class="bubble-next" aria-label="解説の次のページ"'+(bubblePage===pages.length-1?' disabled':'')+'>次へ</button>';}
 for(const token of $('text').querySelectorAll('.token.chosen')){token.setAttribute('aria-haspopup','dialog');token.setAttribute('aria-expanded','true');token.setAttribute('aria-controls','explanation');}
 positionReadingBubble();
}
function bubbleFragment(parts){
 const fragment=document.createDocumentFragment();
 for(const part of parts){
  const node=document.createElement(part.label?'section':part.type==='title'?'h3':'p');node.className=part.label?'bubble-field':'bubble-'+(part.type||'paragraph');
  if(part.label){const label=document.createElement('h4'),value=document.createElement('p');label.className='bubble-field-label';label.textContent=part.label+(part.continued?'（続き）':'');value.className='bubble-field-value';value.innerHTML=formatInlineHTML(part.text,part.emphasis||[]);node.append(label,value);}else if(part.emphasis)node.innerHTML=formatInlineHTML(part.text,part.emphasis);else node.textContent=part.text;
  fragment.append(node);
 }
 return fragment;
}
function paginateBubble(parts,copy){
 const rect=copy.getBoundingClientRect(),measure=document.createElement('div');measure.className='bubble-copy bubble-measure';measure.style.width=rect.width+'px';measure.style.height=rect.height+'px';measure.setAttribute('aria-hidden','true');document.body.append(measure);
 const pages=[];let page=[];
 const fits=items=>{measure.replaceChildren(bubbleFragment(items));return measure.scrollWidth<=measure.clientWidth&&measure.scrollHeight<=measure.clientHeight;};
 try{
  for(const part of parts){
   let chars=Array.from(part.text),continued=false,offset=0;
   while(chars.length){
    if(fits([...page,{...sliceFormattedPart(part,offset,part.text.length),continued}])){page.push({...sliceFormattedPart(part,offset,part.text.length),continued});break;}
    let low=1,high=chars.length,best=0;
    while(low<=high){const mid=(low+high)>>1;if(fits([...page,{...sliceFormattedPart(part,offset,offset+chars.slice(0,mid).join('').length),continued}])){best=mid;low=mid+1;}else high=mid-1;}
    if(!best&&page.length){pages.push(page);page=[];continue;}
    best=Math.max(1,best);const length=chars.slice(0,best).join('').length;page.push({...sliceFormattedPart(part,offset,offset+length),continued});offset+=length;chars=chars.slice(best);continued=true;pages.push(page);page=[];
   }
  }
  if(page.length)pages.push(page);
 }finally{measure.remove();}
 return pages.length?pages:[[]];
}
function positionReadingBubble(){
 const panel=$('explanation');if(panel.hidden||!panel.classList.contains('reading-bubble'))return;
 const rects=[...$('text').querySelectorAll('.token.chosen')].flatMap(token=>[...token.getClientRects()]).filter(r=>r.width&&r.height);
 if(!rects.length)return;
 const point=lastTextPoint;
 const distance=r=>point?Math.hypot(Math.max(r.left-point.x,0,point.x-r.right),Math.max(r.top-point.y,0,point.y-r.bottom)):0;
 rects.sort((a,b)=>distance(a)-distance(b));const anchor=rects[0];
 const margin=12,gap=24,w=panel.offsetWidth,h=panel.offsetHeight,dock=document.querySelector('.reading-dock').getBoundingClientRect();
 const bottom=Math.min(innerHeight-margin,dock.top-margin),maxTop=Math.max(margin,bottom-h),maxLeft=innerWidth-margin-w;
 const cy=point?Math.max(anchor.top,Math.min(anchor.bottom,point.y)):(anchor.top+anchor.bottom)/2;
 const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
 const options=[{side:'right',x:anchor.left-w-gap,y:cy-h/2},{side:'left',x:anchor.right+gap,y:cy-h/2},{side:'bottom',x:anchor.left-w/2,y:anchor.top-h-gap},{side:'top',x:anchor.left-w/2,y:anchor.bottom+gap}];
 for(const option of options){option.left=clamp(option.x,margin,maxLeft);option.top=clamp(option.y,margin,maxTop);option.overlap=rects.reduce((sum,r)=>sum+Math.max(0,Math.min(r.right,option.left+w+10)-Math.max(r.left,option.left-10))*Math.max(0,Math.min(r.bottom,option.top+h+8)-Math.max(r.top,option.top-8)),0);option.shift=Math.abs(option.left-option.x)+Math.abs(option.top-option.y);}
 options.sort((a,b)=>a.overlap-b.overlap||a.shift-b.shift);const placed=options[0];
 panel.style.left=placed.left+'px';panel.style.top=placed.top+'px';panel.dataset.tail=placed.side;
 panel.style.setProperty('--tail-y',clamp(cy-placed.top,28,h-28)+'px');panel.style.setProperty('--tail-x',clamp((anchor.left+anchor.right)/2-placed.left,28,w-28)+'px');
}
$('text').addEventListener('pointerdown',e=>{lastTextPoint={x:e.clientX,y:e.clientY};},{capture:true});
document.addEventListener('pointerdown',e=>{
 if(panelMode!=='note'||!selected||document.querySelector('dialog[open]'))return;
 if(!$('explanation').contains(e.target)&&!$('text').contains(e.target))closeNote();
});
$('text').addEventListener('click',e=>{if(!e.target.closest('.token[role="button"]')&&selected)closeNote();});
document.addEventListener('change',e=>{if(isTeacher()||e.target.id!=='bubble-note-choice')return;const note=alternativesFor(active).find(note=>note.id===e.target.value);if(note){choose(note);$('bubble-note-choice')?.focus({preventScroll:true});}});
document.addEventListener('click',e=>{
 if(e.target.closest('#bubble-detail')){bubbleExpanded=!bubbleExpanded;bubblePage=0;renderNote();$('bubble-detail')?.focus({preventScroll:true});}
 if(e.target.closest('.bubble-next,.bubble-prev')){bubblePage+=e.target.closest('.bubble-next')?1:-1;renderNote();$('explanation').querySelector('.bubble-next:not(:disabled),.bubble-prev:not(:disabled)')?.focus({preventScroll:true});}
});
window.addEventListener('scroll',()=>{
 if(!$('explanation').classList.contains('reading-bubble')||!selected)return;
 cancelAnimationFrame(bubblePositionFrame);bubblePositionFrame=requestAnimationFrame(()=>{
  if(panelMode!=='note'||!selected||!$('explanation').classList.contains('reading-bubble'))return;
  const visible=[...$('text').querySelectorAll('.token.chosen')].some(token=>[...token.getClientRects()].some(r=>r.bottom>0&&r.top<innerHeight-80));
  if(visible)positionReadingBubble();else closeNote();
 });
},{passive:true});

// この作品で本人が追加した項目だけを、一巡するまで重複なく出題する。
let randomSession=null;
function randomReviewEntries(){return reviewEntries.filter(item=>item.bookId===current.id&&reviewItemEnabled(item));}
function shuffledReviewKeys(entries){
 const keys=entries.map(item=>item.key);
 for(let i=keys.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[keys[i],keys[j]]=[keys[j],keys[i]];}
 return keys;
}
function startRandomReview(){
 if(isTeacher())return;
 const keys=shuffledReviewKeys(randomReviewEntries());
 randomSession={bookId:current.id,keys,total:keys.length,drawn:0};nextRandomReview();
}
function nextRandomReview(){
 if(!randomSession||randomSession.bookId!==current.id)return;
 while(randomSession.keys.length){
  const key=randomSession.keys.shift(),index=reviewEntries.findIndex(item=>item.key===key&&item.bookId===current.id&&reviewItemEnabled(item));
  if(index<0)continue;randomSession.drawn++;startQuiz(index,true);return;
 }
 quizState={key:null,random:true};panelMode='quiz';active=null;selected=null;
 window.getSelection()?.removeAllRanges();paintText();renderNote();
}
function renderQuiz(){
 if(quizState?.random&&!quizEntry()){renderRandomReviewStatus();return;}
 renderStandardQuiz();if(!quizState?.random)return;
 $('panel-label').textContent='ランダムに確認';
 $('note-footer').textContent='残すか外すかを選ぶと、次の問題へ進みます';
 const back=$('note').querySelector('[data-quiz-back]');if(back)back.textContent='← ランダム確認を終了';
 const heading=$('note').querySelector('.quiz-question');
 if(heading)heading.insertAdjacentHTML('beforebegin','<div class="random-progress">'+randomSession.drawn+' / '+randomSession.total+'問</div>');
 const remove=$('note').querySelector('[data-quiz-understood]'),keep=$('note').querySelector('[data-quiz-keep]');
 if(remove)remove.textContent='もう大丈夫なので外して次へ';if(keep)keep.textContent='まだ残して次へ';
}
function renderRandomReviewStatus(){
 const count=randomReviewEntries().length,empty=!randomSession?.total;
 $('panel-label').textContent='ランダムに確認';$('note-close').setAttribute('aria-label','ランダム確認を閉じる');
 $('note-footer').textContent='リストから外す項目は、自分で選びます';
 $('note').innerHTML='<h3 class="random-result-title">'+(empty?'まだ確認する項目がありません':randomSession.drawn+'問を確認しました')+'</h3><p class="random-result-copy">'+(empty?'本文の語句を選び、「身についていない」を押すと、単語や'+(current.subject==='漢文'?'句法':'文法')+'を混ぜて確認できます。':count?'この作品のリストには、'+count+'件残っています。':'この作品のリストは空になりました。')+'</p><div class="random-result-actions">'+(!empty&&count?'<button type="button" class="btn random-restart" data-random-restart>もう一度ランダムに確認</button>':'')+'<button type="button" class="btn" data-random-close>本文に戻る</button></div>';
 $('note').scrollTop=0;
}
function handleRandomQuizClick(e){
 if(!quizState?.random)return false;
 if(e.target.closest('[data-quiz-back]')){randomSession=null;quizState=null;closeNote();return true;}
 if(e.target.closest('[data-quiz-keep]')){nextRandomReview();return true;}
 if(e.target.closest('[data-quiz-understood]')){
  const item=quizEntry();if(!item||isTeacher())return true;
  const index=reviewEntries.findIndex(entry=>entry.key===item.key&&entry.bookId===current.id);
  if(index>=0)reviewEntries.splice(index,1);services.saveReviews(reviewEntries);nextRandomReview();return true;
 }
 return false;
}
$('random-review-open').onclick=startRandomReview;
document.addEventListener('click',e=>{
 if(e.target.closest('[data-random-restart]'))startRandomReview();
 if(e.target.closest('[data-random-close]')){randomSession=null;quizState=null;closeNote();}
});

// 教員が指定した範囲だけを、生徒が調べられるようにする。
function studentNoteEnabled(note){return registeredNote(note)&&note.studentVisible!==false;}
function reviewItemEnabled(item){
 const book=books.find(book=>book.id===item.bookId),note=book?.notes.find(note=>note.id===item.noteId);
 return studentNoteEnabled(note);
}
function explanationVisibilityControl(note){
 return '<input type="checkbox" class="explanation-checkbox" data-explanation-note="'+esc(note.id)+'" aria-label="'+esc(note.quote)+'（'+(note.start+1)+'文字目）の解説を生徒に表示"'+(studentNoteEnabled(note)?' checked':'')+'>';
}
function setExplanationVisibility(noteId,enabled){
 if(!isTeacher())return;
 const note=current.notes.find(note=>note.id===noteId);if(!note)return;
 for(const same of current.notes)if(same.start===note.start&&same.end===note.end)same.studentVisible=enabled;
 current.verticalCache=null;services.saveWork(current);renderTeacherConfig();
 if(selected){paintText();renderNote();}scheduleVerticalFit();
}
function setAllExplanationVisibility(enabled){
 if(!isTeacher())return;
 const ranges=new Set(teacherNotes().map(note=>note.start+':'+note.end));
 for(const note of current.notes)if(!enabled||ranges.has(note.start+':'+note.end))note.studentVisible=enabled;
 current.verticalCache=null;services.saveWork(current);renderTeacherConfig();
 if(selected){paintText();renderNote();}scheduleVerticalFit();
}
// 漢文は、句法に含まれる細かい分析を生徒の独立した選択肢にしない。
for(const book of books){
 const units=book.subject==='漢文'?book.notes.filter(note=>note.readingUnit):[];
 for(const note of book.notes)if(note.studentVisible===undefined)note.studentVisible=note.readingUnit||!units.some(unit=>note.start>=unit.start&&note.end<=unit.end);
}
document.addEventListener('change',event=>{
 const checkbox=event.target.closest('[data-explanation-note]');
 if(checkbox)setExplanationVisibility(checkbox.dataset.explanationNote,checkbox.checked);
});
document.addEventListener('click',event=>{
 const button=event.target.closest('[data-explanation-all]');
 if(button)setAllExplanationVisibility(button.dataset.explanationAll==='on');
});

function synchronizeReviewRanges(){for(const item of reviewEntries){if(item.bookId!==current.id)continue;const note=current.notes.find(note=>note.id===item.noteId);if(note){item.start=note.start;item.end=note.end;item.quote=note.quote;item.meaning=note.meaning;item.kind=categoryFor(note);item.title=reviewTitle(item.kind,note);const page=pageForNote(note);if(page>=0)item.page=page;}}services.saveReviews(reviewEntries);}
services.installEditor?.({getCurrent:()=>current,books,openBook,paintText,renderNote,renderTeacherConfig,showAnalysis:()=>{teacherView='analysis';syncTeacherViews();},choose,getActive:()=>active,getSelected:()=>selected,scheduleVerticalFit,toast});
openBook(routeParams().get('work')||books[0]?.id);applyRole();requestAnimationFrame(fitVerticalPages);

}
