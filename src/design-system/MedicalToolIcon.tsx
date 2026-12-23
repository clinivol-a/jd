import { forwardRef } from 'react'
import type { ReactNode } from 'react'
import { CliniVolIcon } from './CliniVolIcon'
import type { CliniVolIconProps } from './CliniVolIcon'
const bone=<path d="M5 3a2 2 0 0 0-3 3c-1 2 1 4 3 3l10 10c-1 2 1 4 3 3a2 2 0 0 0 3-3c1-2-1-4-3-3L8 6c1-2-1-4-3-3Z"/>
const lungs=<path d="M10 6C7 4 3 12 3 17c0 3 4 3 7 0V6Zm4 0c3-2 7 6 7 11 0 3-4 3-7 0V6Z"/>
function icon(name:string,paths:ReactNode) { return forwardRef<SVGSVGElement,CliniVolIconProps>(function MedicalIcon(props,ref){return <CliniVolIcon {...props} ref={ref} data-medical-icon={name}>{paths}</CliniVolIcon>}) }
export const BoneRebuildIcon=icon('bone',bone)
export const AiBoneIcon=icon('ai-bone',<><path d="M4 7a2 2 0 0 0-2 3c-1 2 1 3 3 2l7 7c-1 2 1 4 3 3a2 2 0 0 0 3-3c1-2-1-4-3-3L8 9c1-2-2-4-4-2Z"/><path d="m17 2 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/></>)
export const OrganIcon=icon('organ',<><path d="M12 7C7 1 1 8 5 13l7 8 7-8c4-5-2-12-7-6Z"/><path d="M12 7v5l4 3M12 12l-4 3"/></>)
export const LungVesselIcon=icon('lung-vessel',<>{lungs}<path d="M12 2v8m-2 2-3 3m7-3 3 3"/></>)
export const BronchusIcon=icon('bronchus',<><path d="M10 2v7l-6 6m10-13v7l6 6M10 4h4m-4 3h4M4 15l-2 4m2-4 4 3m12-3 2 4m-2-4-4 3M8 18v4m8-4v4"/></>)
export const AbdomenIcon=icon('abdomen',<><path d="M6 2C4 7 3 16 6 22m12-20c2 5 3 14 0 20"/><path d="M9 7C3 8 6 15 9 13c2-2-2-3 0-6Zm6 0c6 1 3 8 0 6-2-2 2-3 0-6ZM8 17h8m-8 3h8"/></>)
export const SpineRibsIcon=icon('spine-ribs',<><rect x="10" y="3" width="4" height="4"/><rect x="10" y="10" width="4" height="4"/><rect x="10" y="17" width="4" height="4"/><path d="M10 5C3 4 1 9 5 11m9-6c7-1 9 4 5 6M10 12c-6-1-8 3-4 6m8-6c6-1 8 3 4 6"/></>)
export const AortaIcon=icon('aorta',<><path d="M10 2v11l-5 8m9-19v11l5 8M10 6 5 8m9-2 5 2M10 11l-6 2m10-2 6 2M5 21l3 1m11-1-3 1"/></>)
export const LungLobesIcon=icon('lung-lobes',<>{lungs}<path d="m4 14 6-3m4-1 5 3m-5 3 6 1"/></>)
export const SkinIcon=icon('skin',<><path d="M3 7c3-5 5 4 9 0s6-4 9 0M3 12c3-5 5 4 9 0s6-4 9 0M3 17c3-5 5 4 9 0s6-4 9 0M3 7v12m18-12v12"/></>)
export const MeshEditIcon=icon('mesh',<path d="m3 6 9-3 9 3-3 14H6Zm0 0 9 7 9-7M6 20l6-7 6 7M12 3v10"/>)

// Reconstruction workspace, 24-unit masters. Each shared edge is drawn only once.
export const ReconstructIcon=icon('reconstruct',<>
  <path d="M2 8 12 3l10 5-10 5ZM2 12.5l10 5 10-5M2 17l10 5 10-5"/>
  <ellipse cx="12" cy="8" rx="3" ry="1.4"/>
</>)
export const DicomProjectIcon=icon('dicom-project',<>
  <path d="M20 10V4a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v15a1 1 0 0 0 1 1h7"/>
  <ellipse cx="10" cy="11" rx="4" ry="5"/><path d="M18 14v8m-4-4h8"/>
</>)
export const NiftiProjectIcon=icon('nifti-project',<>
  <path d="M10 21 3 17V7l8-4.5 8 4.5v3M3 7l8 4.5L19 7m-8 4.5V17M18 14v8m-4-4h8"/>
</>)
export const FileHistoryIcon=icon('file-history',<>
  <path d="M10 22H4V2h11l5 5v2.5M14 2v6h6"/>
  <path d="M12 17.5a5.25 5.25 0 1 0 .7-3.5M12.5 11v3.25h3.25M17.25 14.5V17l1.6 1.5"/>
</>)
// Paired sparkles identify AI. A wand marks manual guidance, two closed
// regions show the result of automatic segmentation.
const aiSparkles=<path fill="currentColor" stroke="none"
  d="M17.75 1.3C18.45 5.1 19.4 6.05 23.2 6.75C19.4 7.45 18.45 8.4 17.75 12.2C17.05 8.4 16.1 7.45 12.3 6.75C16.1 6.05 17.05 5.1 17.75 1.3Z
     M10.5 .6Q10.9 3.1 13.4 3.5Q10.9 3.9 10.5 6.4Q10.1 3.9 7.6 3.5Q10.1 3.1 10.5 .6Z"/>
export const AssistSegmentIcon=icon('assisted-segmentation',<>
  <path d="M2 19 11.25 9.75l3 3L5 22ZM8.5 12.5l3 3M2.75 12C2 8.5 3.75 6.5 6.5 6M12 21Q19 22 20 15"/>
  {aiSparkles}
</>)
export const AutoSegmentIcon=icon('auto-segmentation',<>
  <path d="M7.5 6C3.5 6 1 10.5 3 15.5Q7 15 10 9ZM5.75 18.75Q7 22.5 14 21Q19.5 20 19.5 15L13 11.75Q11 17 5.75 18.75Z"/>
  {aiSparkles}
</>)
export const ViewpointIcon=icon('viewpoint',<>
  <path d="M3 9 10 5l7 4v8l-7 4-7-4Zm0 0 7 4 7-4m-7 4v8M15 2q5 1 7 6l-3-1m3 1V4"/>
</>)
export const LocateTargetIcon=icon('locate-target',<>
  <path d="M3 9V4a1 1 0 0 1 1-1h5m6 0h5a1 1 0 0 1 1 1v5m0 6v5a1 1 0 0 1-1 1h-5m-6 0H4a1 1 0 0 1-1-1v-5"/>
  <circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/>
</>)
export const LinkPlanesIcon=icon('link-planes',<>
  <path d="M8 9V4l8-2v7l6 3-6 3v5l-8 2v-7l-6-3Z"/>
  <circle cx="12" cy="12" r="2"/>
</>)
export const ResetPlaneIcon=icon('reset-plane',<>
  <path d="M10 20H4a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h14a1 1 0 0 1 1 1v4M7 8h7m-7 4h2"/>
  <path d="M13 15a4.5 4.5 0 1 1 .7 5M13 11.5V15h3.5"/>
</>)
export const NavigatorIcon=icon('navigator',<>
  <circle cx="12" cy="12" r="9.5"/><path d="m16 7-2 7-6 3 2-7Z"/>
</>)
export const ChangeOrientationIcon=icon('change-orientation',<path
  d="M8 3v12h13M5 6l3-3 3 3M18 12l3 3-3 3M8 15l-6 6m0-4v4h4"/>)
export const OrganizeImagesIcon=icon('organize-images',<path
  d="m2 8 5.5-3 5.5 3-5.5 3ZM2 12.5l5.5 3 5.5-3M2 17l5.5 3 5.5-3M19 4v16M16 7l3-3 3 3M16 17l3 3 3-3"/>)
export const CropImageIcon=icon('crop-image',<path
  d="M6 2v15a1 1 0 0 0 1 1h15M2 6h4m3 0h8a1 1 0 0 1 1 1v8m0 3v4"/>)
export const FilterImageIcon=icon('filter-image',<>
  <rect x="2.5" y="2.5" width="6.5" height="6.5"/>
  <rect x="13" y="2.5" width="6.5" height="6.5"/>
  <rect x="2.5" y="13" width="6.5" height="6.5"/>
  <path d="M12 12h10l-3.75 4.5v4L15.75 22v-5.5Z"/>
</>)
export const CornerInfoIcon=icon('corner-info',<>
  <path d="M2 3h6M2 6h3m11-3h6m-3 3h3M2 18h3m-3 3h6m11-3h3m-6 3h6"/>
  <path d="M4.5 12Q12 2.5 19.5 12Q12 21.5 4.5 12Z"/>
  <circle cx="12" cy="12" r="2"/>
</>)
export const TriangleEdgesIcon=icon('triangle-edges',<path d="m12 3 10 17H2Zm-5 8.5h10L12 20Z"/>)
export const CameraProjectionIcon=icon('projection',<>
  <rect x="3" y="4" width="9" height="16"/><path d="m12 4 9 5v6l-9 5M17 10v4"/>
</>)
// The gaps between adjacent regions form the segmentation boundary at 20 px.
export const MaskRegionIcon=icon('mask-region',<>
  <path d="M3 15Q1 11 4 7C5 5.5 7.5 3 10.5 3C12.5 6 11.75 9.25 9.25 10.75Q5 12.5 3 15Z"/>
  <path d="M14.25 3Q20.5 3.5 22 10Q18 12.25 14 9Q15 6 14.25 3Z"/>
  <path d="M5.5 18Q8 14.75 12.25 12Q17 15.5 21.5 13.75C21 20 10 25 5.5 18Z"/>
</>)

// Mask tools reserve the lower-right recess for the action.
const maskOutline='M2.25 12C2.25 9 4.5 8.25 4.9 6C5.4 3.5 7.75 2 10.5 2C14.25 2 17.5 4.4 17.5 7C17.5 9.2 16 10 13 10.6C10.8 11 10 12.25 9.6 14.2C9.1 16.6 7.9 17.5 6.25 17.5C3.8 17.5 2.25 15.25 2.25 12Z'
function maskIcon(name:string,action:ReactNode) {
  return icon(name,<><path d={maskOutline}/>{action}</>)
}
export const NewMaskIcon=maskIcon('new-mask',<path d="M17.5 13v9M13 17.5h9"/>)
export const FilterMaskIcon=maskIcon('filter-mask',<path d="M13 14h9l-3.25 3.75v3L16.25 22v-4.25Z"/>)
export const EditMaskIcon=maskIcon('edit-mask',<path d="M12.5 22l.5-3.5 6-6 3 3-6 6Z"/>)
export const EraseMask3DIcon=maskIcon('erase-mask-3d',<path d="M12 18l5.5-5.5L22 17l-5 5h-1ZM14.5 15.5l4.5 4.5"/>)
export const SeparateMaskIcon=maskIcon('separate-mask',<path d="M12 18v4h4m-4 0 3.5-3.5M18 13h4v4m0-4-3.5 3.5"/>)
// One paint operation per symbol avoids darker seams in translucent disabled colors.
export const MaskSplitIcon=maskIcon('split-mask',<path
  d="M12.5 15a1.65 1.65 0 1 0 3.3 0 1.65 1.65 0 1 0-3.3 0Z
     M12.5 20.6a1.65 1.65 0 1 0 3.3 0 1.65 1.65 0 1 0-3.3 0Z
     M15.5 16 22 21M15.5 19.6 22 14.6"/>)
export const MaskShadowIcon=maskIcon('mask-shadow',<path fill="currentColor" fillRule="evenodd" stroke="none"
  d="M17.5 12.25a5.25 5.25 0 1 0 0 10.5 5.25 5.25 0 1 0 0-10.5Z
     M17.5 13.75a3.75 3.75 0 0 1 0 7.5Z"/>)
export const VolumeStatisticsIcon=maskIcon('mask-statistics',<path d="M13 22v-4m4.25 4v-9m4.25 9v-6"/>)

export const ThresholdMaskIcon=icon('threshold-mask',<path
  d="M2 11h20M4 20v-5m4 5v-6m0-6V5m4 15v-6m0-6V3m4 17v-6m0-6V6m4 14v-4"/>)
export const GrowRegionIcon=icon('grow-region',<>
  <circle cx="12" cy="12" r="2.5"/>
  <path d="M7 7 3 3m0 5V3h5M17 17l4 4m-5 0h5v-5M13 3q8 0 8 8M3 13q0 8 8 8"/>
</>)
export const SmartFillIcon=icon('smart-fill',<path
  d="m2 12 8-8 8 8-7 7q-1 1-2 0ZM2 12h16M3 3l4 4M20 15q-4 6 0 6t0-6Z"/>)
export const MultiSliceEditIcon=icon('multi-slice-edit',<path
  d="m2 7 8-4 8 4-8 4ZM2 12l7 3.5M2 17l6 3M12 21v-3l7-7 3 3-7 7Z"/>)
export const QuickRebuildIcon=icon('quick-rebuild',<path
  d="m8 8 7-4 7 4v8l-7 4-7-4m0-8 7 4 7-4m-7 4v8M2 8h3m-4 4h8m-7 4h3"/>)
