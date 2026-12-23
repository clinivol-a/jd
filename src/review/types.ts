import type {ReactNode} from 'react';
import type {ResultRef} from '../business/SharedResultPreview';
export type Vec3=[number,number,number];
export type ReviewAnchor=import('../print/types').PrintAnchor|{kind:'fea';feaField:'conditions'|'report';feaSection:string;reportPoint?:{page:number;x:number;y:number}}|{kind:'model';feaField?:'stress'|'displacement'|'geometry';objectId?:string;objectFileHash?:string;face:number;barycentric:Vec3;point?:Vec3;camera:Vec3;target:Vec3;cameraView?:{projection:'orthographic'|'perspective';zoom:number;frustumHeight?:number;up?:Vec3}}|{kind:'slice';assetId:string;seriesId:string;axis:number;voxel:Vec3;center:number;width:number};
export type ReviewCommentStatus='审核退回'|'待修改'|'已修改 · 待复核'|'审核通过';
export type ReviewView='Axial'|'Coronal'|'Sagittal'|'3D View';
export type ReviewReply={id:string;authorId?:string;avatar?:string;author:string;role:'doctor'|'reviewer'|'designer'|'unknown';time:string;content:string};
export type ReviewComment={id:string;authorId?:string;taskId:string;round:number;version:string;author:string;authorRole?:string;time:string;title:string;content:string;status:ReviewCommentStatus;unread:boolean;submitted:boolean;view:ReviewView;seriesId:string;position:{x:number;y:number};slice?:number;camera?:string;replies:ReviewReply[];resultId?:string;resultVersion?:string;revision?:number;anchor?:ReviewAnchor;released?:boolean;canReply?:boolean;canMarkModified?:boolean;canResolve?:boolean};
export type SpatialReview={placing:boolean;marks:{id:string;label:string;status:ReviewCommentStatus;anchor:ReviewAnchor}[];selectedId?:string|null;focusRequest:number;onPick:(anchor:ReviewAnchor)=>void;onSelect:(id:string)=>void};
export type ReviewCollaboration={busy:boolean;error:string;asOf:string;role:'doctor'|'reviewer'|'designer';onReply:(id:string,content:string)=>Promise<void>;onModified:(id:string)=>Promise<void>;onResolve:(id:string)=>Promise<void>;retry:()=>void};

export type ReviewPresentation={result:ResultRef;opinionCount?:number;comments:ReviewComment[];spatial:SpatialReview;panel:ReactNode;onSelect:(comment:ReviewComment)=>void};
