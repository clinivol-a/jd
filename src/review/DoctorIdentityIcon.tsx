import {CliniVolIcon} from '../design-system/CliniVolIcon';

/** Lucide Stethoscope (ISC): original geometry, stroked once to avoid alpha stacking at joins. */
export function DoctorIdentityIcon(){
  return <CliniVolIcon className="review-doctor-icon" size={16}>
    <path d="M11 2v2 M5 2v2 M5 3H4a2 2 0 0 0-2 2v4a6 6 0 0 0 12 0V5a2 2 0 0 0-2-2h-1 M8 15a6 6 0 0 0 12 0v-3 M22 10a2 2 0 1 1-4 0a2 2 0 1 1 4 0Z"/>
  </CliniVolIcon>;
}
