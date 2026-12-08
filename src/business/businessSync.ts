const eventName='clinivol-business-updated',channelName='clinivol-shared-business';
/** Invalidate projections only. No role, permission or business payload travels through the channel. */
export function publishBusinessChange(){window.dispatchEvent(new Event(eventName));const c=new BroadcastChannel(channelName);c.postMessage('changed');c.close();}
export function subscribeBusinessChanges(refresh:()=>void){const c=new BroadcastChannel(channelName),visible=()=>{if(!document.hidden)refresh()};c.onmessage=visible;window.addEventListener(eventName,visible);document.addEventListener('visibilitychange',visible);return()=>{c.close();window.removeEventListener(eventName,visible);document.removeEventListener('visibilitychange',visible)};}
