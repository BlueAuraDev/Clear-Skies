export type FoodAlertEvidenceInput = {scope?:string;published?:string;updated?:string;listedDate?:string;action?:string};
export function foodDateStamp(raw:unknown):string;
export function foodAlertEvidence(alert?:FoodAlertEvidenceInput,legacyDate?:string):{scope:string;dates:string;action:string};
