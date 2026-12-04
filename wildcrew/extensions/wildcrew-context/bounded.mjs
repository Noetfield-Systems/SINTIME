export function boundedHistory(messages,tokenBudget=12000){
  if(!Array.isArray(messages)||!Number.isFinite(tokenBudget)||tokenBudget<1)throw Error("invalid context input");
  // UTF-8 serialized byte count plus envelope overhead: conservative proxy,
  // not model tokenizer. Host reserves pending current turn separately.
  const cost=m=>Array.from(JSON.stringify(m)).reduce((n,c)=>{const x=c.codePointAt(0);return n+(x<=127?1:x<=2047?2:x<=65535?3:4)},16);
  const limit=Math.min(6000,Math.floor(tokenBudget*.55));
  const starts=messages.flatMap((m,i)=>m.role==="user"?[i]:[]);
  if(!starts.length){const total=messages.reduce((n,m)=>n+cost(m),0);if(total>limit)throw Error("unpartitioned history exceeds budget");return {messages,estimatedTokens:total}}
  const prefix=messages.slice(0,starts[0]);let total=prefix.reduce((n,m)=>n+cost(m),0);
  if(total>limit)throw Error("required leading history exceeds budget");
  let cut=messages.length;
  for(let i=starts.length-1;i>=0;i--){const end=i+1<starts.length?starts[i+1]:messages.length;const size=messages.slice(starts[i],end).reduce((n,m)=>n+cost(m),0);if(total+size>limit)break;total+=size;cut=starts[i]}
  return {messages:[...prefix,...messages.slice(cut)],estimatedTokens:total};
}
