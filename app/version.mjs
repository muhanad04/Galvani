import packageInfo from '../package.json' with {type:'json'};

export const GALVANI_BUILD = packageInfo.version;
export const GALVANI_VERSION = GALVANI_BUILD.split('.').slice(0,2).join('.');
