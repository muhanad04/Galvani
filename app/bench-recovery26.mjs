import {parseFile} from './model.mjs';
import {askTo} from './ask.mjs';

// Each standalone filename or hosted path owns one draft on this browser.
// Saving a portable file and closing an in-app replacement make the draft obsolete.
export function mountBenchRecovery(context,{onDiscard,discardAnchor}){
  const doc=context.ownerDocument,win=doc.defaultView;
  const key='galvani.bench-draft.v1:'+win.location.pathname;
  const host=doc.createElement('section');host.className='g26-bench-draft';host.dataset.benchDraft='';host.setAttribute('aria-label','Local bench draft');host.hidden=true;
  const note=doc.createElement('span');note.id='g26-draft-note';
  const discard=doc.createElement('button');discard.type='button';discard.textContent='Discard draft';
  // Lives in the status bar, so the first edit never moves the board.
  host.append(note,discard);context.insertBefore(host,context.lastElementChild);
  let stored=null, available=true, issue='', recovered=false, unsaved=false, listening=false, lastFile=null,lastBaseline=null;
  const unload=e=>{e.preventDefault();e.returnValue=true;};
  discard.addEventListener('click',async()=>{
    if(!await askTo('Discard draft','Discard the draft?','The bench returns to the last version you opened or saved.'))return;
    onDiscard();discardAnchor?.focus();
  });
  function read(){
    try{stored=win.localStorage.getItem(key);}
    catch{available=false;return null;}
    if(stored===null)return null;
    try{
      const draft=JSON.parse(stored);
      if(typeof draft?.file!=='string'||typeof draft?.baseline!=='string'||draft.file===draft.baseline)throw Error('invalid draft');
      return {state:parseFile(draft.file),baseline:parseFile(draft.baseline)};
    }catch{
      issue='Could not restore the draft. Save the bench to keep a copy.';
      return null;
    }
  }
  function sync(file,baseline){
    if(lastFile===file&&lastBaseline===baseline)return;
    lastFile=file;lastBaseline=baseline;
    unsaved=file!==baseline;
    if(available){
      try{
        const current=win.localStorage.getItem(key);
        if(current!==stored){
          available=false;issue='Another tab changed the draft. Save the bench to keep these edits.';
        }else{
          const next=unsaved?JSON.stringify({file,baseline}):null;
          if(next!==stored&&(unsaved||!issue)){
            if(next===null)win.localStorage.removeItem(key);else win.localStorage.setItem(key,next);
            stored=next;issue='';
          }
        }
      }catch{
        available=false;issue='Draft unavailable. Save the bench before leaving.';
      }
    }
    if(listening!==unsaved){
      listening=unsaved;
      win[listening?'addEventListener':'removeEventListener']('beforeunload',unload);
    }
    const text=issue||(!available?'Draft unavailable. Save the bench before leaving.':unsaved?
      recovered?'Draft restored. Power is off.':'Draft saved in this browser.':'');
    host.hidden=!text;host.dataset.problem=String(Boolean(issue)||!available);
    discard.hidden=!unsaved;
    if(note.textContent!==text)note.textContent=text;
  }
  return {read,sync,markRecovered(){recovered=true},resetNotice(){recovered=false;}};
}

export function benchShortFeedback(){
  let last='',lastNote='';
  return (status,short,normalNote,ready)=>{
    const changed=short!==last;
    if(changed||normalNote!==lastNote&&normalNote!==short){
      const next=changed&&short?short:changed&&last&&ready?normalNote+' Supply short cleared.':normalNote;
      if(status.textContent!==next)status.textContent=next;
    }
    last=short;lastNote=normalNote;
  };
}
