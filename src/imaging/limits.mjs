export const ORDER_FILE_LIMIT=2_000_000_000;
export const ORDER_UPLOAD_QUOTA=8_000_000_000;
export const ORDER_FILE_COUNT=12_000;
export const UPLOAD_CHUNK_BYTES=8_000_000;
export const FILE_TOO_LARGE='单个文件不得超过2 GB，请重新选择。';
export const imagingName=name=>/\.(dcm|dicom|nii|nii\.gz|zip)$/i.test(name)||!name.split('/').at(-1).includes('.');
export const formatBytes=n=>n>=1e9?(n/1e9).toFixed(2)+' GB':n>=1e6?(n/1e6).toFixed(1)+' MB':n>=1000?(n/1000).toFixed(1)+' KB':n+' B';
