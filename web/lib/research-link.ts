export type ResearchTarget={kind:string;id:number;paragraph?:string};
export function researchLink(symbol:string,target?:ResearchTarget){const p=new URLSearchParams({research:symbol});if(target){p.set('recordKind',target.kind);p.set('recordId',String(target.id));if(target.paragraph)p.set('paragraph',target.paragraph);}return `/?${p}`;}
export function readResearchLink(search:string){const p=new URLSearchParams(search),symbol=p.get('research'),id=Number(p.get('recordId')),kind=p.get('recordKind'),paragraph=p.get('paragraph');return {symbol,target:kind&&id>0&&Number.isSafeInteger(id)?{kind,id,...(paragraph&&/^P\d+$/.test(paragraph)?{paragraph}: {})}:null};}

/** Sign-in can resume a known terminal link without accepting a redirect URL. */
export function terminalDestination(query: URLSearchParams): string {
  const {symbol, target} = readResearchLink(query.toString());
  if (symbol && /^[A-Z0-9.^=&-]{1,20}$/i.test(symbol)) {
    const safeTarget = target && /^[a-z-]{1,64}$/.test(target.kind) ? target : undefined;
    return researchLink(symbol, safeTarget);
  }
  return query.get('inbox') === '1' ? '/?inbox=1' : '/';
}
