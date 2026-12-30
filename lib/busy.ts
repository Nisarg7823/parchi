// Is the doctor in the middle of something? A new version of the app is never offered while this is true.
let working = false;
export const setWorking = (x: boolean) => { working = x; };
export const isWorking = () => working;
