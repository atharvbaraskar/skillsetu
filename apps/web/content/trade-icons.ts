import type {IconName} from '@skillsetu/ui/icons';
// Shared by server and client components (kept out of 'use client' modules).
const icons = new Map<string, IconName>([
  ['electrician','Zap'],['plumber','Droplets'],['carpenter','Hammer'],['painter','Paintbrush'],
  ['ac-technician','Fan'],['appliance-technician','WashingMachine'],['mechanic','Car'],['mason','BrickWall'],
]);
export const iconFor = (slug: string): IconName => icons.get(slug) ?? 'Wrench';
