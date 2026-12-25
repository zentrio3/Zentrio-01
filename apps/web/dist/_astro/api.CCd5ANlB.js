import{c}from"./createLucideIcon.BrSnGsJb.js";/**
 * @license lucide-react v1.33.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const d=[["path",{d:"m12 19-7-7 7-7",key:"1l729n"}],["path",{d:"M19 12H5",key:"x3x0zl"}]],p=c("arrow-left",d);/**
 * @license lucide-react v1.33.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const f=[["rect",{width:"18",height:"11",x:"3",y:"11",rx:"2",ry:"2",key:"1w4ew1"}],["path",{d:"M7 11V7a5 5 0 0 1 10 0v4",key:"fwvmzm"}]],l=c("lock",f);/**
 * @license lucide-react v1.33.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const h=[["path",{d:"M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z",key:"oel41y"}]],m=c("shield",h);/**
 * @license lucide-react v1.33.0 - ISC
 *
 * This source code is licensed under the ISC license.
 * See the LICENSE file in the root directory of this source tree.
 */const k=[["path",{d:"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2",key:"1yyitq"}],["path",{d:"M16 3.128a4 4 0 0 1 0 7.744",key:"16gr8j"}],["path",{d:"M22 21v-2a4 4 0 0 0-3-3.87",key:"kshegd"}],["circle",{cx:"9",cy:"7",r:"4",key:"nufk8"}]],w=c("users",k);function r(e){if(typeof document>"u")return"";const n=`${e}=`,o=document.cookie?document.cookie.split("; "):[];for(const t of o)if(t.startsWith(n))return decodeURIComponent(t.slice(n.length));return""}async function u(){let e=r("csrfToken");if(e)return e;try{await fetch("/api/auth/csrf-token",{credentials:"include"}),e=r("csrfToken")}catch{}return e}async function C(e,n={}){const o=(n.method||"GET").toUpperCase(),t=new Headers(n.headers||{});if(!["GET","HEAD","OPTIONS"].includes(o)){const s=await u();s&&!t.has("X-CSRF-Token")&&t.set("X-CSRF-Token",s),!(n.body instanceof FormData)&&!t.has("Content-Type")&&t.set("Content-Type","application/json")}const a=await fetch(e,{...n,method:o,credentials:"include",headers:t}),i=await a.json().catch(()=>({}));return{ok:a.ok,status:a.status,data:i}}export{p as A,l as L,m as S,w as U,C as a};
