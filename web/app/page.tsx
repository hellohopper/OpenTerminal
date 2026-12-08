import {cookies} from 'next/headers';
import {redirect} from 'next/navigation';
import {authConfig,validSession,SESSION_COOKIE} from '../lib/session';
import {terminalDestination} from '../lib/research-link';
import TerminalClient from '../components/TerminalClient';
export const dynamic='force-dynamic';
export default async function Home({searchParams}:{searchParams:Promise<Record<string,string|string[]|undefined>>}){
 let authorized=false;
 try{authorized=validSession((await cookies()).get(SESSION_COOKIE)?.value,authConfig());}catch{}
 if(!authorized){
  const query=new URLSearchParams();
  const original=await searchParams;
  for(const key of ['research','recordKind','recordId','paragraph','inbox']) {
   const value=original[key];
   if(typeof value==='string')query.set(key,value);
  }
  const destination=terminalDestination(query);
  redirect(destination==='/'?'/login':`/login${destination.slice(1)}`);
 }
 return <TerminalClient/>;
}
