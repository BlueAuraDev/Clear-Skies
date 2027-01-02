import { parseHTML } from "linkedom/worker";
const DAY=86400000;
const base="https://www.ofgem.gov.uk/environmental-and-social-schemes/";
export const ofgemPortalPages={
 "ofgem-fit-portal":{url:base+"feed-tariffs-fit/electricity-suppliers",heading:"Central FIT Register",portal:"Central Feed-in Tariff (FIT) Register",pageTitle:/^Feed-in Tariffs \(FIT\)/i},
 "ofgem-domestic-rhi-portal":{url:base+"domestic-renewable-heat-incentive-domestic-rhi/apply-or-login",heading:"Domestic RHI portal",portal:"Domestic RHI portal",pageTitle:/^Domestic Renewable Heat Incentive \(Domestic RHI\)/i},
 "ofgem-nondomestic-rhi-portal":{url:base+"non-domestic-renewable-heat-incentive-rhi/apply-and-login",heading:"Non-Domestic RHI portal",portal:"Non-Domestic RHI portal",pageTitle:/^Non-Domestic Renewable Heat Incentive \(RHI\)/i},
};
const clean=node=>node?.textContent.replace(/\s+/g," ").trim()||"";
function noticeDate(day,now){
 if(!/^\d{1,2} [A-Za-z]+ \d{4}$/.test(day))return null;
 const date=Date.parse(day+" UTC");
 if(!Number.isFinite(date)||date>now||now-date>14*DAY)return null;
 const canonical=new Intl.DateTimeFormat("en-GB",{day:"numeric",month:"long",year:"numeric",timeZone:"UTC"}).format(date);
 return canonical===day ? new Date(date).toISOString():null;
}
export function ofgemPortalNotice(source,html,now=Date.now()){
 const config=ofgemPortalPages[source.id];
 if(!config||source.url!==config.url||!source.owners?.includes("GB:ofgem"))throw Error("Unrecognised Ofgem portal source");
 const doc=parseHTML(html).document,main=doc.querySelector("main");
 if(!main||!config.pageTitle.test(clean(main.querySelector("h1"))))throw Error("Ofgem scheme page not verified");
 const headings=[...main.querySelectorAll("h2,h3,h4,h5")].filter(h=>clean(h).startsWith(config.heading+" service update - "));
 if(headings.length!==1)throw Error("Ofgem dated portal notice unavailable or ambiguous");
 const heading=headings[0], date=noticeDate(clean(heading).slice((config.heading+" service update - ").length),now);
 if(!date)throw Error("Ofgem portal notice date unavailable or outside review window");
 let next=heading.nextElementSibling;
 // Non-Domestic RHI uses a distinct publisher section with its title ID
 // explicitly referenced and a single sibling content wrapper.
 if(!next){
  const section=heading.parentElement?.parentElement;
  const sibling=heading.parentElement?.nextElementSibling;
  if(section?.tagName==="SECTION" && heading.id && section.getAttribute("aria-labelledby")===heading.id &&
    sibling?.hasAttribute("data-js-jumplink-content") && section.querySelectorAll("[data-js-jumplink-content]").length===1) next=sibling;
 }
 if(!next||!["P","DIV"].includes(next.tagName)||next.querySelector("h1,h2,h3,h4,h5"))throw Error("Ofgem adjacent official wording unavailable");
 const wording=clean(next);
 // Require exactly the named scheme portal and current publisher's narrow
 // statement. Unknown, missing, removed or conflicting wording fails closed.
 const offline="we have temporarily taken the "+config.portal+" offline while we resolve the problem.";
 const restored="The "+config.portal+" is now back online.";
 const active=wording.includes(offline),ended=wording.includes(restored);
 if(active===ended)throw Error("Ofgem portal notice status is unconfirmed or conflicting");
 const label=config.heading+" · "+(active?"portal disruption notice":"portal restoration notice");
 const dateLabel=date.slice(0,10);
 const detail=active
   ? "Ofgem's "+dateLabel+" notice says the "+config.portal+" was taken offline. It is still displayed on the official page. Registered users should check Ofgem's latest advice."
   : "Ofgem's "+dateLabel+" notice says the "+config.portal+" was restored. This is a dated portal notice, not a current availability guarantee.";
 return {items:[],validUntil:new Date(now+90*60000).toISOString(),
   ...(active?{indicator:"advisory",advisory:detail}:{}),
   portalNotice:{name:config.heading,active,date},
   bulletins:[{label,detail,url:config.url}]};
}
