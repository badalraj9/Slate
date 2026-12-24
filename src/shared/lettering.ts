export const faces={
 Sans:'"Segoe UI",Arial,sans-serif',
 Editorial:'Georgia,serif',
 Book:'"Palatino Linotype",Georgia,serif',
 Mono:'Consolas,monospace',
 Hand:'"Segoe Print",cursive',
 Rounded:'"Trebuchet MS",sans-serif'
};
export type Face=keyof typeof faces;
export const faceNames=Object.keys(faces) as [Face,...Face[]];
