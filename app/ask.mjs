// One in-app question box in place of window.confirm(), which freezes the page,
// ignores the interface styling and offers no choice beyond OK and Cancel.
let box=null;
function build(doc){
  const d=doc.createElement('dialog');d.id='ask-dialog';d.className='ask';
  d.setAttribute('aria-labelledby','ask-title');d.setAttribute('aria-describedby','ask-text');
  const title=doc.createElement('h2'),text=doc.createElement('p'),bar=doc.createElement('div');
  title.id='ask-title';text.id='ask-text';bar.className='ask-actions';
  d.append(title,text,bar);doc.body.append(d);
  return {d,title,text,bar};
}
/**
 * Ask a question and resolve to the chosen action's id, or null when dismissed.
 * actions: [{id,label,kind}] where kind is 'primary', 'danger' or omitted.
 * The first action has focus, so Enter takes it; Escape always means Cancel.
 */
export function ask({title,text,actions,cancel='Cancel'},doc=document){
  box??=build(doc);
  const {d}=box;
  if(d.open)return Promise.resolve(null);
  box.title.textContent=title;box.text.textContent=text;
  return new Promise(resolve=>{
    // Answer on the click itself. The close event arrives a task later, by which
    // time the box may already be open again with the next question.
    const finish=answer=>{d.removeEventListener('close',dismissed);if(d.open)d.close();resolve(answer);};
    const dismissed=()=>{if(!d.open)finish(null);};
    const button=(label,kind,answer)=>{
      const b=doc.createElement('button');b.type='button';b.textContent=label;
      if(kind)b.dataset.kind=kind;if(answer)b.dataset.answer=answer;
      b.addEventListener('click',()=>finish(answer));return b;
    };
    box.bar.replaceChildren(...actions.map(a=>button(a.label,a.kind,a.id)),button(cancel,'quiet',null));
    d.addEventListener('close',dismissed);
    d.showModal();box.bar.firstElementChild.focus();
  });
}
/** Two-way question: resolves true only when the named action is chosen. */
export const askTo=async(label,title,text,kind='danger')=>
  await ask({title,text,actions:[{id:'yes',label,kind}]})==='yes';
