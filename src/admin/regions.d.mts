type RegionNode={label:string;value:string;children?:RegionNode[]};
export const regionTree:RegionNode[];
export const regionOptions:RegionNode[];
export function regionPath(value?:string):RegionNode[];
export function regionCode(value?:string):string;
export function cityRegionCode(value?:string):string;
export function regionText(value?:string):string;
export function coversRegion(regions:string[]|undefined,value?:string):boolean;
