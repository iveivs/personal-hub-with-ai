import type { ReactNode } from 'react';
import type { PrimarySection } from '../routes';

type IconName=PrimarySection|'plus'|'logo'|'sleep'|'nutrition'|'sport'|'right';
const shapes:Record<IconName,ReactNode>={
 calendar:<><rect x="3" y="5" width="18" height="16" rx="3"/><path d="M7 3v4m10-4v4M3 10h18M8 14h2m4 0h2m-8 4h2"/></>,
 tasks:<><rect x="3" y="4" width="18" height="16" rx="3"/><path d="m6.5 9 1.5 1.5 2.5-3M13 9h4m-10.5 6 1.5 1.5 2.5-3M13 15h4"/></>,
 health:<path d="M20.8 8.4c0 4.4-8.8 10-8.8 10S3.2 12.8 3.2 8.4a4.8 4.8 0 0 1 8.8-2.6 4.8 4.8 0 0 1 8.8 2.6Z"/>,
 finance:<><rect x="3" y="5" width="18" height="15" rx="3"/><path d="M3 8V5l14-3v3M16 12h5v5h-5a2.5 2.5 0 0 1 0-5Z"/></>,
 more:<><circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/></>,
 plus:<path d="M12 5v14M5 12h14"/>,
 logo:<path d="M4 17V7l5 6 5-6v10M18 7v10M15 12h6"/>,
 sleep:<path d="M20.5 15.5A9 9 0 0 1 8.5 3.5a9 9 0 1 0 12 12Z"/>,
 nutrition:<><path d="M5 3v7a3 3 0 0 0 6 0V3M8 3v18M18 3c-2 3-3 5-3 9h4M19 3v18"/></>,
 sport:<><path d="M8 12h8M3 8h3v8H3zM18 8h3v8h-3zM6 6h2v12H6zM16 6h2v12h-2z"/></>,
 right:<path d="m9 5 7 7-7 7"/>,
};
export function ShellIcon({name}:{name:IconName}){
 return <svg aria-hidden="true" focusable="false" viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">{shapes[name]}</svg>;
}
