// Static official contact information, independently of the forecast API.
// Regional links are directories/warnings, not dispatch unless stated.
export const verifiedOn = "22 December 2026";
export type Contact = { label: string; number: string; scope: string; source: string; ordinaryCall?: boolean };
export type OfficialLink = { label: string; url: string; scope: string };
type Region = { name: string; assistance?: Contact[]; links: OfficialLink[] };
type Country = { name: string; emergency: Contact[]; assistance: Contact[]; links: OfficialLink[]; regions: Record<string, Region> };
const link = (label: string, url: string, scope: string): OfficialLink => ({ label, url, scope });
const call = (label: string, number: string, scope: string, source: string, ordinaryCall = true): Contact => ({ label, number, scope, source, ordinaryCall });
const ukNational = "https://www.gov.uk/guidance/999-and-112-the-uks-national-emergency-numbers";
const auNational = "https://www.infrastructure.gov.au/media-communications/phone/triple-zero";
const auOther = "https://www.infrastructure.gov.au/media-communications/phone/triple-zero/using-other-emergency-numbers";
const ndmc = "https://www.ndmc.gov.za/Centres/ContactDetails";
const municipalities = "https://www.gov.za/about-government/contact-directory/provincial-local-government";
const zaProvince = (name: string, extras: OfficialLink[] = []): Region => ({ name, links: [
  link(name + " disaster management directory", ndmc, "Find your province or district. Coordination directory, not emergency dispatch."),
  link("Local municipality contact directory", municipalities, "Find the local authority's fire and emergency contact for your actual municipality; not one province-wide number."),
  ...extras,
] });
const auRegion = (name: string, emergencyWarnings: OfficialLink[], sesSource: string, sesScope: string): Region => ({ name,
  assistance: [call("State Emergency Service", "132 500", sesScope + " Not for life-threatening emergencies.", sesSource)],
  links: emergencyWarnings,
});
export const emergencyDirectory: Record<string, Country> = {
  GB: { name: "United Kingdom", emergency: [
    call("Police, ambulance, fire or coastguard", "999", "Immediate danger in the UK; ordinary landline or mobile.", ukNational),
    call("Alternative UK emergency number", "112", "Same emergency service; ordinary landline or mobile.", ukNational),
  ], assistance: [
    call("Police non-emergency", "101", "For non-emergency police matters within the UK.", "https://www.gov.uk/contact-police"),
  ], links: [
    link("UK government emergency alerts", "https://www.gov.uk/alerts/current-alerts", "Official alerts; not a dispatch service."),
    link("Met Office weather warnings", "https://weather.metoffice.gov.uk/warnings-and-advice/uk-warnings", "Official weather warnings for the UK."),
    link("Accessible emergency contact options", "https://www.gov.uk/government/publications/communication-providers-how-to-ensure-networks-are-resilient/communication-providers-ensuring-telecom-services-are-resilient#if-you-cant-access-999-or-have-phone-or-broadband-issues", "Official guidance, including emergency SMS only after advance registration and BSL video relay."),
  ], regions: {
    ENG: {name:"England",assistance:[call("NHS urgent non-life-threatening care", "111", "England; for urgent non-life-threatening health advice.", "https://www.nhs.uk/nhs-services/urgent-and-emergency-care-services/when-to-use-111/")],links:[
      link("England local resilience forums", "https://www.gov.uk/guidance/local-resilience-forums-contact-details#england", "Planning and local contacts, not emergency dispatch."),
      link("England flood alerts and warnings", "https://check-for-flooding.service.gov.uk/", "Official flood warnings.") ]},
    SCT: {name:"Scotland",assistance:[call("NHS 24 urgent non-life-threatening care", "111", "Scotland; for urgent non-life-threatening health advice.", "https://www.nhsinform.scot/campaigns/right-care-right-place/")],links:[
      link("Ready Scotland official emergency information", "https://ready.campaign.gov.scot/find-share-information-emergency", "Official warning and information resources; not emergency dispatch.") ]},
    WLS: {name:"Wales",assistance:[call("NHS 111 Wales", "111", "Wales; urgent non-life-threatening health advice.", "https://111.wales.nhs.uk/Calling111.aspx")],links:[
      link("Wales local resilience planning contacts","https://www.gov.uk/guidance/local-resilience-forums-contact-details#wales","Planning directory, not emergency dispatch."),
      link("Natural Resources Wales flood warnings","https://flood-warning.naturalresources.wales/","Official flood warnings.") ]},
    NIR: {name:"Northern Ireland",assistance:[call("Flooding Incident Line","0300 2000 100","Northern Ireland non-emergency flood reporting. Use 999 for immediate danger.","https://www.nidirect.gov.uk/articles/reporting-flooding")],links:[
      link("Northern Ireland emergency preparedness","https://www.nidirect.gov.uk/campaigns/be-ready-emergencies","Official readiness information."),
      link("Urgent and emergency care services","https://www.nidirect.gov.uk/articles/urgent-and-emergency-care-services","Northern Ireland health-service directory, not a dispatch number.") ]},
  }},
  AU: {name:"Australia",emergency:[
    call("Police, fire or ambulance","000","Immediate danger across Australia; ordinary telephone.",auNational),
    call("Alternative emergency number","112","Mobile phones only; same emergency service. Not for landline or satellite phones.",auOther),
    call("Emergency relay (TTY)","106","Textphone/TTY relay only. Not an ordinary voice call or SMS.",auOther,false),
  ],assistance:[
    call("Police assistance","131 444","Non-urgent police assistance; routed to the relevant state or territory police service.",auNational),
  ],links:[
    link("Australian Warning System","https://www.nema.gov.au/our-work/risk-reduction/australian-warning-system","Official state and territory warning information, not emergency dispatch."),
    link("State and territory emergency service organisations","https://www.infrastructure.gov.au/media-communications/phone/triple-zero/state-and-territory-emergency-service-organisations","Official jurisdiction directory."),
  ],regions:{
    ACT:auRegion("Australian Capital Territory",[
      link("ACT Emergency Services Agency warnings","https://esa.act.gov.au/be-emergency-ready/warnings-alerts","Official ACT alerts."),
      link("ACT police and emergency contacts","https://police.act.gov.au/about-us/connect-with-us/who-to-contact","ACT service contacts."),],"https://esa.act.gov.au/state-emergency-service","ACT storm and flood assistance."),
    NSW:auRegion("New South Wales",[
      link("NSW Rural Fire Service incidents","https://www.rfs.nsw.gov.au/fire-information/fires-near-me","Official NSW fire incidents."),
      link("NSW SES warnings and advice","https://www.ses.nsw.gov.au/during-emergency","NSW flood and storm information."),],"https://www.ses.nsw.gov.au/contact-nsw-ses","NSW non-life-threatening flood, storm or tsunami assistance."),
    NT:auRegion("Northern Territory",[
      link("Northern Territory emergency warnings","https://nt.gov.au/emergency/emergencies/emergency-warnings-nt","Official NT warnings."),
      link("NT police, fire and emergency services","https://pfes.nt.gov.au/contact-us","NT contact directory."),],"https://pfes.nt.gov.au/contact-us","NT flood, storm and cyclone assistance."),
    QLD:auRegion("Queensland",[
      link("Queensland Disaster Management","https://www.disaster.qld.gov.au/","Official warnings and local disaster dashboards."),
      link("Queensland Police contacts","https://www.police.qld.gov.au/contact-us","Queensland police contacts."),],"https://www.disaster.qld.gov.au/contact-us","Queensland storm and flood assistance."),
    SA:auRegion("South Australia",[
      link("Alert SA","https://alert.sa.gov.au/","Official South Australia warnings."),
      link("South Australia important contacts","https://alert.sa.gov.au/help-and-information/important-contacts","State emergency and assistance information."),],"https://ses.sa.gov.au/incidents-and-warnings/when-to-call-132-500/","South Australia storm and flood assistance."),
    TAS:auRegion("Tasmania",[
      link("TasALERT","https://alert.tas.gov.au/?list=incidents&view=map","Official Tasmanian emergency warnings and incident map."),
      link("TasALERT emergency contacts","https://alert.tas.gov.au/emergency-contacts","Tasmanian contacts."),],"https://alert.tas.gov.au/emergency-contacts","Tasmania storm and flood assistance."),
    VIC:auRegion("Victoria",[
      link("VicEmergency","https://www.emergency.vic.gov.au/respond/","Official Victorian warnings and incidents."),
      link("Victoria Police contacts","https://www.police.vic.gov.au/contact","Victoria police and emergency contacts."),],"https://www.police.vic.gov.au/contact","Victoria non-life-threatening flood, storm, tsunami or earthquake assistance."),
    WA:auRegion("Western Australia",[
      link("Emergency WA","https://emergency.wa.gov.au/","Official Western Australia warnings."),
      link("Department of Fire and Emergency Services","https://www.dfes.wa.gov.au/contact","Western Australia emergency service contacts."),],"https://www.dfes.wa.gov.au/contact","Western Australia SES urgent temporary property repairs. Some satellite services cannot call this number."),
  }},
  ZA: {name:"South Africa",emergency:[
    call("Emergency assistance","112","Mobile phones only in South Africa.", "https://www.saps.gov.za/alert/safety_tips_tourist.php"),
    call("Police emergencies","10111","Police emergencies nationwide; not general enquiries.", "https://www.saps.gov.za/services/cc_10111.php"),
    call("Emergency medical ambulance","10177","Landline emergency ambulance; use 112 from a mobile.", "https://www.westerncape.gov.za/health-wellness/article/western-cape-calls-residents-and-visitors-help-keep-festive-season-safe"),
  ],assistance:[],links:[
    link("SAPS local police station finder","https://www.saps.gov.za/contacts/police_station.php","Non-emergency police assistance via the local station; not 10111."),
    link("South African Weather Service warnings","https://www.weathersa.co.za/home/warnings","Official weather warnings."),
    link("Local municipality contacts",municipalities,"Fire and local emergency contacts vary by municipality; use your actual local authority. Directory, not dispatch."),
  ],regions:{
    EC:zaProvince("Eastern Cape",[link("Eastern Cape Provincial Disaster Management Centre","https://www.eccogta.gov.za/pdmc/","Provincial coordination and information; not a nationwide dispatch line.")]),
    FS:zaProvince("Free State"),GP:zaProvince("Gauteng",[link("Johannesburg metropolitan contacts","https://www.joburg.org.za/joburg-connect/","Only Johannesburg metro; not all Gauteng.")]),
    KZN:zaProvince("KwaZulu-Natal",[link("eThekwini municipal public safety","https://durban.gov.za/page/public-safety-emergency-services","Only eThekwini municipality; consult current municipal contact information.")]),
    LP:zaProvince("Limpopo"),MP:zaProvince("Mpumalanga"),NC:zaProvince("Northern Cape"),NW:zaProvince("North West"),
    WC:zaProvince("Western Cape",[link("Western Cape municipality directory","https://www.westerncape.gov.za/local-government/municipalities-western-cape","District and municipality contacts."),
      link("City of Cape Town contacts","https://www.capetown.gov.za/general/contact-us/","Cape Town metro only; not a Western Cape-wide number."),
      link("Swartland municipality contacts","https://www.swartland.org.za/contact-us","Swartland only, including local municipal services.")]),
  }},
};
export function emergencyScope(country: string, region: string) {
  const selected = Object.hasOwn(emergencyDirectory, country) ? emergencyDirectory[country] : undefined;
  const local = selected && Object.hasOwn(selected.regions,region) ? selected.regions[region] : undefined;
  return {country:selected, region:local};
}
export function telephoneLink(contact: Contact) {
  return contact.ordinaryCall && /^\d[\d ]*$/.test(contact.number) ? "tel:" + contact.number.replace(/ /g,"") : undefined;
}
