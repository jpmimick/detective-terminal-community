/* Derive a spoiler-safe review from the existing save. No new save keys/schema.
 * A historical solved flag alone is not sufficient to reveal a reconstruction.
 * Correctness is evaluated only after a recorded closure, never exposed for
 * individual selections on an open case. */
export function conclusionReview(pack,state,truth){
 const choices=pack.questions.map(q=>({id:q.id,label:q.label,option:q.options.find(o=>o.id===state.answers?.[q.id])||null}));
 const answered=choices.filter(q=>q.option!==null).length;
 const accepted=Boolean(state.solved&&answered===choices.length&&choices.every(q=>q.option.id===truth.answers?.[q.id]));
 const opened=new Set(state.opened||[]),cited=new Set(state.cited||[]);
 const reviewed=pack.records.filter(r=>opened.has(r.id)&&(r.access==='starting'||(state.retrieved||[]).includes(r.id)));
 return {answered,total:choices.length,accepted,needsReview:Boolean(state.solved&&!accepted),
  choices:accepted?choices.map(q=>({label:q.label,answer:q.option.label})):[],
  reconstruction:accepted?truth.reconstruction:'',
  citations:reviewed.map(r=>({id:r.id,title:r.title,selected:cited.has(r.id)})),
  selected:reviewed.filter(r=>cited.has(r.id)).length,minimum:truth.minEvidence||3};
}
